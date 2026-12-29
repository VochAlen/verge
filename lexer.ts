import { Token, TokenKind } from "./ast.js";
import { Diagnostic, diag } from "./diagnostics.js";
import { Translate, translator } from "./messages.js";

const KEYWORDS = new Set([
  "import", "export", "from", "tag", "schema", "type", "fn", "let", "mut",
  "match", "where", "true", "false", "null", "return", "if", "else", "self",
]);

const TWO_CHAR = new Set(["->", "|>", "=>", "==", "!=", "<=", ">=", "&&", "||"]);
const SIMPLE_ESCAPES: Record<string, string> = { n: "\n", r: "\r", t: "\t", "\\": "\\", '"': '"', "'": "'", "0": "\0" };

export function tokenize(source: string, file: string, diags: Diagnostic[], t: Translate = translator("en")): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  let line = 1;
  let column = 1;

  const adv = (n = 1) => {
    for (let k = 0; k < n; k++) {
      if (source[i] === "\n") { line++; column = 1; } else { column++; }
      i++;
    }
  };

  while (i < source.length) {
    const ch = source[i];
    if (ch === " " || ch === "\t" || ch === "\r" || ch === "\n") { adv(); continue; }
    if (ch === "/" && source[i + 1] === "/") { while (i < source.length && source[i] !== "\n") adv(); continue; }
    if (ch === '"') {
      const sLine = line; const sCol = column; let out = "";
      adv();
      while (i < source.length && source[i] !== '"') {
        if (source[i] === "\n") { diags.push(diag("E101", "error", t("Unterminated string (line ends before the closing quote)"), file, sLine, sCol)); break; }
        if (source[i] === "\\") {
          const escLine = line; const escCol = column; const nextCh = source[i + 1];
          if (!nextCh) { diags.push(diag("E109", "error", t("Incomplete escape sequence"), file, escLine, escCol)); adv(); }
          else if (nextCh in SIMPLE_ESCAPES) { out += SIMPLE_ESCAPES[nextCh]; adv(2); }
          else if (nextCh === "x" && /^[0-9a-fA-F]{2}$/.test(source.slice(i + 2, i + 4))) { out += String.fromCharCode(parseInt(source.slice(i + 2, i + 4), 16)); adv(4); }
          else if (nextCh === "u" && /^[0-9a-fA-F]{4}$/.test(source.slice(i + 2, i + 6))) { out += String.fromCharCode(parseInt(source.slice(i + 2, i + 6), 16)); adv(6); }
          else { diags.push(diag("E109", "error", t("Invalid escape sequence '\\{0}'", nextCh), file, escLine, escCol)); adv(2); }
        } else { out += source[i]; adv(); }
      }
      if (source[i] === '"') adv();
      else if (i >= source.length) diags.push(diag("E101", "error", t("Unterminated string (file ends before the closing quote)"), file, sLine, sCol));
      tokens.push({ kind: "string", value: out, line: sLine, column: sCol, file });
      continue;
    }
    if (/[0-9]/.test(ch)) {
      const sLine = line; const sCol = column; let num = ""; let dots = 0;
      // A dot belongs to the number only if a digit follows, so `1.toString()` is still a method call.
      while (i < source.length && (/[0-9]/.test(source[i]) || (source[i] === "." && /[0-9]/.test(source[i + 1] ?? "")))) {
        if (source[i] === ".") dots++;
        num += source[i]; adv();
      }
      const tooBig = dots === 0 && !Number.isSafeInteger(Number(num));
      const glued = i < source.length && /[a-zA-Z_]/.test(source[i]);
      if (dots > 1 || tooBig || glued) diags.push(diag("E102", "error", t("Invalid number '{0}'", num), file, sLine, sCol));
      tokens.push({ kind: "number", value: num, line: sLine, column: sCol, file });
      continue;
    }
    if (/[a-zA-Z_]/.test(ch)) {
      const sLine = line; const sCol = column; let id = "";
      while (i < source.length && /[a-zA-Z0-9_]/.test(source[i])) { id += source[i]; adv(); }
      tokens.push({ kind: KEYWORDS.has(id) ? "kw" : "ident", value: id, line: sLine, column: sCol, file });
      continue;
    }
    const two = source.slice(i, i + 2);
    if (TWO_CHAR.has(two)) { tokens.push({ kind: "sym", value: two, line, column, file }); adv(2); continue; }
    tokens.push({ kind: "sym", value: ch, line, column, file });
    adv();
  }
  tokens.push({ kind: "eof", value: "", line, column, file });
  return tokens;
}
