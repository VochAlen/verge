import { IRProgram, IRFunction, IRBlockId, IRValueId } from "./ir-types.js";
import { Diagnostic, diag } from "../diagnostics.js";
import { Type, assignable, isAny, isNumeric, isPrim, isUnknown, typeName } from "../types.js";

const ARITHMETIC = ["add", "sub", "mul", "div", "idiv", "mod"];

/** Checks the invariants of the IR. An error here means a bug in the compiler, not in user code. */
export class IRValidator {
  private readonly valueTypes = new Map<IRValueId, Type>();
  private ok = true;
  constructor(private readonly diags: Diagnostic[]) {}

  private err(code: string, msg: string) {
    this.ok = false;
    this.diags.push(diag(code, "error", `Internal compiler error: ${msg}`, "<ir>", 0, 0));
  }

  validate(program: IRProgram): boolean {
    for (const fn of program.functions) this.validateFunction(fn, new Set());
    return this.ok;
  }

  private validateFunction(fn: IRFunction, outer: Set<IRValueId>) {
    const blocks = new Map(fn.blocks.map((b) => [b.id, b]));
    const preds = new Map<IRBlockId, IRBlockId[]>(fn.blocks.map((b) => [b.id, []]));
    for (const b of fn.blocks) {
      const t = b.terminator;
      for (const target of t.kind === "jump" ? [t.target] : t.kind === "branch" ? [t.ifTrue, t.ifFalse] : []) {
        if (!blocks.has(target)) { this.err("E602", `jump to missing block ${target} in '${fn.name}'`); return; }
        preds.get(target)!.push(b.id);
      }
    }

    // A value is defined on entry to a block only if it is defined on EVERY path to it.
    // Verge has no loops, so the graph is acyclic and one pass in topological order is enough.
    const out = new Map<IRBlockId, Set<IRValueId>>();
    const waiting = new Map([...preds].map(([id, p]) => [id, p.length]));
    const queue = [fn.blocks[0].id];
    while (queue.length > 0) {
      const b = blocks.get(queue.shift()!)!;
      const incoming = preds.get(b.id)!.map((p) => out.get(p)!);
      const defined = incoming.length === 0
        ? new Set([...outer, ...fn.params.map((p) => p.value)])
        : new Set([...incoming[0]].filter((v) => incoming.every((s) => s.has(v))));
      for (const p of fn.params) this.valueTypes.set(p.value, p.type);

      for (const i of b.instructions) {
        if (i.op === "phi") {
          const from = i.metadata.phiBlocks ?? [];
          if (from.length !== i.args.length || preds.get(b.id)!.some((p) => !from.includes(p))) this.err("E606", `phi %${i.result} does not cover every branch in '${fn.name}'`);
          i.args.forEach((a, k) => { if (!out.get(from[k])?.has(a)) this.err("E603", `%${a} is not defined in branch ${from[k]} of '${fn.name}'`); });
        } else {
          for (const a of i.args) if (!defined.has(a)) this.err("E603", `%${a} is used before it is defined in '${fn.name}'`);
        }
        if (ARITHMETIC.includes(i.op)) this.checkArithmetic(i.op, i.args);
        if (i.metadata.lambda) this.validateFunction(i.metadata.lambda, defined);
        defined.add(i.result);
        if (!this.valueTypes.has(i.result)) this.valueTypes.set(i.result, i.type);
      }

      const t = b.terminator;
      if (t.kind === "return") {
        if (!defined.has(t.value)) this.err("E603", `return value %${t.value} is not defined in '${fn.name}'`);
        const got = this.valueTypes.get(t.value);
        if (got && !assignable(got, fn.returnType)) this.err("E605", `'${fn.name}' returns ${typeName(got)} instead of ${typeName(fn.returnType)}`);
      } else if (t.kind === "branch" && !defined.has(t.cond)) this.err("E603", `condition %${t.cond} is not defined in '${fn.name}'`);

      out.set(b.id, defined);
      for (const next of t.kind === "jump" ? [t.target] : t.kind === "branch" ? [t.ifTrue, t.ifFalse] : []) {
        waiting.set(next, waiting.get(next)! - 1);
        if (waiting.get(next) === 0) queue.push(next);
      }
    }
    if (out.size !== fn.blocks.length) this.err("E601", `the graph of '${fn.name}' has a cycle or an unreachable block`);
  }

  private checkArithmetic(op: string, args: IRValueId[]) {
    const [l, r] = args.map((a) => this.valueTypes.get(a));
    if (!l || !r || [l, r].some((t) => isAny(t) || isUnknown(t))) return;
    const ok = (isNumeric(l) && isNumeric(r)) || (op === "add" && isPrim(l, "string") && isPrim(r, "string"));
    if (!ok) this.err("E604", `'${op}' on types ${typeName(l)} and ${typeName(r)}`);
  }
}
