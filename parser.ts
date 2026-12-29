import { Token, TokenKind, DeclAst, StmtAst, ExprAst, TypeAst } from "./ast.js";
import { Diagnostic, diag } from "./diagnostics.js";
import { Translate, translator } from "./messages.js";

class Recover extends Error {}

const BIN_PREC: Record<string, number> = {
  "||": 1, "&&": 2, "==": 3, "!=": 3,
  "<": 4, "<=": 4, ">": 4, ">=": 4,
  "+": 5, "-": 5, "*": 6, "/": 6, "%": 6,
};

export class Parser {
  private pos = 0;
  constructor(private readonly tokens: Token[], private readonly diags: Diagnostic[], private readonly module: string, private readonly file: string, private readonly t: Translate = translator("en")) {}
  private peek(offset = 0): Token { const idx = this.pos + offset; return idx >= 0 && idx < this.tokens.length ? this.tokens[idx] : this.tokens[this.tokens.length - 1]; }
  private next(): Token { const t = this.peek(0); if (this.pos < this.tokens.length - 1) this.pos++; return t; }
  private match(kind: TokenKind, value?: string): boolean { const t = this.peek(); if (t.kind === kind && (value === undefined || t.value === value)) { this.next(); return true; } return false; }
  private expect(kind: TokenKind, value?: string): Token {
    const t = this.peek();
    if (t.kind !== kind || (value !== undefined && t.value !== value)) {
      this.diags.push(diag("E103", "error", this.t("Expected '{0}', found '{1}'", value ?? kind, t.value || t.kind), this.file, t.line, t.column));
      throw new Recover();
    }
    return this.next();
  }
  /** A field name: keywords are allowed because JSON often has fields such as `type` and `from`. */
  private fieldName(): string {
    if (this.peek().kind === "kw") return this.next().value;
    return this.expect("ident").value;
  }
  private syncTop() { while (this.peek().kind !== "eof") { if (this.peek().kind === "kw" && ["import", "export", "tag", "schema", "type", "fn"].includes(this.peek().value)) return; this.next(); } }
  private syncStmt() {
    while (this.peek().kind !== "eof") {
      const t = this.peek();
      if (t.kind === "sym" && t.value === ";") { this.next(); return; }
      if (t.kind === "sym" && t.value === "}") return;
      if (t.kind === "kw" && ["let", "return", "if", "fn"].includes(t.value)) return;
      this.next();
    }
  }
  parseProgram(): DeclAst[] {
    const decls: DeclAst[] = [];
    while (this.peek().kind !== "eof") {
      try {
        const t = this.peek();
        if (t.kind === "kw" && (t.value === "import" || t.value === "export")) decls.push(this.parseImport(t.value));
        else if (t.kind === "kw" && t.value === "tag") decls.push(this.parseTag());
        else if (t.kind === "kw" && t.value === "schema") { this.next(); decls.push(this.parseSchema()); }
        else if (t.kind === "kw" && t.value === "type") decls.push(this.parseUnion());
        else if (t.kind === "kw" && t.value === "fn") decls.push(this.parseFn());
        else { this.diags.push(diag("E104", "error", this.t("Unexpected token '{0}'", t.value), this.file, t.line, t.column)); this.next(); }
      } catch (e) { if (!(e instanceof Recover)) throw e; this.syncTop(); }
    }
    return decls;
  }
  private parseImport(kind: "import" | "export"): DeclAst {
    const kw = this.expect("kw", kind); this.expect("sym", "{");
    const names: string[] = [];
    while (!this.match("sym", "}")) { names.push(this.expect("ident").value); this.match("sym", ","); }
    this.expect("kw", "from"); const from = this.expect("string").value; this.match("sym", ";");
    return { kind, names, from, line: kw.line, column: kw.column, file: this.file };
  }
  private parseTag(): DeclAst {
    const kw = this.expect("kw", "tag"); const name = this.expect("ident").value;
    this.expect("sym", "="); const base = this.parseTypeAst(); this.match("sym", ";");
    return { kind: "tag", name, base, module: this.module, line: kw.line, column: kw.column, file: this.file };
  }
  private parseSchema(): DeclAst {
    const kw = this.expect("kw", "type"); const name = this.expect("ident").value; this.expect("sym", "{");
    const fields: { name: string; type: TypeAst; where?: ExprAst; message?: string }[] = [];
    while (!this.match("sym", "}")) {
      const fname = this.fieldName(); this.expect("sym", ":");
      const ftype = this.parseTypeAst();
      const where = this.match("kw", "where") ? this.parseExpr() : undefined;
      const message = where && this.match("kw", "else") ? this.expect("string").value : undefined;
      this.match("sym", ","); fields.push({ name: fname, type: ftype, where, message });
    }
    return { kind: "schema", name, fields, module: this.module, line: kw.line, column: kw.column, file: this.file };
  }
  private parseUnion(): DeclAst {
    const kw = this.expect("kw", "type"); const name = this.expect("ident").value; this.expect("sym", "=");
    const variants: { name: string; fields: { name: string; type: TypeAst }[] }[] = [];
    this.match("sym", "|");
    do {
      const vname = this.expect("ident").value;
      const fields: { name: string; type: TypeAst }[] = [];
      if (this.match("sym", "(")) {
        while (!this.match("sym", ")")) {
          const fname = this.fieldName(); this.expect("sym", ":");
          fields.push({ name: fname, type: this.parseTypeAst() }); this.match("sym", ",");
        }
      }
      variants.push({ name: vname, fields });
    } while (this.match("sym", "|"));
    this.match("sym", ";");
    return { kind: "union", name, variants, module: this.module, line: kw.line, column: kw.column, file: this.file };
  }
  private parseFn(): DeclAst {
    const kw = this.expect("kw", "fn"); const name = this.expect("ident").value; this.expect("sym", "(");
    const params: { name: string; type: TypeAst }[] = [];
    while (!this.match("sym", ")")) {
      const pname = this.expect("ident").value; this.expect("sym", ":");
      params.push({ name: pname, type: this.parseTypeAst() }); this.match("sym", ",");
    }
    this.expect("sym", "->"); const ret = this.parseTypeAst();
    const err = this.match("sym", "!") ? this.parseTypeAst() : undefined;
    const body = this.parseBlock();
    return { kind: "fn", name, params, ret, err, body, module: this.module, line: kw.line, column: kw.column, file: this.file };
  }
  private parseTypeAst(): TypeAst {
    const t = this.peek();
    if (t.kind === "sym" && t.value === "(") {
      this.next(); const params: TypeAst[] = [];
      while (!this.match("sym", ")")) { params.push(this.parseTypeAst()); this.match("sym", ","); }
      this.expect("sym", "->"); const ret = this.parseTypeAst();
      const err = this.match("sym", "!") ? this.parseTypeAst() : undefined;
      return { kind: "fn", params, ret, err, line: t.line, column: t.column };
    }
    if (t.kind === "sym" && t.value === "{") {
      this.next(); const fields: { name: string; type: TypeAst }[] = [];
      while (!this.match("sym", "}")) {
        const fname = this.fieldName(); this.expect("sym", ":");
        fields.push({ name: fname, type: this.parseTypeAst() }); this.match("sym", ",");
      }
      return { kind: "object", fields, line: t.line, column: t.column };
    }
    if (t.kind === "kw" && t.value === "null") { this.next(); return { kind: "named", name: "null", line: t.line, column: t.column }; }
    const id = this.expect("ident"); let fullName = id.value;
    while (this.match("sym", ":")) {
      if (this.match("sym", ":")) { fullName += "::" + this.expect("ident").value; }
      else { this.pos--; break; }
    }
    if (this.match("sym", "<")) {
      const args: TypeAst[] = [];
      do { args.push(this.parseTypeAst()); } while (this.match("sym", ","));
      this.expect("sym", ">");
      return { kind: "generic", name: fullName, args, line: id.line, column: id.column };
    }
    return { kind: "named", name: fullName, line: id.line, column: id.column };
  }
  private parseBlock(): StmtAst[] {
    this.expect("sym", "{"); const stmts: StmtAst[] = [];
    while (!this.match("sym", "}")) {
      if (this.peek().kind === "eof") {
        const t = this.peek();
        this.diags.push(diag("E106", "error", this.t("Unclosed block '{ ... }'"), this.file, t.line, t.column));
        break;
      }
      if (this.peek().kind === "kw" && ["fn", "tag", "schema", "type", "import", "export"].includes(this.peek().value)) {
        const t = this.peek();
        this.diags.push(diag("E106", "error", this.t("Unclosed block '{ ... }' before '{0}'", t.value), this.file, t.line, t.column));
        throw new Recover();
      }
      try {
        const t = this.peek();
        if (t.kind === "kw" && t.value === "let") {
          this.next(); const mutable = this.match("kw", "mut"); const name = this.expect("ident").value;
          const type = this.match("sym", ":") ? this.parseTypeAst() : undefined;
          this.expect("sym", "="); const init = this.parseExpr(); this.match("sym", ";");
          stmts.push({ kind: "let", name, mutable, type, init, line: t.line, column: t.column, file: this.file });
        } else if (t.kind === "kw" && t.value === "return") {
          this.next();
          const bare = this.peek().kind === "sym" && [";", "}"].includes(this.peek().value);
          const value = bare ? undefined : this.parseExpr(); this.match("sym", ";");
          stmts.push({ kind: "return", value, line: t.line, column: t.column, file: this.file });
        } else if (t.kind === "ident" && this.peek(1).kind === "sym" && this.peek(1).value === "=") {
          const name = this.next().value; this.next(); const value = this.parseExpr(); this.match("sym", ";");
          stmts.push({ kind: "assign", name, value, line: t.line, column: t.column, file: this.file });
        } else {
          // `if` and `match` at the start of a statement end it: `if c { ... }\n -1` is not a subtraction.
          const block = t.kind === "kw" && (t.value === "if" || t.value === "match");
          const expr = block ? this.parsePrimary() : this.parseExpr(); this.match("sym", ";");
          stmts.push({ kind: "expr", expr, line: t.line, column: t.column, file: this.file });
        }
      } catch (e) { if (!(e instanceof Recover)) throw e; this.syncStmt(); }
    }
    return stmts;
  }
  private shorthand(t: Token): string {
    if (t.kind === "ident") return t.value;
    this.diags.push(diag("E103", "error", this.t("Expected ':' after key '{0}'", t.value), this.file, t.line, t.column));
    throw new Recover();
  }
  /** `a |> f(b)?` means `f(a, b)?`. */
  private pipeInto(arg: ExprAst, rhs: ExprAst): ExprAst {
    if (rhs.kind === "try") return { ...rhs, inner: this.pipeInto(arg, rhs.inner) };
    if (rhs.kind === "call") return { ...rhs, args: [arg, ...rhs.args] };
    return { kind: "call", callee: rhs, args: [arg], line: rhs.line, column: rhs.column, file: this.file };
  }
  private parseExpr(): ExprAst {
    let expr = this.parseBinary(1);
    while (this.match("sym", "|>")) expr = this.pipeInto(expr, this.parsePostfix());
    return expr;
  }
  private parseBinary(minPrec: number): ExprAst {
    let left = this.parseUnary();
    while (true) {
      const tok = this.peek(); const prec = tok.kind === "sym" ? BIN_PREC[tok.value] : undefined;
      if (prec === undefined || prec < minPrec) break;
      this.next(); const right = this.parseBinary(prec + 1);
      left = { kind: "binary", op: tok.value, left, right, line: tok.line, column: tok.column, file: this.file };
    }
    return left;
  }
  private parseUnary(): ExprAst {
    const t = this.peek();
    if (t.kind === "sym" && (t.value === "!" || t.value === "-")) {
      this.next();
      return { kind: "unary", op: t.value, operand: this.parseUnary(), line: t.line, column: t.column, file: this.file };
    }
    return this.parsePostfix();
  }
  private isTypedLambda(): boolean {
    if (this.peek().kind !== "sym" || this.peek().value !== "(") return false;
    let depth = 0;
    for (let k = 0; this.peek(k).kind !== "eof"; k++) {
      const v = this.peek(k).kind === "sym" ? this.peek(k).value : "";
      if (v === "(") depth++;
      else if (v === ")") { depth--; if (depth === 0) { const after = this.peek(k + 1).value; return after === "=>" || after === "->"; } }
    }
    return false;
  }
  private parsePostfix(): ExprAst {
    let expr = this.parsePrimary();
    while (true) {
      const t = this.peek();
      // `(` and `[` on a new line start a new statement instead of calling or indexing the previous one.
      const sameLine = t.line === this.peek(-1).line;
      if (this.match("sym", ".")) { const prop = this.fieldName(); expr = { kind: "member", object: expr, prop, line: t.line, column: t.column, file: this.file }; }
      else if (sameLine && this.match("sym", "[")) { const index = this.parseExpr(); this.expect("sym", "]"); expr = { kind: "index", object: expr, index, line: t.line, column: t.column, file: this.file }; }
      else if (this.match("sym", "?")) expr = { kind: "try", inner: expr, line: t.line, column: t.column, file: this.file };
      else if (sameLine && this.match("sym", "(")) {
        const args: ExprAst[] = [];
        while (!this.match("sym", ")")) { args.push(this.parseExpr()); this.match("sym", ","); }
        expr = { kind: "call", callee: expr, args, line: t.line, column: t.column, file: this.file };
      } else break;
    }
    return expr;
  }
  private parsePrimary(): ExprAst {
    const t = this.peek();
    if (t.kind === "ident" && this.peek(1).value === "=>") {
      const p = this.next(); this.next();
      return { kind: "lambda", params: [{ name: p.value }], body: this.parseExpr(), line: p.line, column: p.column, file: this.file };
    }
    if (this.isTypedLambda()) {
      this.expect("sym", "("); const params: { name: string; type?: TypeAst }[] = [];
      while (!this.match("sym", ")")) {
        const pname = this.expect("ident").value;
        const ptype = this.match("sym", ":") ? this.parseTypeAst() : undefined;
        params.push({ name: pname, type: ptype }); this.match("sym", ",");
      }
      const ret = this.match("sym", "->") ? this.parseTypeAst() : undefined;
      this.expect("sym", "=>");
      return { kind: "lambda", params, ret, body: this.parseExpr(), line: t.line, column: t.column, file: this.file };
    }
    if (t.kind === "kw" && t.value === "if") {
      this.next(); const cond = this.parseExpr(); const thenBody = this.parseBlock();
      let elseBody: StmtAst[] | undefined;
      if (this.match("kw", "else")) {
        if (this.peek().kind === "kw" && this.peek().value === "if") {
          const nested = this.parsePrimary();
          elseBody = [{ kind: "expr", expr: nested, line: nested.line, column: nested.column, file: this.file }];
        } else elseBody = this.parseBlock();
      }
      if (elseBody !== undefined) return { kind: "ifExpr", cond, thenBody, elseBody, line: t.line, column: t.column, file: this.file };
      return { kind: "ifStmt", cond, thenBody, line: t.line, column: t.column, file: this.file };
    }
    if (t.kind === "kw" && t.value === "match") {
      this.next(); const subject = this.parseBinary(1); this.expect("sym", "{");
      const arms: Extract<ExprAst, { kind: "match" }>["arms"] = [];
      while (!this.match("sym", "}")) {
        const pt = this.next();
        const negative = pt.kind === "sym" && pt.value === "-" && this.peek().kind === "number";
        let pattern: Extract<ExprAst, { kind: "match" }>["arms"][number]["pattern"];
        if ((pt.kind === "sym" && pt.value === "*") || (pt.kind === "ident" && pt.value === "_")) pattern = { kind: "wildcard", value: "", line: pt.line, column: pt.column };
        else if (negative) pattern = { kind: "lit", value: -Number(this.next().value), line: pt.line, column: pt.column };
        else if (pt.kind === "number") pattern = { kind: "lit", value: Number(pt.value), line: pt.line, column: pt.column };
        else if (pt.kind === "kw" && (pt.value === "true" || pt.value === "false")) pattern = { kind: "lit", value: pt.value === "true", line: pt.line, column: pt.column };
        else if (pt.kind === "string") pattern = { kind: "lit", value: pt.value, line: pt.line, column: pt.column };
        else if (pt.kind === "ident") {
          let bind: string | undefined;
          if (this.match("sym", "(")) { bind = this.expect("ident").value; this.expect("sym", ")"); }
          pattern = { kind: "variant", value: pt.value, bind, line: pt.line, column: pt.column };
        } else { this.diags.push(diag("E108", "error", this.t("Unsupported match pattern '{0}'", pt.value), this.file, pt.line, pt.column)); throw new Recover(); }
        this.expect("sym", "=>"); const body = this.parseExpr(); this.match("sym", ",");
        arms.push({ pattern, body });
      }
      return { kind: "match", subject, arms, line: t.line, column: t.column, file: this.file };
    }
    if (t.kind === "kw" && t.value === "self") { this.next(); return { kind: "self", line: t.line, column: t.column, file: this.file }; }
    this.next();
    if (t.kind === "string") return { kind: "lit", value: t.value, litType: "string", line: t.line, column: t.column, file: this.file };
    if (t.kind === "number") { const isFloat = t.value.includes("."); return { kind: "lit", value: Number(t.value), litType: isFloat ? "float" : "int", line: t.line, column: t.column, file: this.file }; }
    if (t.kind === "kw" && (t.value === "true" || t.value === "false")) return { kind: "lit", value: t.value === "true", litType: "bool", line: t.line, column: t.column, file: this.file };
    if (t.kind === "kw" && t.value === "null") return { kind: "lit", value: null, litType: "null", line: t.line, column: t.column, file: this.file };
    if (t.kind === "ident") return { kind: "ident", name: t.value, line: t.line, column: t.column, file: this.file };
    if (t.kind === "sym" && t.value === "(") { const inner = this.parseExpr(); this.expect("sym", ")"); return inner; }
    if (t.kind === "sym" && t.value === "[") {
      const items: ExprAst[] = [];
      while (!this.match("sym", "]")) { items.push(this.parseExpr()); this.match("sym", ","); }
      return { kind: "array", items, line: t.line, column: t.column, file: this.file };
    }
    if (t.kind === "sym" && t.value === "{") {
      const entries: { key: string; value: ExprAst }[] = [];
      while (!this.match("sym", "}")) {
        const kt = this.peek();
        const key = kt.kind === "string" ? this.next().value : this.fieldName();
        const value = this.match("sym", ":") ? this.parseExpr() : { kind: "ident" as const, name: this.shorthand(kt), line: kt.line, column: kt.column, file: this.file };
        this.match("sym", ","); entries.push({ key, value });
      }
      return { kind: "object", entries, line: t.line, column: t.column, file: this.file };
    }
    this.diags.push(diag("E107", "error", this.t("Expected an expression, found '{0}'", t.value || t.kind), this.file, t.line, t.column));
    throw new Recover();
  }
}
