import { DeclAst, TypeAst, ExprAst, StmtAst } from "./ast.js";
import { Diagnostic, diag } from "./diagnostics.js";
import { Binding, GlobalRef, Scope } from "./scope.js";
import { MessageKey, Translate, translator } from "./messages.js";
import { ModuleInfo } from "./resolver.js";
import {
  Type, GenericName, PRIM, GEN, FN, ANY, UNKNOWN, VOID, BOOL, STRING, INT, FLOAT, RAW, NEVER,
  assignable, join, isAny, isUnknown, isPrim, isNumeric, isGeneric, typeName,
} from "./types.js";

type Decl<K extends DeclAst["kind"]> = Extract<DeclAst, { kind: K }>;
type Expr<K extends ExprAst["kind"]> = Extract<ExprAst, { kind: K }>;
type Pos = { file: string; line: number; column: number };

export interface FnSig { params: Type[]; ret: Type; err?: Type; full: Type }
export interface ModuleEnv {
  types: Map<string, Type>;
  scope: Scope;
  /** Names that other modules may import, including `export ... from`. */
  exports: Map<string, { type?: Type; binding: Binding }>;
}

const GENERICS: Record<GenericName, number> = { Array: 1, NonEmpty: 1, Option: 1, Result: 2, Map: 2 };

export class Checker {
  /** Results the IR builder reads, so that types are not inferred twice. */
  readonly exprTypes = new Map<ExprAst, Type>();
  readonly refs = new Map<ExprAst, GlobalRef>();
  /** Calls of built-in methods: the type of the receiver. */
  readonly methods = new Map<ExprAst, GenericName | "any" | "native">();
  /** Return values that must be wrapped in `Ok(...)`. */
  readonly wraps = new Set<ExprAst>();
  readonly fnSigs = new Map<DeclAst, FnSig>();
  readonly envs = new Map<string, ModuleEnv>();

  private readonly typeCache = new Map<TypeAst, Type>();
  private readonly baseTypes = new Map<string, Type>();
  private readonly baseScope = new Scope();
  private env!: ModuleEnv;
  /** `null` inside lambdas and `where` rules, where `return` and `?` make no sense. */
  private fn: FnSig | null = null;

  constructor(private readonly diags: Diagnostic[], private readonly t: Translate = translator("en")) {
    for (const p of ["string", "int", "float", "bool", "null", "void", "Raw", "any"] as const) this.baseTypes.set(p, PRIM(p));
    const builtin = (name: string, type: Type) => this.baseScope.define(name, type, false, { kind: "builtin", name, module: "" });
    builtin("Ok", FN([ANY], GEN("Result", ANY, ANY)));
    builtin("Err", FN([ANY], GEN("Result", ANY, ANY)));
    builtin("Map", FN([], GEN("Map", ANY, ANY)));
  }

  private err(code: string, msg: string, at: Pos) {
    this.diags.push(diag(code, "error", msg, at.file, at.line, at.column));
  }

  // --- Types ----------------------------------------------------------------

  resolveTypeAst(ast: TypeAst, file: string): Type {
    let t = this.typeCache.get(ast);
    if (!t) { t = this.resolveUncached(ast, file); this.typeCache.set(ast, t); }
    return t;
  }

  private resolveUncached(ast: TypeAst, file: string): Type {
    const at = { file, line: ast.line, column: ast.column };
    if (ast.kind === "named") {
      const found = this.env.types.get(ast.name) ?? this.baseTypes.get(ast.name);
      if (!found) { this.err("E201", this.t("Unknown type '{0}'", ast.name), at); return UNKNOWN; }
      return found;
    }
    if (ast.kind === "object") {
      const fields = new Map<string, Type>();
      for (const f of ast.fields) {
        if (fields.has(f.name)) this.err("E408", this.t("Duplicate field '{0}' in object type", f.name), at);
        fields.set(f.name, this.resolveTypeAst(f.type, file));
      }
      return { kind: "object", fields };
    }
    if (ast.kind === "fn") {
      const ret = this.resolveTypeAst(ast.ret, file);
      const full = ast.err ? GEN("Result", ret, this.resolveTypeAst(ast.err, file)) : ret;
      return FN(ast.params.map((p) => this.resolveTypeAst(p, file)), full);
    }
    if (!Object.hasOwn(GENERICS, ast.name)) {
      this.err("E202", this.t("Unknown generic type '{0}'", ast.name), at);
      return UNKNOWN;
    }
    const name = ast.name as GenericName;
    if (ast.args.length !== GENERICS[name]) {
      this.err("E203", this.t("Wrong number of type arguments for '{0}': expected {1}", name, GENERICS[name]), at);
      return UNKNOWN;
    }
    const args = ast.args.map((a) => this.resolveTypeAst(a, file));
    if (name === "Option" && (isGeneric(args[0], "Option") || isPrim(args[0], "null"))) {
      this.err("E204", this.t("Option<Option<T>> and Option<null> are not allowed because 'null' would be ambiguous"), at);
      return UNKNOWN;
    }
    return GEN(name, ...args);
  }

  // --- Declarations ---------------------------------------------------------

  /** Modules must come in the order the resolver returns: dependencies before their users. */
  registerModules(modules: ModuleInfo[]) {
    for (const mod of modules) {
      this.env = { types: new Map(), scope: new Scope(this.baseScope), exports: new Map() };
      this.envs.set(mod.path, this.env);
      const { types, scope, exports } = this.env;

      for (const imp of mod.imports) {
        const dep = this.envs.get(imp.path);
        if (!dep) continue;
        for (const name of imp.names) {
          const found = dep.exports.get(name);
          if (!found) continue;
          if (imp.kind === "export") { exports.set(name, found); continue; }
          if (found.type) types.set(name, found.type);
          if (!scope.define(name, found.binding.type, false, found.binding.global)) this.err("E409", this.t("Duplicate import '{0}'", name), imp);
        }
      }

      // Empty types first, then their contents: this makes `type Tree = | Node(left: Tree)` work.
      for (const d of mod.decls) {
        if (d.kind !== "tag" && d.kind !== "schema" && d.kind !== "union") continue;
        if (types.has(d.name) || this.baseTypes.has(d.name)) { this.err("E409", this.t("Type '{0}' is already declared", d.name), d); continue; }
        const id = { name: d.name, module: d.module };
        types.set(d.name, d.kind === "tag" ? { kind: "tag", ...id, base: UNKNOWN }
          : d.kind === "schema" ? { kind: "schema", ...id, fields: new Map() }
          : { kind: "union", ...id, variants: new Map() });
      }
      for (const d of mod.decls) {
        if (d.kind === "import" || d.kind === "export") continue;
        this.registerDecl(d);
        const binding = scope.lookup(d.name);
        if (binding) exports.set(d.name, { type: d.kind === "fn" ? undefined : types.get(d.name), binding });
      }
      for (const d of mod.decls) if (d.kind === "tag") this.checkTagCycle(d);
    }
  }

  private registerDecl(d: Exclude<DeclAst, { kind: "import" | "export" }>) {
    let type: Type;
    if (d.kind === "fn") {
      const params = d.params.map((p) => this.resolveTypeAst(p.type, d.file));
      const ret = this.resolveTypeAst(d.ret, d.file);
      const err = d.err ? this.resolveTypeAst(d.err, d.file) : undefined;
      const full = err ? GEN("Result", ret, err) : ret;
      this.fnSigs.set(d, { params, ret, err, full });
      type = FN(params, full);
    } else {
      const self = this.env.types.get(d.name);
      if (!self || self.kind !== d.kind) return; // duplicate declaration, already reported
      if (d.kind === "tag" && self.kind === "tag") {
        self.base = this.resolveTypeAst(d.base, d.file);
        type = FN([self.base], self);
      } else if (d.kind === "schema" && self.kind === "schema") {
        for (const f of d.fields) {
          if (self.fields.has(f.name)) this.err("E408", this.t("Duplicate field '{0}' in schema '{1}'", f.name, d.name), d);
          self.fields.set(f.name, this.resolveTypeAst(f.type, d.file));
        }
        type = { kind: "object", fields: new Map([["parse", FN([RAW], GEN("Result", self, STRING))]]) };
      } else if (d.kind === "union" && self.kind === "union") {
        const members = new Map<string, Type>();
        for (const v of d.variants) {
          if (members.has(v.name)) this.err("E408", this.t("Duplicate variant '{0}' in '{1}'", v.name, d.name), d);
          const seen = new Set(["_tag"]);
          for (const f of v.fields) {
            if (seen.has(f.name)) this.err("E408", this.t("Field '{0}' in variant '{1}' is duplicated or reserved", f.name, v.name), d);
            seen.add(f.name);
          }
          const fields = v.fields.map((f) => ({ name: f.name, type: this.resolveTypeAst(f.type, d.file) }));
          self.variants.set(v.name, fields);
          members.set(v.name, fields.length === 0 ? self : FN(fields.map((f) => f.type), self));
        }
        type = { kind: "object", fields: members };
      } else return;
    }
    if (!this.env.scope.define(d.name, type, false, { kind: d.kind, name: d.name, module: d.module })) {
      this.err("E409", this.t("'{0}' is already declared", d.name), d);
    }
  }

  private checkTagCycle(d: Decl<"tag">) {
    const start = this.env.types.get(d.name);
    const seen = new Set<Type>();
    let t = start;
    while (t && t.kind === "tag") {
      if (seen.has(t)) { this.err("E205", this.t("Tag '{0}' is defined in terms of itself", d.name), d); return; }
      seen.add(t);
      t = t.base;
    }
  }

  checkModules(modules: ModuleInfo[]) {
    for (const mod of modules) {
      this.env = this.envs.get(mod.path)!;
      for (const d of mod.decls) {
        if (d.kind === "schema") this.checkWheres(d);
        else if (d.kind === "fn") this.checkFn(d);
      }
    }
  }

  private checkWheres(d: Decl<"schema">) {
    for (const f of d.fields) {
      if (!f.where) continue;
      const scope = new Scope(this.env.scope);
      scope.define("self", this.resolveTypeAst(f.type, d.file), false);
      this.fn = null;
      const t = this.checkExpr(f.where, scope);
      if (!assignable(t, BOOL)) this.err("E405", this.t("The 'where' rule on '{0}' must return bool", f.name), f.where);
    }
  }

  private checkFn(d: Decl<"fn">) {
    const sig = this.fnSigs.get(d)!;
    const scope = new Scope(this.env.scope);
    d.params.forEach((p, i) => {
      if (!scope.define(p.name, sig.params[i], false)) this.err("E408", this.t("Duplicate parameter '{0}'", p.name), d);
    });
    this.fn = sig;
    this.checkTailBlock(d.body, scope, d);
    this.fn = null;
  }

  // --- Return position ------------------------------------------------------
  // The last expression of a function is its return value. If that is an `if` or a
  // `match`, each branch is checked on its own, so one may return `Err(...)` and
  // another a plain value.

  private checkTailBlock(stmts: StmtAst[], scope: Scope, at: Pos) {
    const last = stmts[stmts.length - 1];
    const t = this.checkStmts(last?.kind === "expr" ? stmts.slice(0, -1) : stmts, scope);
    if (last?.kind === "expr") this.checkTailExpr(last.expr, scope);
    else if (!isPrim(t, "never") && !isPrim(this.fn!.ret, "void")) {
      this.err("E405", this.t("Missing return value of type {0}", typeName(this.fn!.full)), last ?? at);
    }
  }

  private checkTailExpr(e: ExprAst, scope: Scope) {
    if (e.kind === "ifExpr") {
      this.checkCond(e.cond, scope);
      this.checkTailBlock(e.thenBody, new Scope(scope), e);
      this.checkTailBlock(e.elseBody, new Scope(scope), e);
    } else if (e.kind === "match") {
      this.checkMatch(e, scope, (body, s) => this.checkTailExpr(body, s));
    } else this.checkReturn(e, scope, true);
  }

  private checkReturn(e: ExprAst, scope: Scope, tail = false) {
    const { ret, err, full } = this.fn!;
    const t = this.checkExpr(e, scope, full);
    const discard = tail && isPrim(ret, "void");
    if (!err) {
      if (!discard && !assignable(t, full)) this.err("E405", this.t("Expected return type {0}, found {1}", typeName(full), typeName(t)), e);
      return;
    }
    if (isGeneric(t, "Result") && assignable(t, full)) return;
    if (!discard && !assignable(t, ret)) this.err("E405", this.t("Expected {0} or {1}, found {2}", typeName(ret), typeName(full), typeName(t)), e);
    this.wraps.add(e);
  }

  // --- Statements -----------------------------------------------------------

  /** Returns NEVER if execution cannot continue past the statement, otherwise VOID. */
  private checkStmts(stmts: StmtAst[], scope: Scope): Type {
    let diverges = false;
    for (const s of stmts) if (isPrim(this.checkStmt(s, scope), "never")) diverges = true;
    return diverges ? NEVER : VOID;
  }

  private checkStmt(s: StmtAst, scope: Scope): Type {
    if (s.kind === "let") {
      const declared = s.type ? this.resolveTypeAst(s.type, s.file) : undefined;
      const t = this.checkExpr(s.init, scope, declared);
      if (declared && !assignable(t, declared)) this.err("E404", this.t("'{0}' is {1} and cannot hold {2}", s.name, typeName(declared), typeName(t)), s);
      if (!declared && isPrim(t, "void")) this.err("E404", this.t("The expression assigned to '{0}' has no value", s.name), s);
      if (!scope.define(s.name, declared ?? t, s.mutable)) this.err("E408", this.t("'{0}' is already defined in this scope", s.name), s);
      return t;
    }
    if (s.kind === "assign") {
      const found = scope.lookup(s.name);
      const t = this.checkExpr(s.value, scope, found?.type);
      if (!found) this.err("E401", this.t("Unknown variable '{0}'", s.name), s);
      else if (!found.mutable) this.err("E301", this.t("Cannot assign to '{0}': it is not declared with 'let mut'", s.name), s);
      else if (!assignable(t, found.type)) this.err("E404", this.t("'{0}' is {1} and cannot hold {2}", s.name, typeName(found.type), typeName(t)), s);
      return t;
    }
    if (s.kind === "return") {
      if (!this.fn) {
        this.err("E412", this.t("'return' is not allowed inside a lambda"), s);
        if (s.value) this.checkExpr(s.value, scope);
      } else if (s.value) this.checkReturn(s.value, scope);
      else if (!isPrim(this.fn.ret, "void")) this.err("E405", this.t("'return' without a value in a function that returns {0}", typeName(this.fn.full)), s);
      return NEVER;
    }
    // An expression used as a statement: its value is discarded, so branches need not agree.
    const e = s.expr;
    if (e.kind === "ifExpr") {
      this.checkCond(e.cond, scope);
      const a = this.checkStmts(e.thenBody, new Scope(scope));
      const b = this.checkStmts(e.elseBody, new Scope(scope));
      return this.record(e, isPrim(a, "never") && isPrim(b, "never") ? NEVER : VOID);
    }
    if (e.kind === "match") {
      this.checkMatch(e, scope, (body, sc) => { this.checkExpr(body, sc); });
      return this.record(e, VOID);
    }
    const t = this.checkExpr(e, scope);
    if (isGeneric(t, "Result")) this.diags.push(diag("W001", "warning", this.t("This Result is ignored; handle it or use '?'"), e.file, e.line, e.column));
    return t;
  }

  /** A block whose value is used, e.g. `let x = if a { 1 } else { 2 }`. */
  private checkBlockValue(stmts: StmtAst[], scope: Scope, expected?: Type): Type {
    const last = stmts[stmts.length - 1];
    if (last?.kind !== "expr") return this.checkStmts(stmts, scope);
    const before = this.checkStmts(stmts.slice(0, -1), scope);
    const t = this.checkExpr(last.expr, scope, expected);
    return isPrim(before, "never") ? NEVER : t;
  }

  // --- Expressions ----------------------------------------------------------

  private record(e: ExprAst, t: Type): Type {
    this.exprTypes.set(e, t);
    return t;
  }

  private checkExpr(e: ExprAst, scope: Scope, expected?: Type): Type {
    return this.record(e, this.inferExpr(e, scope, expected));
  }

  private checkCond(e: ExprAst, scope: Scope) {
    const t = this.checkExpr(e, scope);
    if (!assignable(t, BOOL)) this.err("E404", this.t("The 'if' condition must be bool, found {0}", typeName(t)), e);
  }

  private inferExpr(e: ExprAst, scope: Scope, expected?: Type): Type {
    switch (e.kind) {
      case "lit": return PRIM(e.litType);
      case "self": {
        const found = scope.lookup("self");
        if (!found) this.err("E401", this.t("'self' is available only in a 'where' rule"), e);
        return found?.type ?? UNKNOWN;
      }
      case "ident": {
        const found = scope.lookup(e.name);
        if (!found) { this.err("E401", this.t("Unknown name '{0}'", e.name), e); return UNKNOWN; }
        if (found.global) this.refs.set(e, found.global);
        if (found.global?.kind === "schema") {
          this.err("E402", this.t("'{0}' is a schema, not a value; use {0}.parse(...)", e.name), e);
          return UNKNOWN;
        }
        return found.type;
      }
      case "array": return this.inferArray(e, scope, expected);
      case "object": {
        const want = peel(expected, (t) => t.kind === "object" || t.kind === "schema") as Extract<Type, { kind: "object" }> | undefined;
        const fields = new Map<string, Type>();
        for (const en of e.entries) {
          if (fields.has(en.key)) this.err("E408", this.t("Duplicate key '{0}'", en.key), en.value);
          fields.set(en.key, this.checkExpr(en.value, scope, want?.fields.get(en.key)));
        }
        return { kind: "object", fields };
      }
      case "unary": {
        const t = this.checkExpr(e.operand, scope);
        if (e.op === "!") {
          if (!assignable(t, BOOL)) this.err("E404", this.t("Operator '!' requires bool"), e);
          return BOOL;
        }
        if (!isNumeric(t) && !isAny(t) && !isUnknown(t)) { this.err("E404", this.t("Unary '-' requires int or float"), e); return UNKNOWN; }
        return t;
      }
      case "binary": return this.inferBinary(e, scope);
      case "member": return this.inferMember(e, scope);
      case "index": {
        const obj = this.checkExpr(e.object, scope);
        const idx = this.checkExpr(e.index, scope);
        if (isAny(obj) || isUnknown(obj)) return obj;
        if (isGeneric(obj, "Array") || isGeneric(obj, "NonEmpty")) {
          if (!assignable(idx, INT)) this.err("E404", this.t("An array index must be int"), e.index);
          return obj.args[0];
        }
        this.err("E402", isGeneric(obj, "Map")
          ? this.t("Map<K, V> cannot be indexed; use map.get(key) and map.set(key, value)")
          : this.t("Type {0} cannot be indexed", typeName(obj)), e);
        return UNKNOWN;
      }
      case "call": return this.inferCall(e, scope, expected);
      case "try": {
        const inner = this.checkExpr(e.inner, scope);
        if (!this.fn?.err) this.err("E407", this.t("Operator '?' is allowed only in a function that declares an error (-> T ! E)"), e);
        if (isGeneric(inner, "Result")) {
          if (this.fn?.err && !assignable(inner.args[1], this.fn.err)) {
            this.err("E410", this.t("Operator '?' passes on error {0}, but the function declares {1}", typeName(inner.args[1]), typeName(this.fn.err)), e);
          }
          return inner.args[0];
        }
        if (!isAny(inner) && !isUnknown(inner)) this.err("E404", this.t("Operator '?' requires Result<T, E>, found {0}", typeName(inner)), e);
        return isAny(inner) ? ANY : UNKNOWN;
      }
      case "lambda": return this.inferLambda(e, scope, expected);
      case "ifExpr": {
        this.checkCond(e.cond, scope);
        const a = this.checkBlockValue(e.thenBody, new Scope(scope), expected);
        const b = this.checkBlockValue(e.elseBody, new Scope(scope), expected);
        return this.joinArms(a, b, e);
      }
      case "ifStmt": {
        this.checkCond(e.cond, scope);
        this.checkStmts(e.thenBody, new Scope(scope));
        return VOID;
      }
      case "match": {
        let result: Type = NEVER;
        this.checkMatch(e, scope, (body, s) => { result = this.joinArms(result, this.checkExpr(body, s, expected), body); });
        return result;
      }
    }
  }

  private joinArms(a: Type, b: Type, at: Pos): Type {
    const t = join(a, b);
    if (t === null) this.err("E413", this.t("Branches have incompatible types: {0} and {1}", typeName(a), typeName(b)), at);
    return t ?? UNKNOWN;
  }

  private inferArray(e: Expr<"array">, scope: Scope, expected?: Type): Type {
    const want = peel(expected, (t) => isGeneric(t, "Array") || isGeneric(t, "NonEmpty")) as Extract<Type, { kind: "generic" }> | undefined;
    if (want) {
      const el = want.args[0];
      for (const item of e.items) {
        const t = this.checkExpr(item, scope, el);
        if (!assignable(t, el)) this.err("E404", this.t("Array element is {0}, expected {1}", typeName(t), typeName(el)), item);
      }
      if (want.name === "NonEmpty" && e.items.length === 0) this.err("E404", this.t("A NonEmpty array cannot be empty"), e);
      return want;
    }
    if (e.items.length === 0) {
      this.err("E414", this.t("The type of this empty array is unknown; declare it, e.g. let x: Array<int> = []"), e);
      return GEN("Array", UNKNOWN);
    }
    let el: Type = NEVER;
    for (const item of e.items) {
      const t = this.checkExpr(item, scope);
      const merged = join(el, t);
      if (!merged) this.err("E404", this.t("Array element is {0}, but the previous ones are {1}", typeName(t), typeName(el)), item);
      el = merged ?? UNKNOWN;
    }
    return GEN("Array", el);
  }

  private inferBinary(e: Expr<"binary">, scope: Scope): Type {
    const l = this.checkExpr(e.left, scope);
    const r = this.checkExpr(e.right, scope);
    const loose = isAny(l) || isAny(r) || isUnknown(l) || isUnknown(r);
    const numeric = isNumeric(l) && isNumeric(r);
    const strings = isPrim(l, "string") && isPrim(r, "string");
    const fail = (need: MessageKey) => this.err("E404", this.t("Operator '{0}' requires {1}, found {2} and {3}", e.op, this.t(need), typeName(l), typeName(r)), e);
    switch (e.op) {
      case "&&": case "||":
        if (!assignable(l, BOOL) || !assignable(r, BOOL)) fail("bool operands");
        return BOOL;
      case "==": case "!=":
        if (!assignable(l, r) && !assignable(r, l)) fail("comparable types");
        return BOOL;
      case "<": case "<=": case ">": case ">=":
        if (!loose && !numeric && !strings) fail("two numbers or two strings");
        return BOOL;
      case "%":
        if (!loose && !(isPrim(l, "int") && isPrim(r, "int"))) fail("int operands");
        return INT;
    }
    if (loose) return isUnknown(l) || isUnknown(r) ? UNKNOWN : ANY;
    if (numeric) return isPrim(l, "int") && isPrim(r, "int") ? INT : FLOAT;
    if (e.op === "+" && strings) return STRING;
    fail(e.op === "+" ? "two numbers or two strings" : "two numbers");
    return UNKNOWN;
  }

  /** The left side of a dot. The only place where a schema name may stand. */
  private checkObject(e: ExprAst, scope: Scope): Type {
    const found = e.kind === "ident" ? scope.lookup(e.name) : undefined;
    if (found?.global?.kind !== "schema") return this.checkExpr(e, scope);
    this.refs.set(e, found.global);
    return this.record(e, found.type);
  }

  private inferMember(e: Expr<"member">, scope: Scope): Type {
    const obj = this.checkObject(e.object, scope);
    if (isAny(obj) || isUnknown(obj)) return obj;
    if (isPrim(obj, "Raw")) {
      this.err("E302", this.t("Cannot read '.{0}' from a Raw value; check it with Schema.parse(...) first", e.prop), e);
      return UNKNOWN;
    }
    const t = propertyType(obj, e.prop);
    if (t) return t;
    if (methodSig(obj, e.prop)) this.err("E402", this.t("Method '{0}' must be called: .{0}(...)", e.prop), e);
    else this.err("E402", this.t("Type {1} has no field '{0}'", e.prop, typeName(obj)), e);
    return UNKNOWN;
  }

  private inferCall(e: Expr<"call">, scope: Scope, expected?: Type): Type {
    const c = e.callee;
    if (c.kind === "member") {
      const obj = this.checkObject(c.object, scope);
      if (isAny(obj)) {
        e.args.forEach((a) => this.checkExpr(a, scope));
        this.methods.set(e, "any");
        return ANY;
      }
      const sig = methodSig(obj, c.prop);
      if (sig) {
        this.methods.set(e, obj.kind === "generic" ? obj.name : "native");
        const args = this.checkArgs(e, sig.params, scope);
        if (!sig.infer || obj.kind !== "generic") return sig.ret;
        const f = args[0];
        const out = f?.kind === "fn" ? f.ret : UNKNOWN;
        if (obj.name === "Result") return sig.infer === "err" ? GEN("Result", obj.args[0], out) : GEN("Result", out, obj.args[1]);
        // Mapping an Option to an Option does not nest them.
        if (obj.name === "Option") return isGeneric(out, "Option") ? out : GEN("Option", out);
        return GEN("Array", out);
      }
    }

    const fn = this.checkExpr(c, scope);
    const ref = this.refs.get(c);
    if (ref?.kind === "builtin") {
      if (ref.name === "Map") {
        this.checkArgs(e, [], scope);
        const want = peel(expected, (t) => isGeneric(t, "Map"));
        if (!want) this.err("E414", this.t("The type of this map is unknown; declare it, e.g. let m: Map<string, int> = Map()"), e);
        return want ?? UNKNOWN;
      }
      const want = peel(expected, (t) => isGeneric(t, "Result")) as Extract<Type, { kind: "generic" }> | undefined;
      const isOk = ref.name === "Ok";
      if (isOk && e.args.length === 0) return GEN("Result", VOID, want?.args[1] ?? ANY);
      const [t = UNKNOWN] = this.checkArgs(e, [ANY], scope, [want?.args[isOk ? 0 : 1]]);
      return isOk ? GEN("Result", t, want?.args[1] ?? ANY) : GEN("Result", want?.args[0] ?? ANY, t);
    }
    if (fn.kind !== "fn") {
      e.args.forEach((a) => this.checkExpr(a, scope));
      if (isAny(fn) || isUnknown(fn)) return fn;
      this.err("E403", this.t("This expression is not a function and cannot be called"), e);
      return UNKNOWN;
    }
    this.checkArgs(e, fn.params, scope);
    return fn.ret;
  }

  private checkArgs(e: Expr<"call">, params: Type[], scope: Scope, hints: (Type | undefined)[] = params): Type[] {
    const types = e.args.map((a, i) => this.checkExpr(a, scope, hints[i]));
    if (types.length !== params.length) this.err("E404", this.t("Expected arguments: {0}, found: {1}", params.length, types.length), e);
    else types.forEach((t, i) => {
      if (!assignable(t, params[i])) this.err("E404", this.t("Argument #{0} must be {1}, found {2}", i + 1, typeName(params[i]), typeName(t)), e.args[i]);
    });
    return types;
  }

  private inferLambda(e: Expr<"lambda">, scope: Scope, expected?: Type): Type {
    const want = expected?.kind === "fn" ? expected : undefined;
    const inner = new Scope(scope);
    const params = e.params.map((p, i) => {
      const t = p.type ? this.resolveTypeAst(p.type, e.file) : want?.params[i] ?? ANY;
      if (!inner.define(p.name, t, false)) this.err("E408", this.t("Duplicate parameter '{0}'", p.name), e);
      return t;
    });
    const declared = e.ret ? this.resolveTypeAst(e.ret, e.file) : undefined;
    const outer = this.fn;
    this.fn = null;
    const body = this.checkExpr(e.body, inner, declared ?? want?.ret);
    this.fn = outer;
    if (declared && !assignable(body, declared)) this.err("E405", this.t("The lambda returns {0}, but {1} is declared", typeName(body), typeName(declared)), e);
    return FN(params, declared ?? body);
  }

  private checkMatch(e: Expr<"match">, scope: Scope, checkArm: (body: ExprAst, scope: Scope) => void) {
    const subj = this.checkExpr(e.subject, scope);
    const seen = new Set<string | number | boolean>();
    let wildcard = false;
    for (const { pattern: p, body } of e.arms) {
      const at = { file: e.file, line: p.line, column: p.column };
      const armScope = new Scope(scope);
      if (wildcard) this.err("E411", this.t("This case comes after '_' and is never reached"), at);
      if (p.kind === "wildcard") wildcard = true;
      else {
        if (seen.has(p.value)) this.err("E411", this.t("Duplicate match pattern '{0}'", p.value), at);
        seen.add(p.value);
      }
      if (p.kind === "lit") {
        const t = typeof p.value === "string" ? STRING : typeof p.value === "boolean" ? BOOL : Number.isInteger(p.value) ? INT : FLOAT;
        if (!assignable(t, subj)) this.err("E404", this.t("A pattern of type {0} cannot match a value of type {1}", typeName(t), typeName(subj)), at);
      } else if (p.kind === "variant" && !isUnknown(subj)) {
        const fields = subj.kind === "union" ? subj.variants.get(String(p.value)) : undefined;
        if (!fields) this.err("E415", this.t("'{0}' is not a variant of {1}", p.value, typeName(subj)), at);
        if (p.bind) {
          if (fields?.length === 0) this.err("E415", this.t("Variant '{0}' has no data to bind to '{1}'", p.value, p.bind), at);
          armScope.define(p.bind, !fields?.length ? UNKNOWN : fields.length === 1 ? fields[0].type
            : { kind: "object", fields: new Map(fields.map((f) => [f.name, f.type])) }, false);
        }
      } else if (p.kind === "variant" && p.bind) armScope.define(p.bind, UNKNOWN, false);
      checkArm(body, armScope);
    }
    if (wildcard || isUnknown(subj)) return;
    const missing = subj.kind === "union" ? [...subj.variants.keys()].filter((v) => !seen.has(v))
      : isPrim(subj, "bool") ? [true, false].filter((v) => !seen.has(v)).map(String) : ["_"];
    if (missing.length > 0) this.err("E406", this.t("This match on '{0}' does not cover: {1}", typeName(subj), missing.join(", ")), e);
  }
}

/** Finds the wanted shape in the expected type, looking through Option<T> and Result<T, E>. */
function peel(t: Type | undefined, pred: (t: Type) => boolean): Type | undefined {
  if (!t || pred(t)) return t;
  return isGeneric(t, "Option") || isGeneric(t, "Result") ? peel(t.args[0], pred) : undefined;
}

function propertyType(obj: Type, prop: string): Type | undefined {
  if (obj.kind === "schema" || obj.kind === "object") return obj.fields.get(prop);
  if (obj.kind === "tag") return prop === "value" ? obj.base : undefined;
  if (isPrim(obj, "string")) return prop === "length" ? INT : undefined;
  if (obj.kind !== "generic") return undefined;
  switch (obj.name) {
    case "Array": case "NonEmpty": return prop === "length" ? INT : undefined;
    case "Map": return prop === "size" ? INT : undefined;
    case "Option": return prop === "isSome" || prop === "isNone" ? BOOL : undefined;
    case "Result": return prop === "ok" ? BOOL : prop === "value" ? obj.args[0] : prop === "error" ? obj.args[1] : undefined;
  }
}

/** `infer` means the return type comes from the function passed in. */
function methodSig(obj: Type, prop: string): { params: Type[]; ret: Type; infer?: "ok" | "err" } | undefined {
  if (obj.kind === "primitive") {
    if (obj.name === "string") {
      if (["toUpperCase", "toLowerCase", "trim"].includes(prop)) return { params: [], ret: STRING };
      if (prop === "slice") return { params: [INT, INT], ret: STRING };
      if (["includes", "startsWith", "endsWith"].includes(prop)) return { params: [STRING], ret: BOOL };
    }
    if (["int", "float", "bool"].includes(obj.name) && prop === "toString") return { params: [], ret: STRING };
    return undefined;
  }
  if (obj.kind !== "generic") return undefined;
  const [a, b] = obj.args;
  switch (obj.name) {
    case "Array": case "NonEmpty": switch (prop) {
      case "map": return { params: [FN([a], ANY)], ret: UNKNOWN, infer: "ok" };
      case "filter": return { params: [FN([a], BOOL)], ret: GEN("Array", a) };
      case "forEach": return { params: [FN([a], VOID)], ret: VOID };
      case "push": return { params: [a], ret: VOID };
      case "at": return { params: [INT], ret: isGeneric(a, "Option") ? a : GEN("Option", a) };
      case "join": return { params: [STRING], ret: STRING };
      default: return undefined;
    }
    case "Result": switch (prop) {
      case "map": return { params: [FN([a], ANY)], ret: UNKNOWN, infer: "ok" };
      case "mapErr": return { params: [FN([b], ANY)], ret: UNKNOWN, infer: "err" };
      case "unwrapOr": return { params: [a], ret: a };
      default: return undefined;
    }
    case "Option": switch (prop) {
      case "map": return { params: [FN([a], ANY)], ret: UNKNOWN, infer: "ok" };
      case "unwrapOr": return { params: [a], ret: a };
      default: return undefined;
    }
    case "Map": switch (prop) {
      case "get": return { params: [a], ret: isGeneric(b, "Option") ? b : GEN("Option", b) };
      case "set": return { params: [a, b], ret: VOID };
      case "has": return { params: [a], ret: BOOL };
      case "keys": return { params: [], ret: GEN("Array", a) };
      case "values": return { params: [], ret: GEN("Array", b) };
      default: return undefined;
    }
  }
}
