/** Reads an ask file: the task, the shape of the answer, and examples. */
import type { Token } from "../ast.js";
import { evaluate } from "../data/check.js";
import { Diagnostic, diag } from "../diagnostics.js";
import { compileVerge } from "../driver.js";
import { tokenize } from "../lexer.js";
import { Lang, translator } from "../messages.js";
import type { Type } from "../types.js";
import type { Grounded } from "./source.js";

export interface Field {
  name: string;
  type: Type;
  optional: boolean;
  /** Set for `from source`: the value must stand in the source. */
  grounded?: Grounded;
  /** The text after `else`, which the model also sees. */
  rule?: string;
}
export interface Example { source: string; answer: Record<string, unknown>; line: number }
export interface Issue { message: string; path: PropertyKey[] }
export interface Task {
  ask: string;
  fields: Field[];
  examples: Example[];
  schema: Record<string, unknown>;
  validate(value: unknown): { value: Record<string, unknown>; issues?: undefined } | { issues: Issue[] };
}

class Stop extends Error { constructor(readonly at: Token, message: string) { super(message); } }

export function loadTask(text: string, options: { lang?: Lang; file?: string } = {}): { task: Task } | { errors: Diagnostic[] } {
  const { lang = "en", file = "task.ask" } = options;
  const t = translator(lang);
  const errors: Diagnostic[] = [];
  const source = text.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
  const tokens = tokenize(source, file, errors, t);
  if (errors.length > 0) return { errors };

  const starts = [0];
  for (let i = 0; i < source.length; i++) if (source[i] === "\n") starts.push(i + 1);
  const offset = (k: Token) => starts[k.line - 1] + k.column - 1;
  /** What remains is Verge, at the same lines and columns, so that its errors point to the right place. */
  let verge = source;
  const blank = (from: number, to: number, by = "") => { verge = verge.slice(0, from) + by + verge.slice(from, to).replace(/[^\n]/g, " ").slice(by.length) + verge.slice(to); };

  let ask: string | undefined;
  let answer: Token | undefined;
  const grounded = new Map<string, Token>();
  const rules = new Map<string, string>();
  const examples: Example[] = [];
  let i = 0;
  const is = (k: Token | undefined, value: string) => k !== undefined && k.kind !== "string" && k.value === value;
  const expect = (value: string) => { if (!is(tokens[i], value)) throw new Stop(tokens[i], t("Expected '{0}', found '{1}'", value, tokens[i].value)); return tokens[i++]; };
  const string = () => { if (tokens[i].kind !== "string") throw new Stop(tokens[i], t("Expected '{0}', found '{1}'", '"', tokens[i].value)); return tokens[i++].value; };

  const literal = (): unknown => {
    const k = tokens[i++];
    if (k.kind === "string") return k.value;
    if (k.kind === "number") return Number(k.value);
    if (is(k, "-") && tokens[i].kind === "number") return -Number(tokens[i++].value);
    if (is(k, "true") || is(k, "false")) return k.value === "true";
    if (is(k, "null")) return null;
    if (is(k, "[")) {
      const list: unknown[] = [];
      while (!is(tokens[i], "]")) { list.push(literal()); if (is(tokens[i], ",")) i++; }
      i++;
      return list;
    }
    if (is(k, "{")) {
      const fields: [string, unknown][] = [];
      while (!is(tokens[i], "}")) {
        const name = tokens[i++];
        if (name.kind !== "ident" && name.kind !== "kw" && name.kind !== "string") throw new Stop(name, t("Unexpected token '{0}'", name.value));
        expect(":");
        fields.push([name.value, literal()]);
        if (is(tokens[i], ",")) i++;
      }
      i++;
      return Object.fromEntries(fields);
    }
    throw new Stop(k, t("Unexpected token '{0}'", k.value));
  };

  try {
    let depth = 0;
    while (tokens[i].kind !== "eof") {
      const k = tokens[i];
      if (depth === 0 && is(k, "ask") && tokens[i + 1].kind === "string") {
        if (ask !== undefined) throw new Stop(k, t("An ask file has one 'ask' and one 'answer'"));
        i++;
        ask = string().trim();
        blank(offset(k), tokens[i].kind === "eof" ? source.length : offset(tokens[i]));
      } else if (depth === 0 && is(k, "answer") && is(tokens[i + 1], "{")) {
        if (answer) throw new Stop(k, t("An ask file has one 'ask' and one 'answer'"));
        answer = k;
        i++;
        let field: string | undefined;
        let inside = 0;
        for (; tokens[i].kind !== "eof"; i++) {
          const c = tokens[i];
          if (c.kind === "string") continue;
          if (["{", "(", "["].includes(c.value)) inside++;
          else if (["}", ")", "]"].includes(c.value)) { if (--inside === 0) { i++; break; } }
          else if (inside === 1 && (c.kind === "ident" || c.kind === "kw") && is(tokens[i + 1], ":")) field = c.value;
          else if (inside === 1 && field && is(c, "from") && is(tokens[i + 1], "source")) {
            grounded.set(field, c);
            blank(offset(c), offset(tokens[i + 1]) + "source".length);
          } else if (inside === 1 && field && is(c, "else") && tokens[i + 1].kind === "string") rules.set(field, tokens[i + 1].value);
        }
      } else if (depth === 0 && is(k, "example") && tokens[i + 1].kind === "string") {
        i++;
        const from = string();
        expect("gives");
        if (!is(tokens[i], "{")) expect("{");
        examples.push({ source: from, answer: literal() as Record<string, unknown>, line: k.line });
        blank(offset(k), tokens[i].kind === "eof" ? source.length : offset(tokens[i]));
      } else {
        if (k.kind !== "string" && k.value === "{") depth++;
        else if (k.kind !== "string" && k.value === "}") depth--;
        i++;
      }
    }
    if (ask === undefined || ask === "" || !answer) throw new Stop(tokens[0], t("An ask file needs ask \"...\" and answer { ... }"));
  } catch (e) {
    if (!(e instanceof Stop)) throw e;
    return { errors: [diag("A101", "error", e.message, file, e.at.line, e.at.column)] };
  }

  verge = verge.slice(0, offset(answer)) + "schema type Answer" + verge.slice(offset(answer) + "answer".length);
  // On the first line, after everything else on it, so that no line moves.
  if (tokens.some((k) => is(k, "Date")) && !/\btag\s+Date\b/.test(verge)) verge += "\ntag Date = string\n";

  const result = compileVerge(verge, { lang, file });
  const failed = result.diagnostics.filter((d) => d.severity === "error");
  if (!result.ok) return { errors: failed };
  const main = result.ir!.globals.find((g) => g.kind === "schema" && g.sourceName === "Answer")!;
  const standard = evaluate(result.js!).Answer["~standard"];
  const types = (main.type as Extract<Type, { kind: "schema" }>).fields;
  const fields = [...types].map(([name, type]): Field => {
    const optional = type.kind === "generic" && type.name === "Option";
    const inner = optional ? type.args[0] : type;
    const kind = groundedKind(inner.kind === "generic" && (inner.name === "Array" || inner.name === "NonEmpty") ? inner.args[0] : inner);
    const at = grounded.get(name);
    if (at && !kind) errors.push(diag("A102", "error", t("'from source' works with text, numbers and dates, and lists of them"), file, at.line, at.column));
    return { name, type, optional, ...(at ? { grounded: kind } : {}), ...(rules.has(name) ? { rule: rules.get(name) } : {}) };
  });
  if (errors.length > 0) return { errors };

  let schema: Record<string, unknown>;
  try { schema = standard.jsonSchema.output({ target: "draft-2020-12" }); } catch { schema = standard.jsonSchema.input({ target: "draft-2020-12" }); }
  // Every field may be null. A model that has to fill a field will make something up.
  const properties = schema.properties as Record<string, Record<string, unknown>>;
  schema = { ...schema, properties: Object.fromEntries(fields.map((f) => [f.name, f.optional ? properties[f.name] : { anyOf: [properties[f.name], { type: "null" }] }])), required: fields.map((f) => f.name), additionalProperties: false };
  return { task: { ask, fields, examples, schema, validate: standard.validate } };
}

function groundedKind(t: Type): Grounded | undefined {
  if (isDate(t)) return "date";
  if (t.kind === "tag") return groundedKind(t.base);
  if (t.kind === "primitive") return t.name === "string" ? "text" : t.name === "int" || t.name === "float" ? "number" : undefined;
  return undefined;
}
export const isDate = (t: Type): boolean => t.kind === "tag" && t.name === "Date";
