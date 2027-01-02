import { IRFunction, IRInstruction, IRProgram, IRValueId, globalKey } from "./ir-types.js";
import { Translate, translator } from "../messages.js";
import { Type } from "../types.js";
import { runtimeSource } from "../runtime/runtime.js";

/** What a runtime gives the interpreter. */
export const RUNTIME_EXPORTS = "{ $Ok, $Err, $tag, $schema, $union, $eq, $idiv, $imod, $index, $value, $error, $methods, $get, $call }";

/** An environment with a parent, so a lambda can read and change outer variables. */
class Env {
  private readonly vals = new Map<IRValueId, any>();
  constructor(private readonly parent?: Env) {}
  private owner(id: IRValueId): Env | undefined { return this.vals.has(id) ? this : this.parent?.owner(id); }
  get(id: IRValueId): any { return this.owner(id)?.vals.get(id); }
  set(id: IRValueId, v: any) { (this.owner(id) ?? this).vals.set(id, v); }
}

/**
 * Runs the IR directly, without generating JS. It serves the tests: a program must give
 * the same result here and in the JavaScript backend. Runtime functions are shared.
 */
export class IRInterpreter {
  /** Compiles the runtime at run time. Pages that forbid `eval` pass a runtime built in advance. */
  static loadRuntime(t: Translate): any {
    return new Function(`${runtimeSource(t)}\nreturn ${RUNTIME_EXPORTS};`)();
  }
  private readonly globals = new Map<string, any>();

  constructor(private readonly program: IRProgram, t: Translate = translator("en"), private readonly rt: any = IRInterpreter.loadRuntime(t)) {
    this.globals.set("$Ok", this.rt.$Ok).set("$Err", this.rt.$Err);
    for (const fn of program.functions) this.globals.set(fn.name, (...args: any[]) => this.run(fn, args));
    for (const g of program.globals) {
      const t = g.type;
      if (t.kind === "tag") this.globals.set(g.name, this.rt.$tag(g.sourceName, this.desc(t.base)));
      else if (t.kind === "union") {
        this.globals.set(g.name, this.rt.$union(g.sourceName, [...t.variants].map(([v, fs]) => [v, fs.map((f) => [f.name, this.desc(f.type)])])));
      } else if (t.kind === "schema") {
        const wheres = (g.wheres ?? []).map(([field, fn, message]) => [field, this.globals.get(fn), message]);
        this.globals.set(g.name, this.rt.$schema(g.sourceName, [...t.fields].map(([k, f]) => [k, this.desc(f)]), wheres, g.constraints ?? []));
      }
    }
  }

  /** Returns a global that the entry module exports: a function, schema, tag or union. */
  get(name: string): any {
    const g = this.program.globals.find((x) => x.exported && x.sourceName === name);
    if (!g) throw new Error(`'${name}' ne postoji u IR-u`);
    return this.globals.get(g.name);
  }
  call(name: string, args: any[]): any { return this.get(name)(...args); }

  private desc(t: Type): any {
    switch (t.kind) {
      case "primitive": return { k: t.name };
      case "tag": case "schema": case "union": {
        const name = this.program.names.get(globalKey(t.module, t.name))!;
        return { k: "ref", get: () => this.globals.get(name) };
      }
      case "generic":
        if (t.name === "Map") return { k: "Map", key: this.desc(t.args[0]), of: this.desc(t.args[1]) };
        if (t.name === "Result") return { k: "Result", of: this.desc(t.args[0]), err: this.desc(t.args[1]) };
        return { k: t.name, of: this.desc(t.args[0]) };
      case "object": return { k: "object", fields: [...t.fields].map(([k, v]) => [k, this.desc(v)]) };
      case "fn": return { k: "fn" };
      case "unknown": return { k: "any" };
    }
  }

  private run(fn: IRFunction, args: any[], parent?: Env): any {
    const env = new Env(parent);
    fn.params.forEach((p, i) => env.set(p.value, args[i]));
    let block = fn.blocks[0];
    let prev = -1;
    while (true) {
      for (const i of block.instructions) {
        env.set(i.result, i.op === "phi" ? env.get(i.args[i.metadata.phiBlocks!.indexOf(prev)]) : this.exec(i, i.args.map((a) => env.get(a)), env));
      }
      const t = block.terminator;
      if (t.kind === "return") return env.get(t.value);
      if (t.kind === "unreachable") throw new Error("unreachable");
      const target = t.kind === "jump" ? t.target : env.get(t.cond) ? t.ifTrue : t.ifFalse;
      prev = block.id;
      block = fn.blocks.find((b) => b.id === target)!;
    }
  }

  private exec(i: IRInstruction, a: any[], env: Env): any {
    const m = i.metadata;
    switch (i.op) {
      case "const": return m.constValue;
      case "copy": return a[0];
      case "global": return this.globals.get(m.globalName!);
      case "add": return a[0] + a[1];
      case "sub": return a[0] - a[1];
      case "mul": return a[0] * a[1];
      case "div": return a[0] / a[1];
      case "idiv": return this.rt.$idiv(a[0], a[1]);
      case "mod": return this.rt.$imod(a[0], a[1]);
      case "neg": return -a[0];
      case "not": return !a[0];
      case "eq": return a[0] === a[1];
      case "ne": return a[0] !== a[1];
      case "deep_eq": return this.rt.$eq(a[0], a[1]);
      case "lt": return a[0] < a[1];
      case "lte": return a[0] <= a[1];
      case "gt": return a[0] > a[1];
      case "gte": return a[0] >= a[1];
      case "array": return a;
      case "object": return Object.fromEntries(m.keys!.map((k, n) => [k, a[n]]));
      case "member": return m.loose ? this.rt.$get(a[0], m.memberName!) : a[0][m.memberName!];
      case "index": return this.rt.$index(a[0], a[1]);
      case "map_new": return new Map();
      case "result_ok": return this.rt.$Ok(a[0]);
      case "result_err": return this.rt.$Err(a[0]);
      case "result_check": return a[0].ok;
      case "result_value": return this.rt.$value(a[0]);
      case "result_error": return this.rt.$error(a[0]);
      case "option_is_some": return a[0] !== null;
      case "option_is_none": return a[0] === null;
      case "union_check": return a[0]._tag === m.variantName;
      case "call": return m.globalName ? this.globals.get(m.globalName)(...a) : a[0](...a.slice(1));
      case "call_method": return m.receiver === "native" ? this.rt.$call(a[0], m.memberName!, ...a.slice(1)) : this.rt.$methods[m.receiver!][m.memberName!](...a);
      case "lambda": return (...args: any[]) => this.run(m.lambda!, args, env);
      case "phi": throw new Error("phi is handled in run()");
    }
  }
}
