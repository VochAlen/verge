export type TokenKind = "kw" | "ident" | "string" | "number" | "sym" | "eof";

export interface Token {
  kind: TokenKind;
  value: string;
  line: number;
  column: number;
  file: string;
}

export type TypeAst =
  | { kind: "named"; name: string; line: number; column: number }
  | { kind: "generic"; name: string; args: TypeAst[]; line: number; column: number }
  | { kind: "object"; fields: { name: string; type: TypeAst }[]; line: number; column: number }
  | { kind: "fn"; params: TypeAst[]; ret: TypeAst; err?: TypeAst; line: number; column: number };

export type DeclAst =
  /** `export { A } from "./a"`: passes a name on without bringing it into this module. */
  | { kind: "export"; names: string[]; from: string; line: number; column: number; file: string }
  | { kind: "import"; names: string[]; from: string; line: number; column: number; file: string }
  | { kind: "tag"; name: string; base: TypeAst; module: string; line: number; column: number; file: string }
  | {
      kind: "schema";
      name: string;
      fields: { name: string; type: TypeAst; where?: ExprAst; message?: string }[];
      module: string;
      line: number;
      column: number;
      file: string;
    }
  | {
      kind: "union";
      name: string;
      variants: { name: string; fields: { name: string; type: TypeAst }[] }[];
      module: string;
      line: number;
      column: number;
      file: string;
    }
  | {
      kind: "fn";
      name: string;
      params: { name: string; type: TypeAst }[];
      ret: TypeAst;
      err?: TypeAst;
      body: StmtAst[];
      module: string;
      line: number;
      column: number;
      file: string;
    };

export type StmtAst =
  | { kind: "let"; name: string; mutable: boolean; type?: TypeAst; init: ExprAst; line: number; column: number; file: string }
  | { kind: "assign"; name: string; value: ExprAst; line: number; column: number; file: string }
  | { kind: "return"; value?: ExprAst; line: number; column: number; file: string }
  | { kind: "expr"; expr: ExprAst; line: number; column: number; file: string };

export type ExprAst =
  | {
      kind: "lit";
      value: string | number | boolean | null;
      litType: "string" | "int" | "float" | "bool" | "null";
      line: number;
      column: number;
      file: string;
    }
  | { kind: "ident"; name: string; line: number; column: number; file: string }
  | { kind: "self"; line: number; column: number; file: string }
  | { kind: "array"; items: ExprAst[]; line: number; column: number; file: string }
  | { kind: "object"; entries: { key: string; value: ExprAst }[]; line: number; column: number; file: string }
  | { kind: "unary"; op: "!" | "-"; operand: ExprAst; line: number; column: number; file: string }
  | { kind: "binary"; op: string; left: ExprAst; right: ExprAst; line: number; column: number; file: string }
  | { kind: "member"; object: ExprAst; prop: string; line: number; column: number; file: string }
  | { kind: "index"; object: ExprAst; index: ExprAst; line: number; column: number; file: string }
  | { kind: "call"; callee: ExprAst; args: ExprAst[]; line: number; column: number; file: string }
  | { kind: "try"; inner: ExprAst; line: number; column: number; file: string }
  | {
      kind: "lambda";
      params: { name: string; type?: TypeAst }[];
      ret?: TypeAst;
      body: ExprAst;
      line: number;
      column: number;
      file: string;
    }
  | { kind: "ifExpr"; cond: ExprAst; thenBody: StmtAst[]; elseBody: StmtAst[]; line: number; column: number; file: string }
  | { kind: "ifStmt"; cond: ExprAst; thenBody: StmtAst[]; elseBody?: StmtAst[]; line: number; column: number; file: string }
  | {
      kind: "match";
      subject: ExprAst;
      arms: {
        pattern: {
          kind: "wildcard" | "lit" | "variant";
          value: string | number | boolean;
          bind?: string;
          line: number;
          column: number;
        };
        body: ExprAst;
      }[];
      line: number;
      column: number;
      file: string;
    };
