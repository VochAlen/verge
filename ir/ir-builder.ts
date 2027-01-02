import { DeclAst, ExprAst, StmtAst } from "../ast.js";
import { IRProgram, IRFunction, IRBasicBlock, IRTerminator, IRValueId, IROp, IRGlobal, IRMetadata, globalKey } from "./ir-types.js";
import { Type, BOOL, INT, FLOAT, STRING, UNKNOWN, VOID, isAny, isPrim, isGeneric } from "../types.js";
import { Checker, FnSig } from "../checker.js";
import { ModuleInfo } from "../resolver.js";

type Expr<K extends ExprAst["kind"]> = Extract<ExprAst, { kind: K }>;
type Local = { id: IRValueId; type: Type; mutable: boolean };

/** Names the generated code must not take: keywords, globals the runtime uses, and TypeScript types. */
const RESERVED = [
  "arguments", "await", "break", "case", "catch", "class", "const", "continue", "debugger", "default", "delete", "do", "else",
  "enum", "eval", "export", "extends", "false", "finally", "for", "function", "if", "implements", "import", "in", "instanceof",
  "interface", "let", "new", "null", "package", "private", "protected", "public", "return", "static", "super", "switch", "this",
  "throw", "true", "try", "typeof", "var", "void", "while", "with", "yield",
  "Array", "Error", "Infinity", "Map", "NaN", "Number", "Object", "RangeError", "String", "Symbol", "TypeError", "undefined",
  "any", "bigint", "boolean", "never", "number", "object", "string", "symbol", "unknown",
];

const BINARY: Record<string, IROp> = {
  "+": "add", "-": "sub", "*": "mul", "/": "div", "%": "mod", "<": "lt", "<=": "lte", ">": "gt", ">=": "gte",
};

export class IRBuilder {
  private readonly functions: IRFunction[] = [];
  private readonly globals: IRGlobal[] = [];
  private readonly names = new Map<string, string>();
  private nextValueId = 0;
  private nextBlockId = 0;
  private fn!: IRFunction;
  private block!: IRBasicBlock;
  private scopes: Map<string, Local>[] = [];

  constructor(private readonly checker: Checker) {}

  build(modules: ModuleInfo[], entry: ModuleInfo): IRProgram {
    // The entry module picks names first, so its functions keep their own names in JS.
    const used = new Set(RESERVED);
    for (const mod of [entry, ...modules.filter((m) => m !== entry)]) {
      for (const d of mod.decls) {
        if (d.kind === "import" || d.kind === "export") continue;
        let name = d.name;
        for (let i = 1; used.has(name); i++) name = `${d.name}$${i}`;
        used.add(name);
        this.names.set(globalKey(mod.path, d.name), name);
      }
    }
    const exported = new Set<string>();
    for (const { binding } of this.checker.envs.get(entry.path)!.exports.values()) {
      if (binding.global) exported.add(globalKey(binding.global.module, binding.global.name));
    }
    for (const mod of modules) {
      const types = this.checker.envs.get(mod.path)!.types;
      for (const d of mod.decls) {
        if (d.kind === "import" || d.kind === "export") continue;
        const name = this.names.get(globalKey(mod.path, d.name))!;
        const global: IRGlobal = { name, sourceName: d.name, kind: d.kind, exported: exported.has(globalKey(mod.path, d.name)), type: UNKNOWN };
        if (d.kind === "fn") {
          const sig = this.checker.fnSigs.get(d)!;
          global.type = { kind: "fn", params: sig.params, ret: sig.full };
          this.buildFn(d, name, sig);
        } else global.type = types.get(d.name)!;
        if (d.kind === "schema") {
          global.wheres = [];
          global.constraints = [];
          global.inlineWheres = [];
          for (const f of d.fields) {
            if (!f.where) continue;
            const whereName = `${name}$where$${f.name}`;
            const type = global.type.kind === "schema" ? global.type.fields.get(f.name)! : UNKNOWN;
            const where = f.where;
            this.functions.push(this.buildBody(whereName, [{ name: "self", type }], BOOL, () => this.ret(this.emitExpr(where))));
            global.wheres.push([f.name, whereName, f.message]);
            global.constraints.push([f.name, jsonConstraints(where, type)]);
            const inline = inlineRule(where, type);
            if (inline) global.inlineWheres.push([f.name, inline]);
          }
        }
        this.globals.push(global);
      }
    }
    return { version: "1.1", functions: this.functions, globals: this.globals, names: this.names };
  }

  // --- Functions and blocks -------------------------------------------------

  private buildFn(d: Extract<DeclAst, { kind: "fn" }>, name: string, sig: FnSig) {
    const params = d.params.map((p, i) => ({ name: p.name, type: sig.params[i] }));
    this.functions.push(this.buildBody(name, params, sig.full, () => {
      if (isPrim(sig.full, "void")) {
        this.emitStmts(d.body);
        if (this.open) this.ret(this.unit());
      } else this.emitTailBlock(d.body);
    }));
  }

  /** Builds a function or a lambda; a lambda sees the scopes of the outer function. */
  private buildBody(name: string, params: { name: string; type: Type }[], returnType: Type, emit: () => void): IRFunction {
    const saved = { fn: this.fn, block: this.block };
    const fn: IRFunction = { name, params: params.map((p) => ({ ...p, value: this.nextValueId++ })), returnType, blocks: [] };
    this.fn = fn;
    this.block = this.newBlock();
    this.scoped(() => {
      for (const p of fn.params) this.define(p.name, p.value, p.type, false);
      emit();
    });
    pruneUnreachable(fn);
    this.fn = saved.fn;
    this.block = saved.block;
    return fn;
  }

  private newBlock(): IRBasicBlock {
    const b: IRBasicBlock = { id: this.nextBlockId++, instructions: [], terminator: { kind: "unreachable" } };
    this.fn.blocks.push(b);
    return b;
  }

  /** The block is not finished yet, so instructions can be added. */
  private get open(): boolean { return this.block.terminator.kind === "unreachable"; }
  private end(t: IRTerminator) { if (this.open) this.block.terminator = t; }
  private ret(value: IRValueId) { this.end({ kind: "return", value }); }

  private emit(op: IROp, type: Type, args: IRValueId[], at?: ExprAst | StmtAst, extra: IRMetadata = {}): IRValueId {
    const result = this.nextValueId++;
    const pos = at ? { line: at.line, column: at.column, file: at.file } : {};
    this.block.instructions.push({ result, type, op, args, metadata: { ...pos, ...extra } });
    return result;
  }
  /** The value of an expression that returns nothing. */
  private unit(): IRValueId { return this.emit("const", VOID, []); }

  private scoped<T>(run: () => T): T {
    this.scopes.push(new Map());
    try { return run(); } finally { this.scopes.pop(); }
  }
  private define(name: string, id: IRValueId, type: Type, mutable: boolean) {
    this.scopes[this.scopes.length - 1].set(name, { id, type, mutable });
  }
  private lookup(name: string): Local {
    for (let i = this.scopes.length - 1; i >= 0; i--) {
      const found = this.scopes[i].get(name);
      if (found) return found;
    }
    throw new Error(`Internal compiler error: '${name}' is not in scope`);
  }
  private typeOf(e: ExprAst): Type { return this.checker.exprTypes.get(e) ?? UNKNOWN; }

  // --- Statements -----------------------------------------------------------

  private emitStmts(stmts: StmtAst[]) {
    for (const s of stmts) {
      if (!this.open) return; // code after `return`
      this.emitStmt(s);
    }
  }

  private emitStmt(s: StmtAst) {
    if (s.kind === "let") {
      const val = this.emitExpr(s.init);
      const type = this.typeOf(s.init);
      // The copy gives the variable its own slot, so changing it leaves the source alone.
      this.define(s.name, s.mutable ? this.emit("copy", type, [val], s) : val, type, s.mutable);
    } else if (s.kind === "assign") {
      const val = this.emitExpr(s.value);
      const target = this.lookup(s.name);
      this.block.instructions.push({ result: target.id, type: target.type, op: "copy", args: [val], metadata: { line: s.line, column: s.column, file: s.file } });
    } else if (s.kind === "return") {
      if (s.value) this.emitReturn(s.value);
      else {
        const unit = this.unit();
        this.ret(isGeneric(this.fn.returnType, "Result") ? this.emit("result_ok", this.fn.returnType, [unit], s) : unit);
      }
    } else if (s.expr.kind === "ifExpr" || s.expr.kind === "ifStmt") {
      const e = s.expr;
      this.emitIf(e.cond, () => this.emitStmts(e.thenBody), () => this.emitStmts(e.kind === "ifExpr" ? e.elseBody : []));
    } else this.emitExpr(s.expr);
  }

  private emitReturn(e: ExprAst) {
    const val = this.emitExpr(e);
    this.ret(this.checker.wraps.has(e) ? this.emit("result_ok", this.fn.returnType, [val], e) : val);
  }

  private emitTailBlock(stmts: StmtAst[]) {
    const last = stmts[stmts.length - 1];
    if (last?.kind === "expr") {
      this.emitStmts(stmts.slice(0, -1));
      if (this.open) this.emitTailExpr(last.expr);
      return;
    }
    this.emitStmts(stmts);
    // Reached only in a `-> void ! E` function.
    if (this.open) this.ret(this.emit("result_ok", this.fn.returnType, [this.unit()]));
  }

  private emitTailExpr(e: ExprAst) {
    if (e.kind === "ifExpr") this.emitIf(e.cond, () => this.emitTailBlock(e.thenBody), () => this.emitTailBlock(e.elseBody));
    else if (e.kind === "match") this.emitMatch(e, (body) => { this.emitTailExpr(body); return undefined; });
    else this.emitReturn(e);
  }

  private emitBlockValue(stmts: StmtAst[]): IRValueId {
    const last = stmts[stmts.length - 1];
    this.emitStmts(last?.kind === "expr" ? stmts.slice(0, -1) : stmts);
    return last?.kind === "expr" && this.open ? this.emitExpr(last.expr) : this.unit();
  }

  // --- Branching ------------------------------------------------------------

  private emitIf(condExpr: ExprAst, then: () => IRValueId | void, otherwise: () => IRValueId | void, type: Type = VOID): IRValueId {
    const cond = this.emitExpr(condExpr);
    const start = this.block;
    const arms: { id: number; value: IRValueId | void; end: IRBasicBlock }[] = [];
    for (const run of [then, otherwise]) {
      const b = this.newBlock();
      this.block = b;
      const value = this.scoped(run);
      arms.push({ id: b.id, value, end: this.block });
    }
    start.terminator = { kind: "branch", cond, ifTrue: arms[0].id, ifFalse: arms[1].id };
    return this.merge(arms, type);
  }

  /** Joins branches into a new block. The phi picks a value by the branch that was taken. */
  private merge(arms: { value: IRValueId | void; end: IRBasicBlock }[], type: Type): IRValueId {
    const merge = this.newBlock();
    const live = arms.filter((a) => a.end.terminator.kind === "unreachable" && a.end !== merge);
    for (const a of live) a.end.terminator = { kind: "jump", target: merge.id };
    this.block = merge;
    const withValue = live.filter((a): a is { value: IRValueId; end: IRBasicBlock } => a.value !== undefined);
    if (withValue.length === 0) return this.unit();
    return this.emit("phi", type, withValue.map((a) => a.value), undefined, { phiBlocks: withValue.map((a) => a.end.id) });
  }

  private emitShortCircuit(e: Expr<"binary">): IRValueId {
    const l = this.emitExpr(e.left);
    const left = this.block;
    const rhs = this.newBlock();
    this.block = rhs;
    const r = this.emitExpr(e.right);
    const right = this.block;
    const merge = this.newBlock();
    left.terminator = e.op === "&&"
      ? { kind: "branch", cond: l, ifTrue: rhs.id, ifFalse: merge.id }
      : { kind: "branch", cond: l, ifTrue: merge.id, ifFalse: rhs.id };
    this.end({ kind: "jump", target: merge.id });
    this.block = merge;
    return this.emit("phi", BOOL, [l, r], e, { phiBlocks: [left.id, right.id] });
  }

  private emitMatch(e: Expr<"match">, emitArm: (body: ExprAst) => IRValueId | undefined): IRValueId {
    const subj = this.emitExpr(e.subject);
    const subjT = this.typeOf(e.subject);
    const arms: { value: IRValueId | undefined; end: IRBasicBlock }[] = [];
    for (const { pattern: p, body } of e.arms) {
      const test = this.block;
      let cond: IRValueId | undefined;
      if (p.kind === "lit") {
        const t = typeof p.value === "string" ? STRING : typeof p.value === "boolean" ? BOOL : Number.isInteger(p.value) ? INT : FLOAT;
        cond = this.emit("eq", BOOL, [subj, this.emit("const", t, [], e, { constValue: p.value })], e);
      } else if (p.kind === "variant") cond = this.emit("union_check", BOOL, [subj], e, { variantName: String(p.value) });

      const armBlock = this.newBlock();
      this.block = armBlock;
      const value = this.scoped(() => {
        const fields = subjT.kind === "union" && p.kind === "variant" ? subjT.variants.get(String(p.value)) : undefined;
        if (p.bind && fields) {
          const single = fields.length === 1;
          const type: Type = single ? fields[0].type : { kind: "object", fields: new Map(fields.map((f) => [f.name, f.type])) };
          const id = single ? this.emit("member", type, [subj], e, { memberName: fields[0].name }) : this.emit("copy", type, [subj], e);
          this.define(p.bind, id, type, false);
        }
        return emitArm(body);
      });
      arms.push({ value, end: this.block });
      if (cond === undefined) { test.terminator = { kind: "jump", target: armBlock.id }; break; }
      const next = this.newBlock();
      test.terminator = { kind: "branch", cond, ifTrue: armBlock.id, ifFalse: next.id };
      this.block = next;
    }
    // Exhaustive match without `_`: the last block stays `unreachable` and throws if a JS caller passes a bad value.
    return this.merge(arms, this.typeOf(e));
  }

  // --- Expressions ----------------------------------------------------------

  private emitExpr(e: ExprAst): IRValueId {
    const type = this.typeOf(e);
    switch (e.kind) {
      case "lit": return this.emit("const", type, [], e, { constValue: e.value });
      case "self": return this.lookup("self").id;
      case "ident": {
        const ref = this.checker.refs.get(e);
        if (ref) return this.emit("global", type, [], e, { globalName: this.globalName(ref.module, ref.name) });
        const local = this.lookup(e.name);
        // A mutable variable is read right away, before the rest of the expression can change it.
        return local.mutable ? this.emit("copy", type, [local.id], e) : local.id;
      }
      case "array": return this.emit("array", type, e.items.map((x) => this.emitExpr(x)), e);
      case "object": return this.emit("object", type, e.entries.map((en) => this.emitExpr(en.value)), e, { keys: e.entries.map((en) => en.key) });
      case "unary": return this.emit(e.op === "!" ? "not" : "neg", type, [this.emitExpr(e.operand)], e);
      case "binary": return this.emitBinary(e, type);
      case "member": return this.emitMember(e, type);
      case "index": return this.emit("index", type, [this.emitExpr(e.object), this.emitExpr(e.index)], e);
      case "call": return this.emitCall(e, type);
      case "try": {
        const inner = this.emitExpr(e.inner);
        const check = this.emit("result_check", BOOL, [inner], e);
        const start = this.block;
        const errBlock = this.newBlock();
        this.block = errBlock;
        const error = this.emit("result_error", UNKNOWN, [inner], e);
        this.ret(this.emit("result_err", this.fn.returnType, [error], e));
        const okBlock = this.newBlock();
        start.terminator = { kind: "branch", cond: check, ifTrue: okBlock.id, ifFalse: errBlock.id };
        this.block = okBlock;
        return this.emit("result_value", type, [inner], e);
      }
      case "lambda": {
        const fnT = type.kind === "fn" ? type : { params: e.params.map(() => UNKNOWN), ret: UNKNOWN };
        const params = e.params.map((p, i) => ({ name: p.name, type: fnT.params[i] }));
        const lambda = this.buildBody("<lambda>", params, fnT.ret, () => this.ret(this.emitExpr(e.body)));
        return this.emit("lambda", type, [], e, { lambda });
      }
      case "ifExpr": return this.emitIf(e.cond, () => this.emitBlockValue(e.thenBody), () => this.emitBlockValue(e.elseBody), type);
      case "ifStmt": return this.emitIf(e.cond, () => this.emitStmts(e.thenBody), () => undefined);
      case "match": return this.emitMatch(e, (body) => this.emitExpr(body));
    }
  }

  private globalName(module: string, name: string): string {
    return this.names.get(globalKey(module, name)) ?? `$${name}`; // the built-in Ok and Err
  }

  private emitBinary(e: Expr<"binary">, type: Type): IRValueId {
    if (e.op === "&&" || e.op === "||") return this.emitShortCircuit(e);
    const args = [this.emitExpr(e.left), this.emitExpr(e.right)];
    if (e.op === "==" || e.op === "!=") {
      const simple = [e.left, e.right].some((x) => isScalar(this.typeOf(x)));
      if (simple) return this.emit(e.op === "==" ? "eq" : "ne", BOOL, args, e);
      const eq = this.emit("deep_eq", BOOL, args, e);
      return e.op === "==" ? eq : this.emit("not", BOOL, [eq], e);
    }
    const op = e.op === "/" && isPrim(type, "int") ? "idiv" : BINARY[e.op];
    return this.emit(op, type, args, e);
  }

  private emitMember(e: Expr<"member">, type: Type): IRValueId {
    const objT = this.typeOf(e.object);
    const obj = this.emitExpr(e.object);
    if (objT.kind === "tag") return this.emit("copy", type, [obj], e); // a tag exists only in the compiler
    if (isGeneric(objT, "Option")) return this.emit(e.prop === "isSome" ? "option_is_some" : "option_is_none", BOOL, [obj], e);
    if (isGeneric(objT, "Result") && e.prop !== "ok") return this.emit(e.prop === "value" ? "result_value" : "result_error", type, [obj], e);
    // In JS the schema method is called `check`; runtime.ts explains why.
    const isSchema = this.checker.refs.get(e.object)?.kind === "schema";
    return this.emit("member", type, [obj], e, { memberName: isSchema ? "check" : e.prop, ...(isAny(objT) ? { loose: true } : {}) });
  }

  private emitCall(e: Expr<"call">, type: Type): IRValueId {
    const c = e.callee;
    const receiver = this.checker.methods.get(e);
    if (receiver && c.kind === "member") {
      const obj = this.emitExpr(c.object);
      const args = e.args.map((a) => this.emitExpr(a));
      return this.emit("call_method", type, [obj, ...args], e, { memberName: c.prop, receiver: receiver === "any" ? "native" : receiver });
    }
    const ref = this.checker.refs.get(c);
    if (ref?.kind === "builtin" && ref.name === "Map") return this.emit("map_new", type, [], e);
    if (ref?.kind === "builtin") {
      const arg = e.args.length > 0 ? this.emitExpr(e.args[0]) : this.unit();
      return this.emit(ref.name === "Ok" ? "result_ok" : "result_err", type, [arg], e);
    }
    if (ref) return this.emit("call", type, e.args.map((a) => this.emitExpr(a)), e, { globalName: this.globalName(ref.module, ref.name) });
    const callee = this.emitExpr(c);
    return this.emit("call", type, [callee, ...e.args.map((a) => this.emitExpr(a))], e);
  }
}

/**
 * Turns simple `where` rules into JSON Schema constraints: `self >= 1 && self.length <= 9`.
 * Other rules do not show in JSON Schema, but `parse` still enforces them.
 */
function jsonConstraints(e: ExprAst, type: Type): Record<string, number> {
  if (e.kind !== "binary") return {};
  if (e.op === "&&") {
    const out = jsonConstraints(e.left, type);
    for (const [k, v] of Object.entries(jsonConstraints(e.right, type))) {
      const upper = k.startsWith("max") || k === "exclusiveMaximum";
      out[k] = k in out ? (upper ? Math.min(out[k], v) : Math.max(out[k], v)) : v;
    }
    return out;
  }
  const n = e.right.kind === "lit" ? e.right.value : e.right.kind === "unary" && e.right.op === "-" && e.right.operand.kind === "lit" ? -Number(e.right.operand.value) : null;
  if (typeof n !== "number") return {};
  while (type.kind === "tag") type = type.base;
  if (isSelf(e.left) && (isPrim(type, "int") || isPrim(type, "float"))) {
    switch (e.op) {
      case ">=": return { minimum: n };
      case ">": return { exclusiveMinimum: n };
      case "<=": return { maximum: n };
      case "<": return { exclusiveMaximum: n };
      case "==": return { minimum: n, maximum: n };
    }
  }
  if (e.left.kind === "member" && e.left.prop === "length" && isSelf(e.left.object)) {
    const array = isGeneric(type, "Array") || isGeneric(type, "NonEmpty");
    if (!array && !isPrim(type, "string")) return {};
    const min = array ? "minItems" : "minLength";
    const max = array ? "maxItems" : "maxLength";
    const low = (v: number): Record<string, number> => (v <= 0 ? {} : { [min]: v });
    const high = (v: number): Record<string, number> => (v < 0 ? {} : { [max]: v });
    switch (e.op) {
      case ">=": return low(Math.ceil(n));
      case ">": return low(Math.floor(n) + 1);
      case "<=": return high(Math.floor(n));
      case "<": return high(Math.ceil(n) - 1);
      case "==": return { ...low(n), ...high(n) };
    }
  }
  return {};
}

/**
 * Writes a rule made only of comparisons and text searches on the field as one JS expression.
 * Null for anything else: the rule then stays a function call.
 */
function inlineRule(e: ExprAst, type: Type): string | null {
  while (type.kind === "tag") type = type.base;
  const text = isPrim(type, "string");
  const number = isPrim(type, "int") || isPrim(type, "float");
  if (!text && !number) return null;
  const operand = (x: ExprAst): { code: string; kind: "text" | "number" } | null => {
    if (isSelf(x)) return { code: "$self", kind: text ? "text" : "number" };
    if (x.kind === "member" && x.prop === "length" && text && isSelf(x.object)) return { code: "$self.length", kind: "number" };
    if (x.kind === "unary" && x.op === "-" && x.operand.kind === "lit" && typeof x.operand.value === "number") return { code: `(-${JSON.stringify(x.operand.value)})`, kind: "number" };
    if (x.kind === "lit" && (typeof x.value === "string" || typeof x.value === "number")) return { code: JSON.stringify(x.value), kind: typeof x.value === "string" ? "text" : "number" };
    return null;
  };
  const rule = (x: ExprAst): string | null => {
    if (x.kind === "unary" && x.op === "!") { const a = rule(x.operand); return a && `!${a}`; }
    if (x.kind === "call" && x.callee.kind === "member" && text && isSelf(x.callee.object) && ["includes", "startsWith", "endsWith"].includes(x.callee.prop)) {
      const [arg] = x.args;
      return arg?.kind === "lit" && typeof arg.value === "string" ? `$self.${x.callee.prop}(${JSON.stringify(arg.value)})` : null;
    }
    if (x.kind !== "binary") return null;
    if (x.op === "&&" || x.op === "||") {
      const [a, b] = [rule(x.left), rule(x.right)];
      return a && b && `(${a} ${x.op} ${b})`;
    }
    const js = { "==": "===", "!=": "!==", "<": "<", "<=": "<=", ">": ">", ">=": ">=" }[x.op];
    const [a, b] = [operand(x.left), operand(x.right)];
    return js && a && b && a.kind === b.kind ? `(${a.code} ${js} ${b.code})` : null;
  };
  return rule(e);
}

/** `self`, or `self.value` when the field is a tag. */
function isSelf(e: ExprAst): boolean {
  return e.kind === "self" || (e.kind === "member" && e.prop === "value" && isSelf(e.object));
}

/** Types for which `===` is enough, even when the other side is an Option. */
function isScalar(t: Type): boolean {
  if (t.kind === "tag") return isScalar(t.base);
  return t.kind === "primitive" && !isAny(t) && t.name !== "Raw";
}

function pruneUnreachable(fn: IRFunction) {
  const byId = new Map(fn.blocks.map((b) => [b.id, b]));
  const live = new Set<number>();
  const stack = [fn.blocks[0].id];
  while (stack.length > 0) {
    const id = stack.pop()!;
    if (live.has(id)) continue;
    live.add(id);
    const t = byId.get(id)!.terminator;
    if (t.kind === "jump") stack.push(t.target);
    else if (t.kind === "branch") stack.push(t.ifTrue, t.ifFalse);
  }
  fn.blocks = fn.blocks.filter((b) => live.has(b.id));
  for (const b of fn.blocks) {
    for (const i of b.instructions) {
      if (i.op !== "phi") continue;
      const keep = i.metadata.phiBlocks!.map((p) => live.has(p));
      i.args = i.args.filter((_, k) => keep[k]);
      i.metadata.phiBlocks = i.metadata.phiBlocks!.filter((_, k) => keep[k]);
    }
  }
}
