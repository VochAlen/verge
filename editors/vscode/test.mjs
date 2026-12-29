import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildSync } from "esbuild";
import oniguruma from "vscode-oniguruma";
import textmate from "vscode-textmate";

const require = createRequire(import.meta.url);
const here = import.meta.dirname;
const { outputFiles } = buildSync({ entryPoints: [join(here, "src/analyze.ts")], bundle: true, platform: "node", format: "esm", write: false });
const { analyze } = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString("base64")}`);
const none = () => undefined;

test("underlines the word an error points at", () => {
  const text = 'fn f() -> int {\r\n  missing + 1\r\n}\r\n';
  const [p] = analyze("/a.vg", text, none, "en").get("/a.vg");
  assert.deepEqual(p, { line: 1, start: 2, end: 9, code: "E401", message: "Unknown name 'missing'", warning: false });
});
test("messages in Montenegrin, warnings, and an error at the end of the file", () => {
  assert.equal(analyze("/a.vg", "fn f() -> int { x }", none, "me").get("/a.vg")[0].message, "Nepoznat identifikator 'x'");
  assert.equal(analyze("/a.vg", "fn g() -> int ! string { 1 } fn f() -> int { g() 1 }", none, "en").get("/a.vg")[0].warning, true);
  const [p] = analyze("/a.vg", "fn f() -> int { 1", none, "en").get("/a.vg");
  assert.ok(p.end > p.start);
});
test("uses unsaved text of imported files and reports their errors under their path", () => {
  const dir = mkdtempSync(join(tmpdir(), "verge-code-"));
  const [a, b] = [join(dir, "a.vg"), join(dir, "b.vg")];
  writeFileSync(b, "fn g() -> int { 1 }");
  const text = 'import { g } from "./b" fn f() -> int { g() }';
  assert.deepEqual([...analyze(a, text, none, "en")], [[a, []], [b, []]]);
  const edited = analyze(a, text, (p) => (p === b ? "fn g() -> int { true }" : undefined), "en");
  assert.equal(edited.get(b)[0].code, "E405");
  assert.equal(analyze(a, 'import { g } from "./nope"', none, "en").get(a)[0].code, "E502");
});

test("grammar gives every part of a contract the right scope", async () => {
  await oniguruma.loadWASM(readFileSync(require.resolve("vscode-oniguruma/release/onig.wasm")).buffer);
  const registry = new textmate.Registry({
    onigLib: Promise.resolve({ createOnigScanner: (p) => new oniguruma.OnigScanner(p), createOnigString: (s) => new oniguruma.OnigString(s) }),
    loadGrammar: async () => textmate.parseRawGrammar(readFileSync(join(here, "syntaxes/verge.tmLanguage.json"), "utf8"), "g.json"),
  });
  const grammar = await registry.loadGrammar("source.verge");
  const scope = (line, word) => {
    const at = line.indexOf(word);
    return grammar.tokenizeLine(line, textmate.INITIAL).tokens.find((t) => t.startIndex <= at && at < t.endIndex).scopes.at(-1);
  };
  const seats = '  type: int where self <= 9 else "Up to \\"9\\"" // note';
  assert.match(scope(seats, "type"), /property/);
  assert.match(scope(seats, "int"), /support\.type\.primitive/);
  assert.match(scope(seats, "where"), /keyword\.control/);
  assert.match(scope(seats, "self"), /variable\.language/);
  assert.match(scope(seats, "9"), /numeric/);
  assert.match(scope(seats, '\\"9'), /escape/);
  assert.match(scope(seats, "// note"), /comment/);
  assert.match(scope("schema type Booking {", "Booking"), /entity\.name\.type/);
  assert.match(scope("fn price(b: Booking) -> float {", "price"), /entity\.name\.function/);
  assert.match(scope("fn price(b: Booking) -> float {", "Booking"), /entity\.name\.type/);
  assert.match(scope("  let mut x = Booking.parse(r)?", "parse"), /function/);
  assert.match(scope("  let x = Fare.Economy", "Economy"), /enummember/);
  // Keywords cannot drift apart from the lexer.
  const lexer = readFileSync(join(here, "../../lexer.ts"), "utf8");
  for (const [, word] of lexer.match(/KEYWORDS = new Set\(\[([\s\S]*?)\]\)/)[1].matchAll(/"(\w+)"/g)) {
    assert.match(scope(` ${word} `, word), /keyword|storage|constant\.language|variable\.language/, word);
  }
  for (const file of readdirSync(join(here, "../../examples")).filter((f) => f.endsWith(".vg"))) {
    for (const line of readFileSync(join(here, "../../examples", file), "utf8").split("\n")) {
      for (const t of grammar.tokenizeLine(line, textmate.INITIAL).tokens) assert.ok(!t.scopes.some((s) => s.startsWith("invalid")), line);
    }
  }
});
