import { Type } from "../types.js";

const str = (s: string): string => JSON.stringify(s);
/** These names exist on every object, so reading them needs a check that the value is the object's own. */
const inherited = (name: string): boolean => name in {};

/**
 * Writes a checker made for one schema or union. It returns the clean value, or `$BAD` for
 * anything it does not accept. The runtime then goes the slow way, which finds every problem
 * and whose verdict is final. So this code may refuse valid data, but must never accept
 * invalid data.
 */
export class FastChecker {
  private lines: string[] = [];
  private count = 0;

  constructor(
    private readonly nameOf: (t: Extract<Type, { kind: "schema" | "union" | "tag" }>) => string,
    private readonly describe: (t: Type) => string,
  ) {}

  /** Null when the schema has a field that generated code cannot write safely. */
  schema(name: string, fields: Map<string, Type>, wheres: Map<string, string>): string | null {
    if (fields.has("__proto__")) return null;
    return this.fn(name, () => this.lines.push(`return ${this.record("$r", fields, wheres)};`));
  }

  union(name: string, variants: Map<string, { name: string; type: Type }[]>): string | null {
    if ([...variants.values()].some((fs) => fs.some((f) => f.name === "__proto__"))) return null;
    return this.fn(name, () => {
      this.lines.push("if (!$isObj($r)) return $BAD;", "switch ($r._tag) {");
      for (const [tag, fields] of variants) {
        this.lines.push(`case ${str(tag)}: {`);
        const entries = this.fields("$r", new Map(fields.map((f) => [f.name, f.type])), new Map());
        this.lines.push(`return { ${[`_tag: ${str(tag)}`, ...entries].join(", ")} };`, "}");
      }
      this.lines.push("default: return $BAD;", "}");
    });
  }

  private fn(name: string, body: () => void): string {
    this.lines = [];
    this.count = 0;
    body();
    return `function ${name}$fast($r) {\n${this.lines.map((l) => `  ${l}`).join("\n")}\n}`;
  }

  private fresh(init: string, keyword = "const"): string {
    const v = `$${this.count++}`;
    this.lines.push(`${keyword} ${v} = ${init};`);
    return v;
  }
  private need(condition: string) { this.lines.push(`if (!(${condition})) return $BAD;`); }

  private record(source: string, fields: Map<string, Type>, wheres: Map<string, string>): string {
    this.need(`$isObj(${source})`);
    return `{ ${this.fields(source, fields, wheres).join(", ")} }`;
  }

  private fields(source: string, fields: Map<string, Type>, wheres: Map<string, string>): string[] {
    return [...fields].map(([name, type]) => {
      const raw = this.fresh(inherited(name) ? `$own(${source}, ${str(name)})` : `${source}.${name}`);
      let value = this.value(type, raw);
      const where = wheres.get(name);
      if (where) {
        if (!/^\$\d+$/.test(value)) value = this.fresh(value);
        this.need(where.replace(/"(?:[^"\\]|\\.)*"|\$self/g, (part) => (part === "$self" ? value : part)));
      }
      return `${str(name)}: ${value}`;
    });
  }

  /** Adds the checks for `v`, a variable name, and returns an expression for the clean value. */
  private value(t: Type, v: string): string {
    switch (t.kind) {
      case "primitive": switch (t.name) {
        case "string": this.need(`typeof ${v} === "string"`); return v;
        case "int": this.need(`Number.isInteger(${v})`); return v;
        case "float": this.need(`Number.isFinite(${v})`); return v;
        case "bool": this.need(`typeof ${v} === "boolean"`); return v;
        case "null": this.need(`${v} === null`); return v;
        case "void": return "undefined";
        default: return v;
      }
      case "tag": return this.value(t.base, v);
      case "schema": case "union": {
        const out = this.fresh(`${this.nameOf(t)}$fast(${v})`);
        this.need(`${out} !== $BAD`);
        return out;
      }
      case "object":
        if (t.fields.has("__proto__")) return this.slow(t, v);
        return this.fresh(this.record(v, t.fields, new Map()));
      case "fn": this.need(`typeof ${v} === "function"`); return v;
      case "generic": break;
      default: return v;
    }
    if (t.name === "Option") {
      const out = this.fresh("null", "let");
      this.lines.push(`if (${v} !== null && ${v} !== undefined) {`);
      this.lines.push(`${out} = ${this.value(t.args[0], v)};`, "}");
      return out;
    }
    if (t.name === "Array" || t.name === "NonEmpty") {
      this.need(t.name === "Array" ? `Array.isArray(${v})` : `Array.isArray(${v}) && ${v}.length > 0`);
      const out = this.fresh("[]");
      const i = `$i${this.count++}`;
      this.lines.push(`for (let ${i} = 0; ${i} < ${v}.length; ${i}++) {`);
      const item = this.fresh(`${v}[${i}]`);
      this.lines.push(`${out}.push(${this.value(t.args[0], item)});`, "}");
      return out;
    }
    return this.slow(t, v);
  }

  /** Map and Result are rare in contracts; the general code handles them. */
  private slow(t: Type, v: string): string {
    const out = this.fresh(`$general(${this.describe(t)}, ${v})`);
    this.need(`${out} !== $BAD`);
    return out;
  }
}
