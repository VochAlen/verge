import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import ts from "typescript";
import { compileVerge, compileVergeWithIRDump } from "../driver.js";
import { IRInterpreter } from "../ir/ir-interpreter.js";

const here = dirname(fileURLToPath(import.meta.url));
const cli = resolve(here, "../cli.js");
const example = resolve(here, "../../examples/booking.vg");

type Mods = Record<string, string>;
const compile = (src: string, mods: Mods = {}) =>
  compileVerge(src, { resolveModule: (s) => (s in mods ? { source: mods[s], path: s } : null) });

/** The `.d.ts` of every program in `runs`; TypeScript checks them all at the end. */
const declarations: string[] = [];

/** Compiles a program and runs it both as generated JS and through the IR interpreter. */
function runs(name: string, src: string, check: (m: any) => void, mods: Mods = {}) {
  test(name, async () => {
    const r = compile(src, mods);
    assert.ok(r.ok, r.diagnostics.map((d) => `${d.code} ${d.message}`).join("\n"));
    declarations.push(r.dts!);
    check(await import(`data:text/javascript,${encodeURIComponent(r.js!)}`));
    const interp = new IRInterpreter(r.ir!);
    check(new Proxy({}, { get: (_, key) => interp.get(String(key)) }));
  });
}

/** Expects exactly the given error codes. */
function fails(name: string, src: string, codes: string[], mods: Mods = {}) {
  test(name, () => {
    const r = compile(src, mods);
    assert.equal(r.ok, false);
    assert.deepEqual(r.diagnostics.filter((d) => d.severity === "error").map((d) => d.code), codes, JSON.stringify(r.diagnostics, null, 1));
  });
}

const eq: (actual: unknown, expected: unknown, message?: string) => void = assert.deepEqual;
const SHAPE = "type S = | Circle(r: float) | Rect(w: float, h: float) | Empty ";

// --- Basics -----------------------------------------------------------------
runs("arithmetic and precedence", "fn f() -> int { 2 + 3 * 4 }", (m) => eq(m.f(), 14));
runs("int and float mix", "fn f(a: int) -> float { a + 0.5 }", (m) => eq(m.f(1), 1.5));
runs("int division gives int", "fn f(a: int, b: int) -> int { a / b }", (m) => { eq(m.f(7, 2), 3); eq(m.f(-7, 2), -3); assert.throws(() => m.f(1, 0), /Division by zero/); });
runs("remainder", "fn f(a: int, b: int) -> int { a % b }", (m) => { eq(m.f(7, 4), 3); assert.throws(() => m.f(1, 0), /Division by zero/); });
runs("escape sequences", String.raw`fn f() -> string { "a\n\"\x41\u0107\\" }`, (m) => eq(m.f(), 'a\n"A\u0107\\'));
runs("text search in strings", 'fn f(s: string) -> bool { s.includes("@") && s.startsWith("a") && s.endsWith(".me") }', (m) => { eq(m.f("a@b.me"), true); eq(m.f("ab.me"), false); });
runs("recursion", "fn f(n: int) -> int { if n < 2 { return 1 } return n * f(n - 1) }", (m) => eq(m.f(5), 120));
runs("pipe", "fn d(x: int, by: int) -> int { x * by } fn f(a: int) -> int { a |> d(2) |> d(5) }", (m) => eq(m.f(3), 30));
runs("void function", "fn f() -> void { let x = 1 } fn g() -> void { return } fn h() -> void {}", (m) => { eq(m.f(), undefined); eq(m.g(), undefined); eq(m.h(), undefined); });
runs("JS reserved word as a name", "fn delete(a: int) -> int { a } fn Map2() -> int { delete(3) }", (m) => { eq(m.delete(2), 2); eq(m.Map2(), 3); });
runs("name used by the runtime", "fn Object(a: int) -> int { a } schema type P { a: int }", (m) => { eq(m.Object(2), 2); eq(m.P.check({ a: 1 }).ok, true); });
runs("parenthesis on a new line starts a statement", "fn f(a: int) -> int { let b = a\n (b + 1) }", (m) => eq(m.f(1), 2));
runs("minus after an if block starts a statement", "fn f(a: int) -> int { if a > 0 { return a }\n -a }", (m) => { eq(m.f(-4), 4); eq(m.f(4), 4); });

// --- Regressions from version 1.0.1 -----------------------------------------
runs("&& and ||", "fn a(x: bool, y: bool) -> bool { x && y } fn o(x: bool, y: bool) -> bool { x || y }", (m) => {
  for (const x of [true, false]) for (const y of [true, false]) { eq(m.a(x, y), x && y); eq(m.o(x, y), x || y); }
});
runs("&& and || skip the right side when possible", "fn boom() -> bool { 1 / 0 == 1 } fn a() -> bool { false && boom() } fn o() -> bool { true || boom() }", (m) => { eq(m.a(), false); eq(m.o(), true); });
runs("if expression", "fn f(a: bool) -> int { let x = if a { 1 } else { 2 } x * 10 }", (m) => { eq(m.f(true), 10); eq(m.f(false), 20); });
runs("else if", "fn f(n: int) -> string { if n < 1 { \"a\" } else if n < 2 { \"b\" } else { \"c\" } }", (m) => eq([0, 1, 5].map(m.f), ["a", "b", "c"]));
runs("return in both branches", "fn f(a: bool) -> int { if a { return 1 } else { return 2 } }", (m) => { eq(m.f(true), 1); eq(m.f(false), 2); });
runs("return in one branch of an if expression", "fn f(a: bool) -> int { let x = if a { return 1 } else { 5 } x + 1 }", (m) => { eq(m.f(true), 1); eq(m.f(false), 6); });
runs("value in an if statement does not return", "fn g() -> int { 7 } fn f(c: bool) -> int { if c { g() } return 1 }", (m) => eq(m.f(true), 1));
runs("lambda", "fn f(a: Array<int>, k: int) -> Array<int> { a.filter(x => x > 1).map(x => x * k) }", (m) => eq(m.f([1, 2, 3], 10), [20, 30]));
runs("branching and nested lambdas", "fn f(a: Array<Array<int>>) -> Array<Array<int>> { a.map(r => r.map(x => if x > 1 && x < 4 { x } else { 0 })) }", (m) => eq(m.f([[1, 2], [3, 4]]), [[0, 2], [3, 0]]));
runs("lambda changes an outer variable", "fn f(a: Array<int>) -> int { let mut s = 0 a.forEach(x => if true { s = s + x } else { s = 0 }) s }", (m) => eq(m.f([1, 2, 3]), 6));
runs("typed lambda and function as a result", "fn f(n: int) -> (int) -> int { (x: int) -> int => x + n }", (m) => eq(m.f(2)(3), 5));
runs("function as a value", "fn d(x: int) -> int { x * 2 } fn f(a: Array<int>) -> Array<int> { a.map(d) }", (m) => eq(m.f([1, 2]), [2, 4]));
runs("let mut leaves the source alone", "fn f(a: int) -> int { let mut x = a x = x + 1 let y = x x = 100 a * 100 + y }", (m) => eq(m.f(1), 102));
runs("inner let leaves the outer one alone", "fn f() -> int { let x = 1 if true { let x = 2 } x }", (m) => eq(m.f(), 1));
runs("assignment in a branch", "fn f(c: bool) -> int { let mut x = 1 if c { x = 2 } x }", (m) => { eq(m.f(true), 2); eq(m.f(false), 1); });
runs("read before a change in the same expression", "fn f() -> int { let mut x = 1 x + (if true { x = 10 x } else { 0 }) }", (m) => eq(m.f(), 11));

// --- match and unions -------------------------------------------------------
runs("match on int, string and bool", 'fn i(a: int) -> string { match a { 1 => "one", -1 => "neg", _ => "x" } } fn s(a: string) -> int { match a { "a" => 1, * => 0 } } fn b(a: bool) -> int { match a { true => 1, false => 0 } }', (m) => {
  eq([1, -1, 9].map(m.i), ["one", "neg", "x"]); eq(["a", "z"].map(m.s), [1, 0]); eq([true, false].map(m.b), [1, 0]);
});
runs("union: constructor, empty variant and match", SHAPE + "fn area(s: S) -> float { match s { Circle(r) => r * r, Rect(q) => q.w * q.h, Empty => 0.0 } } fn all() -> Array<float> { [S.Circle(2.0), S.Rect(2.0, 3.0), S.Empty].map(area) }", (m) => {
  eq(m.all(), [4, 6, 0]);
  eq(m.S.Circle(2), { _tag: "Circle", r: 2 });
  eq(m.area(m.S.Rect(2, 3)), 6);
  assert.throws(() => m.area({ _tag: "Nema" }));
});
runs("match as a value", "fn f(a: int) -> int { let x = match a { 1 => 10, _ => 20 } x + 1 }", (m) => { eq(m.f(1), 11); eq(m.f(2), 21); });
runs("recursive union", "type T = | Leaf(v: int) | Node(l: T, r: T) fn sum(t: T) -> int { match t { Leaf(v) => v, Node(n) => sum(n.l) + sum(n.r) } } fn f() -> int { sum(T.Node(T.Leaf(1), T.Node(T.Leaf(2), T.Leaf(3)))) }", (m) => eq(m.f(), 6));

// --- Result and Option ------------------------------------------------------
runs("Result and ?", 'fn g(a: int) -> int ! string { if a < 0 { return Err("neg") } a } fn f(a: int) -> int ! string { let x = g(a)? x + 1 }', (m) => { eq(m.f(1), { ok: true, value: 2 }); eq(m.f(-1), { ok: false, error: "neg" }); });
runs("? inside expressions and chains", 'fn g(s: string) -> string ! string { if s == "" { Err("prazno") } else { s } } fn f(a: string, b: string) -> int ! string { g(a)?.length + (b |> g?).length } fn p(a: string) -> string ! string { a |> g()? |> g() }', (m) => { eq(m.f("ab", "c"), { ok: true, value: 3 }); eq(m.f("ab", "").error, "prazno"); eq(m.p("x").value, "x"); });
runs("Result<Result> survives wrapping", "fn f() -> Result<int, string> ! bool { let r: Result<int, string> = Ok(1) r }", (m) => eq(m.f(), { ok: true, value: { ok: true, value: 1 } }));
runs("void ! string", 'fn f(a: bool) -> void ! string { if a { return Err("x") } }', (m) => { eq(m.f(true).error, "x"); eq(m.f(false).ok, true); });
runs("Result methods", 'fn g(a: bool) -> int ! string { if a { 1 } else { Err("ups") } } fn f(a: bool) -> int { g(a).map(x => x + 1).unwrapOr(0) } fn h() -> int { g(false).mapErr(e => e.length).error } fn v() -> int { g(false).value }', (m) => { eq(m.f(true), 2); eq(m.f(false), 0); eq(m.h(), 3); assert.throws(() => m.v(), /Err/); });
runs("Option", "fn f(a: Array<int>) -> int { a.at(0).map(x => x * 2).unwrapOr(-1) } fn n() -> Option<int> { null } fn s(o: Option<int>) -> bool { o.isSome && !o.isNone && o == 3 }", (m) => { eq(m.f([4]), 8); eq(m.f([]), -1); eq(m.n(), null); eq(m.s(3), true); eq(m.s(null), false); });
runs("index out of range throws", "fn f(a: Array<int>) -> int { a[1] }", (m) => { eq(m.f([1, 2]), 2); assert.throws(() => m.f([1]), RangeError); });
runs("Map", 'fn f() -> int { let m: Map<string, int> = Map() m.set("a", 1) m.set("b", 2) m.keys().length * 10 + m.get("b").unwrapOr(0) + m.get("z").unwrapOr(100) + m.size }', (m) => eq(m.f(), 124));
runs("typed empty array and push", "fn f() -> Array<int> { let a: Array<int> = [] a.push(1) a } fn g() -> Array<int> { [] }", (m) => { eq(m.f(), [1]); eq(m.g(), []); });
runs("comparison by value", "fn f() -> bool { { a: [1, 2] } == { a: [1, 2] } } fn g() -> bool { [1] != [2] }", (m) => { eq(m.f(), true); eq(m.g(), true); });

// --- Schemas and tags -------------------------------------------------------
runs("where", "schema type P { age: int where self >= 18, tags: Array<string> where self.map(t => t.length).length < 3 }", (m) => {
  eq(m.P.check({ age: 18, tags: [] }), { ok: true, value: { age: 18, tags: [] } });
  assert.match(m.P.check({ age: 3, tags: [] }).error, /'age'.*where/);
  eq(m.P.check({ age: 20, tags: ["a", "b", "c"] }).ok, false);
});
runs("parse from Verge code", "schema type P { age: int } fn f(r: Raw) -> int ! string { P.parse(r)?.age }", (m) => { eq(m.f({ age: 3 }).value, 3); eq(m.f({ age: "3" }).ok, false); eq(m.f(null).ok, false); });
runs("nested fields, Option and error paths", "schema type P { o: { a: Option<int>, b: int }, xs: Array<{ n: int }> }", (m) => {
  eq(m.P.check({ o: { b: 1 }, xs: [{ n: 1 }] }).value, { o: { a: null, b: 1 }, xs: [{ n: 1 }] });
  assert.match(m.P.check({ o: { a: null, b: "x" }, xs: [] }).error, /'o\.b'/);
  assert.match(m.P.check({ o: { b: 1 }, xs: [{ n: 1 }, { n: 1.5 }] }).error, /'xs\[1\]\.n'/);
});
runs("schema drops unknown and inherited fields", "schema type P { a: int } schema type Q { toString: Option<string> }", (m) => { eq(m.P.check({ a: 1, b: 2 }).value, { a: 1 }); eq(m.Q.check({}).value.toString, null); });
runs("keywords as field names", "schema type P { type: string, from: string } fn f(r: Raw) -> string ! string { let p = P.parse(r)? p.type + p.from }", (m) => eq(m.f({ type: "a", from: "b" }).value, "ab"));
runs("tag from JSON and tag comparison", 'tag Id = string schema type P { id: Id } fn same() -> bool { Id("a") == Id("a") } fn f(p: Id) -> string { p.value }', (m) => {
  eq(m.P.check({ id: "x" }).value, { id: "x" }); eq(m.P.check({ id: 1 }).ok, false); eq(m.same(), true); eq(m.f("q"), "q"); assert.throws(() => m.Id(5), /Invalid Id: expected string/);
});
runs("union, Map and recursion in a schema", SHAPE + "schema type P { s: S, m: Map<string, int>, kids: Array<P> }", (m) => {
  const p = m.P.check({ s: { _tag: "Circle", r: 1 }, m: { a: 1 }, kids: [{ s: { _tag: "Empty" }, m: {}, kids: [] }] });
  eq(p.ok, true, p.error); eq(p.value.m.get("a"), 1);
  eq(m.P.check({ s: { _tag: "Circle", r: "x" }, m: {}, kids: [] }).ok, false);
});

// --- Modules ----------------------------------------------------------------
const MODS = { a: "tag Id = string fn pub() -> int { priv() } fn priv() -> int { 2 }", b: "fn priv() -> int { 3 }" };
runs("private functions with one name in two modules", 'import { pub, Id } from "a" import { priv } from "b" fn f() -> int { pub() * 10 + priv() } fn g() -> Id { Id("x") }', (m) => { eq(m.f(), 23); eq(m.g(), "x"); }, MODS);
fails("a name that is not imported is not visible", 'import { pub } from "a" fn f() -> int { priv() }', ["E401"], MODS);
fails("missing export", 'import { nema } from "a"', ["E504"], MODS);
fails("missing module", 'import { x } from "q"', ["E502"], MODS);
fails("circular import", 'import { x } from "c" fn y() -> int { 1 }', ["E501"], { c: 'import { x } from "c" fn x() -> int { 1 }' });

// --- export ... from --------------------------------------------------------
const MONEY = { money: "schema type Money { amount: float where self >= 0 } tag Cur = string fn twice(m: Money) -> float { m.amount * 2 } fn hidden() -> int { 1 }", mid: 'export { Money, twice } from "money"' };
runs("export from passes on a schema, function and tag", 'export { Money, twice, Cur } from "money" fn own() -> int { 1 }', (m) => {
  const r = m.Money.check({ amount: 2 });
  eq(m.twice(r.value), 4); eq(m.Cur("EUR"), "EUR"); eq(m.own(), 1);
}, MONEY);
runs("export through two modules and import of the same name", 'export { twice } from "mid" import { Money } from "mid" fn f(r: Raw) -> float ! string { Money.parse(r)?.amount }', (m) => { eq(m.f({ amount: 3 }).value, 3); eq(m.twice({ amount: 3 }), 6); }, MONEY);
runs("export with the name of a private function elsewhere", 'export { priv } from "b" import { pub } from "a" fn f() -> int { pub() }', (m) => { eq(m.priv(), 3); eq(m.f(), 2); }, MODS);
fails("export from does not bring the name into the module", 'export { Money } from "money" fn f(m: Money) -> int { 1 }', ["E201"], MONEY);
fails("duplicate export", 'export { twice } from "money" fn twice() -> int { 1 }', ["E409"], MONEY);
fails("export of a missing name", 'export { nema } from "money"', ["E504"], MONEY);
fails("an imported name is not exported by itself", 'import { M } from "x"', ["E504"], { ...MONEY, x: 'import { Money } from "money" fn a() -> int { 1 }' });
fails("circular export", 'export { a } from "x"', ["E501", "E504"], { x: 'export { a } from "x"' });

// --- Standard Schema and JSON Schema ----------------------------------------
const ORDER = 'tag Id = string schema type Item { sku: Id, qty: int where self >= 1 && self <= 9 && self % 2 == 1 } type Pay = | Cash | Card(last4: string) schema type Order { items: NonEmpty<Item>, note: Option<string>, pay: Pay, code: string where self.length == 3, by: Map<string, int> } ';
runs("all problems at once, with paths", ORDER, (m) => {
  const good = { items: [{ sku: "a", qty: 1 }], pay: { _tag: "Cash" }, code: "abc", by: { x: 1 } };
  const std = m.Order["~standard"];
  eq([std.version, std.vendor], [1, "verge"]);
  eq(std.validate(good).issues, undefined);
  eq(std.validate(good).value.note, null);
  const bad = { ...good, items: [{ sku: 1, qty: 1 }, { sku: "b", qty: 12 }], pay: { _tag: "Card" }, code: "x", by: { x: "1" } };
  eq(std.validate(bad).issues.map((i: any) => i.path.join("/")), ["items/0/sku", "items/1/qty", "pay/last4", "code", "by/x"]);
  assert.match(m.Order.check(bad).error, /^Order: Field 'items\[0\]\.sku': expected string; Field 'items\[1\]\.qty': /);
  eq(std.validate(null).issues[0].path, []);
  eq(m.Pay["~standard"].validate({ _tag: "Card", last4: "1" }).value, { _tag: "Card", last4: "1" });
  eq(m.Id["~standard"].validate(1).issues.length, 1);
  assert.ok(std.validate({ ...good, items: Array(5000).fill({}) }).issues.length <= 100);
});
runs("schema has no parse in JS, so Zod tools cannot skip validation", "schema type P { a: int }", (m) => eq(m.P.parse, undefined));
runs("P.parse as a function", "schema type P { a: int } fn f(xs: Array<Raw>) -> Array<bool> { xs.map(P.parse).map(r => r.ok) }", (m) => eq(m.f([{ a: 1 }, {}]), [true, false]));
runs("JSON Schema", ORDER + "schema type T { kids: Array<T> }", (m) => {
  const s = m.Order["~standard"].jsonSchema.input({ target: "draft-2020-12" });
  eq(s.required, ["items", "pay", "code", "by"]);
  eq(s.properties.items, { type: "array", items: { $ref: "#/$defs/Item" }, minItems: 1 });
  eq(s.$defs.Item.properties.qty, { type: "integer", minimum: 1, maximum: 9 });
  eq(s.properties.code, { type: "string", minLength: 3, maxLength: 3 });
  const out = m.T["~standard"].jsonSchema.output({ target: "draft-07" });
  eq(out.definitions.T, { type: "object", properties: { kids: { type: "array", items: { $ref: "#/definitions/T" } } }, required: ["kids"], additionalProperties: false });
  assert.throws(() => m.Order["~standard"].jsonSchema.output({ target: "draft-2020-12" }), /Map/);
  assert.throws(() => m.Order["~standard"].jsonSchema.input({ target: "toString" }), /Unsupported/);
});

runs("JSON Schema limits on tags", "tag Id = string tag N = int schema type P { id: Id where self.value.length <= 4, n: N where self.value >= 2 }", (m) => {
  const { properties } = m.P["~standard"].jsonSchema.output({ target: "draft-2020-12" });
  eq(properties.id, { type: "string", maxLength: 4 });
  eq(properties.n, { type: "integer", minimum: 2 });
});
runs("message after where", 'schema type Inner { n: int where self > 0 else "n must be positive" } schema type P { seats: int where self >= 1 && self <= 9 else "Choose 1 to 9 \\"seats\\"", xs: Array<Inner> where self.length < 3 else "At most 2", plain: int where if self > 1 { true } else { false } }', (m) => {
  const messages = (v: unknown) => m.P["~standard"].validate(v).issues?.map((i: any) => [i.path.join("."), i.message]);
  const good = { seats: 2, xs: [{ n: 1 }], plain: 2 };
  eq(messages(good), undefined);
  eq(messages({ ...good, seats: 12 }), [["seats", 'Choose 1 to 9 "seats"']]);
  eq(messages({ ...good, seats: null }), [["seats", 'Choose 1 to 9 "seats"']]);
  eq(messages({ ...good, xs: [{ n: 0 }] }), [["xs.0.n", "n must be positive"]]);
  eq(messages({ ...good, xs: [{}, { n: 1 }, { n: 1 }] }), [["xs.0.n", "n must be positive"]]);
  eq(messages({ ...good, xs: [{ n: 1 }, { n: 1 }, { n: 1 }] }), [["xs", "At most 2"]]);
  eq(messages({ ...good, plain: 0 }), [["plain", "does not satisfy its 'where' rule"]]);
  eq(m.P.check({ ...good, seats: 12 }).error, "P: Field 'seats': Choose 1 to 9 \"seats\"");
});
fails("message without a rule", 'schema type P { a: int else "x" }', ["E103"]);
fails("message that is not a string", "schema type P { a: int where self > 0 else 5 }", ["E103"]);

// --- Errors -----------------------------------------------------------------
fails("unterminated string", 'fn f() -> string { "abc }', ["E101", "E106"]);
fails("invalid number", "fn f() -> float { 1.2.3 }", ["E102"]);
fails("missing parenthesis", "fn f( -> int { 1 }", ["E103"]);
fails("unexpected token", "42", ["E104"]);
fails("unclosed block", "fn f() -> int { 1", ["E106"]);
fails("invalid expression", "fn f() -> int { let x = * return 1 }", ["E107"]);
fails("invalid match pattern", "fn f(a: int) -> int { match a { + => 1 } }", ["E108", "E104"]);
fails("unknown type, reported once", "fn f(a: Foo) -> int { 1 }", ["E201"]);
fails("Option<Option<T>>", "fn f(a: Option<Option<int>>) -> int { 1 }", ["E204"]);
fails("circular tag", "tag A = B tag B = A", ["E205", "E205"]);
fails("assignment without mut", "fn f() -> int { let x = 1 x = 2 x }", ["E301"]);
fails("direct access to Raw", "fn f(r: Raw) -> int { r.age }", ["E302"]);
fails("missing field", "schema type P { a: int } fn f(p: P) -> int { p.b }", ["E402"]);
fails("schema as a value", "schema type P { a: int } fn f() -> int { let p = P 1 }", ["E402"]);
fails("method without a call", "fn f(a: Array<int>) -> int { let m = a.map 1 }", ["E402"]);
fails("operations on wrong types", 'fn a() -> string { "a" - "b" } fn b() -> bool { true * true } fn c() -> bool { 1 == "1" }', ["E404", "E404", "E404"]);
fails("wrong argument", 'fn g(a: int) -> int { a } fn f() -> int { g("x") }', ["E404"]);
fails("mixed array", 'fn f() -> Array<int> { [1, "a"] }', ["E404"]);
fails("Array<int> is not Array<float>", "fn g(a: Array<float>) -> void { a.push(0.5) } fn f(a: Array<int>) -> void { g(a) }", ["E404"]);
fails("wrong return type in a branch", 'fn f(c: bool) -> int { if c { return "tekst" } 1 }', ["E405"]);
fails("missing return value", "fn f(c: bool) -> int { if c { return 1 } }", ["E405"]);
fails("an object is not a checked schema", "schema type P { a: int } fn f() -> P { { a: 1 } }", ["E405"]);
fails("match that is not exhaustive", SHAPE + "fn f(s: S) -> int { match s { Circle(r) => 1 } } fn g(a: int) -> int { match a { 1 => 1 } }", ["E406", "E406"]);
fails("? outside a function with an error", 'fn g() -> int ! string { 1 } fn f() -> int { g()? }', ["E407"]);
fails("? inside a lambda", 'fn g(x: int) -> int ! string { x } fn f(a: Array<int>) -> Array<int> ! string { a.map(x => g(x)?) }', ["E407"]);
fails("duplicate names", "fn f() -> int { let x = 1 let x = 2 x } fn f() -> int { 1 }", ["E409", "E408"]);
fails("incompatible error in ?", 'fn g() -> int ! string { 1 } fn f() -> int ! int { g()? }', ["E410"]);
fails("duplicate pattern and unknown variant", SHAPE + "fn f(s: S) -> int { match s { Empty => 1, Empty => 2, Zz => 3, _ => 4 } }", ["E411", "E415"]);
fails("incompatible branches", 'fn f(c: bool) -> int { let x = if c { 1 } else { "a" } 1 }', ["E413"]);
fails("unknown type of an empty array", "fn f() -> int { let a = [] a.length }", ["E414"]);

test("an ignored Result is a warning, not an error", () => {
  const r = compile('fn g() -> int ! string { 1 } fn f() -> int { g() 1 }');
  assert.ok(r.ok);
  eq(r.diagnostics.map((d) => [d.code, d.severity]), [["W001", "warning"]]);
});
test("English and Montenegrin messages in the compiler and the generated code", async () => {
  const bad = 'fn f(a: int) -> int { g(a) }';
  eq(compileVerge(bad).diagnostics[0].message, "Unknown name 'g'");
  eq(compileVerge(bad, { lang: "me" }).diagnostics[0].message, "Nepoznat identifikator 'g'");
  eq(compileVerge("fn f() -> int { 1 + true }", { lang: "me" }).diagnostics[0].message, "Operator '+' zahtijeva dva broja ili dva stringa, dobijeno int i bool");
  const load = async (lang: "en" | "me") => {
    const { js } = compileVerge("schema type P { a: int where self > 0 }", { lang });
    assert.ok(!js!.includes("$T("));
    return import(`data:text/javascript,${encodeURIComponent(js!)}`);
  };
  const [en, me] = [await load("en"), await load("me")];
  eq(en.P.check({ a: "x" }).error, "P: Field 'a': expected int");
  eq(me.P.check({ a: "x" }).error, "P: Polje 'a': očekivano int");
  eq(me.P.check({ a: 0 }).error, "P: Polje 'a': ne zadovoljava uslov 'where'");
});
test("every translation has the same arguments as the original", () => {
  const source = readFileSync(resolve(here, "../../messages.ts"), "utf8");
  const pairs = [...source.matchAll(/^  ("(?:[^"\\]|\\.)*"): ("(?:[^"\\]|\\.)*"),$/gm)];
  assert.ok(pairs.length > 80);
  const slots = (s: string) => [...new Set(s.match(/\{\d\}/g) ?? [])].sort();
  for (const [, en, me] of pairs) eq(slots(me), slots(en), en);
});
test("CLI infers a contract and cleans a table with it", async () => {
  const dir = mkdtempSync(join(tmpdir(), "verge-data-"));
  const csv = "Name;Seats;Price\n Ana ;2;12,50\nIvo;x;3,00\nEva;4;1.250,00 €\nLea;5;1,00\nMia;1;2,00\nLuka;3;2,00\n";
  writeFileSync(join(dir, "in.csv"), csv);
  const run = (...args: string[]) => spawnSync(process.execPath, [cli, ...args], { encoding: "utf8", cwd: dir });
  const inferred = run("infer", "in.csv");
  assert.match(inferred.stdout, /\/\/ Whole number, from 1 to 5\. Does not fit: “x”\.\n  Seats: int/);
  assert.match(inferred.stderr, /Rows that fit: 5\. Rows that do not: 1\./);
  eq(run("infer", "in.csv", "-o", "rules.vg").status, 0);
  const cleaned = run("clean", "in.csv", "rules.vg", "--problems", "bad.csv");
  eq([cleaned.status, cleaned.stdout.trim()], [1, "in-clean.csv"]);
  assert.match(readFileSync(join(dir, "in-clean.csv"), "utf8"), /^\uFEFFName;Seats;Price\r\nAna;2;12,5\r\nEva;4;1250\r\n/);
  assert.match(readFileSync(join(dir, "bad.csv"), "utf8"), /3;Seats;x;Must be a whole number, 0 or more/);
  eq(run("clean", "in.csv", "rules.vg", "-o", "out.json").status, 1);
  eq(JSON.parse(readFileSync(join(dir, "out.json"), "utf8"))[1], { Name: "Eva", Seats: 4, Price: 1250 });
  writeFileSync(join(dir, "broken.vg"), "schema type Row { a: nope }");
  assert.match(run("infer", "in.csv", "--to", "zod").stdout, /Seats: z\.string\(\)\.regex/);
  const piped = spawnSync(process.execPath, [cli, "infer", "-", "--to", "ts"], { encoding: "utf8", input: '[{"a":1},{"a":2}]' });
  assert.match(piped.stdout, /a: number;/);
  for (const args of [["infer", "none.csv"], ["infer", "in.csv", "--to", "yup"], ["check", "in.csv", "--to", "zod"], ["clean", "in.csv", "broken.vg"], ["clean"], ["infer", "in.csv", "x"]]) eq(run(...args).status, 2, args.join(" "));
  const server = createServer((_, res) => res.end('{"list":[{"a":1},{"a":2}]}')).listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  try {
    const child = spawn(process.execPath, [cli, "infer", `http://127.0.0.1:${(server.address() as AddressInfo).port}/list`]);
    let out = "";
    child.stdout.on("data", (d) => { out += d; });
    await new Promise((r) => child.once("close", r));
    assert.match(out, /a: int/);
  } finally { server.close(); }
});
test("CLI picks the language", () => {
  const run = (...args: string[]) => spawnSync(process.execPath, [cli, ...args], { encoding: "utf8" });
  assert.match(run("check", example).stdout, /No errors/);
  assert.match(run("--lang", "me", "check", example).stdout, /Nema grešaka/);
  assert.match(run("--lang", "me").stderr, /Upotreba/);
  eq(run("check", example, "--lang", "de").status, 2);
});
test("IR printout", () => assert.match(compileVergeWithIRDump("fn f(a: bool) -> bool { a && false }").irText, /phi/));

// --- CLI and example --------------------------------------------------------
test("CLI compiles the README example", async () => {
  const out = join(mkdtempSync(join(tmpdir(), "verge-")), "new/folder/booking.mjs");
  execFileSync(process.execPath, [cli, "build", example, "-o", out]);
  const m = await import(pathToFileURL(out).href);
  const booking = { id: "TIV-1", email: "a@b.me", seats: 2, price: { amount: 49.5, currency: "EUR" }, status: { _tag: "Waitlisted", position: 3 } };
  eq(m.summary(booking), { ok: true, value: "TIV-1: waiting list, number 3, total 99" });
  eq(m.summary({ ...booking, seats: 12 }), { ok: false, error: "Booking: Field 'seats': does not satisfy its 'where' rule" });
  eq(m.summary({ ...booking, price: { amount: 1, currency: "EURO" } }), { ok: false, error: "Booking: Field 'price.currency': does not satisfy its 'where' rule" });
  eq(m.doubled([-1, 2]), [4]);
  assert.ok(readFileSync(out, "utf8").includes("export {"));
});
// --- TypeScript declarations ------------------------------------------------
/** Checks TypeScript files in a temporary folder and returns the error messages. */
function typecheck(files: Record<string, string>): string[] {
  const dir = mkdtempSync(join(tmpdir(), "verge-ts-"));
  const paths = Object.entries(files).map(([name, text]) => { const p = join(dir, name); writeFileSync(p, text); return p; });
  const program = ts.createProgram(paths, {
    strict: true, noEmit: true, types: [], target: ts.ScriptTarget.ES2022, lib: ["lib.es2022.d.ts"],
    module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler, isolatedModules: true,
  });
  return ts.getPreEmitDiagnostics(program).map((d) => {
    const line = d.file ? d.file.getLineAndCharacterOfPosition(d.start!).line + 1 : 0;
    return `${d.file?.fileName}:${line} ${ts.flattenDiagnosticMessageText(d.messageText, " ")}`;
  });
}
/** Compiles Verge code and checks TypeScript that uses it. `@ts-expect-error` covers what must be rejected. */
function typed(name: string, src: string, consumer: string, mods: Mods = {}) {
  test(`d.ts: ${name}`, () => {
    const r = compile(src, mods);
    assert.ok(r.ok, JSON.stringify(r.diagnostics));
    eq(typecheck({ "m.d.ts": r.dts!, "use.ts": consumer }), [], r.dts);
  });
}
const EXACT = "type Eq<A, B> = (<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2) ? true : false; const is = <A, B>(_: Eq<A, B>) => {};\n";

typed("schema, Result and Option", "schema type P { id: int, note: Option<string>, tags: NonEmpty<string>, m: Map<string, float> } fn f(r: Raw) -> P ! string { P.parse(r)? }", `${EXACT}
import { P, f } from "./m";
const r = f(JSON.parse("{}"));
if (r.ok) {
  is<typeof r.value, P>(true);
  is<P["note"], string | null>(true);
  is<P["tags"], [string, ...string[]]>(true);
  is<P["m"], Map<string, number>>(true);
  // @ts-expect-error fields are read-only
  r.value.id = 2;
} else is<typeof r.error, string>(true);
// @ts-expect-error there is no value before r.ok is checked
r.value;
`);
typed("tags do not mix", "tag A = string tag B = string tag C = A tag N = Option<string> fn f(a: A) -> A { a } fn n(x: N) -> N { x }", `
import { A, B, C, f, n } from "./m";
const s: string = f(A("x"));
f(C(A("x")));
n(null); n("x");
// @ts-expect-error a plain string is not an A
f("x");
// @ts-expect-error B is not A
f(B("x"));
`);
typed("a union narrows on _tag", SHAPE + "fn f(s: S) -> S { s }", `
import { S, f } from "./m";
function area(s: S): number {
  switch (s._tag) { case "Circle": return s.r; case "Rect": return s.w * s.h; case "Empty": return 0; }
}
area(f(S.Circle(1))); area(S.Empty); f({ _tag: "Rect", w: 1, h: 2 });
// @ts-expect-error h is missing
S.Rect(1);
`);
typed("functions, void, any and reserved names", "schema type number { a: int } type V = | X(default: int, type: string) fn delete(new: int, cb: (int) -> void) -> void { cb(new) } fn g(o: Option<(int) -> bool>, x: any) -> number ! void { number.parse({ a: 1 }).mapErr(e => null) |> h()? } fn h(r: any) -> number ! void { r }", `${EXACT}
import * as m from "./m";
is<ReturnType<typeof m.delete>, void>(true);
m.delete(1, (x) => { x.toFixed(); });
m.g(null, 1); m.g((x) => x > 1, "a");
const v: m.V = m.V.X(1, "a");
const n: m.number = { a: 1 };
`);
test("d.ts: schema, tag and union satisfy @standard-schema/spec", () => {
  const r = compile(ORDER);
  const spec = readFileSync(fileURLToPath(import.meta.resolve("@standard-schema/spec")).replace(/index\.js$/, "index.d.ts"), "utf8");
  eq(typecheck({ "spec.d.ts": spec, "m.d.ts": r.dts!, "use.ts": `${EXACT}
import type { StandardSchemaV1, StandardJSONSchemaV1 } from "./spec";
import { Order, Id, Pay } from "./m";
const all: StandardSchemaV1[] = [Order, Id, Pay];
const json: StandardJSONSchemaV1[] = [Order, Id, Pay];
is<StandardSchemaV1.InferOutput<typeof Order>, Order>(true);
is<StandardSchemaV1.InferInput<typeof Id>, string>(true);
const input: StandardSchemaV1.InferInput<typeof Order> = { items: [{ sku: "a", qty: 1 }], pay: { _tag: "Cash" }, code: "abc", by: { x: 1 } };
// @ts-expect-error qty is a number
const wrong: StandardSchemaV1.InferInput<typeof Order>["items"] = [{ sku: "a", qty: "1" }];
` }), []);
});
typed("types from imported modules", 'import { Q } from "q" schema type P { q: Q } schema type Id { x: int } fn f(p: P) -> P { p }', `
import * as m from "./m";
declare const p: m.P;
const deep: number = p.q.id.y;
// @ts-expect-error the entry module does not export Q
m.Q;
`, { q: "schema type Id { y: int } schema type Q { id: Id } fn hidden() -> int { 1 }" });
typed("field names that are TypeScript keywords", "schema type P { new: int, readonly: int, get: int, constructor: int, type: { delete: string } } fn f(p: P) -> int { p.new }", `
import { P, f } from "./m";
const n: number = f({ new: 1, readonly: 2, get: 3, constructor: 4, type: { delete: "x" } } as P);
`);
typed("recursive types", "type T = | Leaf | Node(kids: Array<T>, by: Map<string, T>) schema type P { next: Option<P>, t: T } tag L = Array<P> fn f(l: L) -> int { l.value.length }", `
import { P, T, L, f } from "./m";
const t: T = T.Node([T.Leaf], new Map());
const p: P = { next: { next: null, t }, t };
f(L([p]));
`);

test("CLI writes a .d.ts next to the JS file", () => {
  const dir = mkdtempSync(join(tmpdir(), "verge-"));
  for (const [js, dts] of [["a.js", "a.d.ts"], ["b.mjs", "b.d.mts"]]) {
    execFileSync(process.execPath, [cli, "build", example, "-o", join(dir, js)]);
    assert.ok(existsSync(join(dir, js)) && existsSync(join(dir, dts)));
  }
  assert.match(readFileSync(join(dir, "a.d.ts"), "utf8"), /declare function summary\(input: unknown\)/);
});
test("CLI watch follows the entry and imported modules", { timeout: 30_000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), "verge-watch-"));
  const put = (name: string, text: string) => writeFileSync(join(dir, name), text);
  const js = () => readFileSync(join(dir, "a.js"), "utf8");
  put("a.vg", "fn f() -> int { 111 }");
  const child = spawn(process.execPath, [cli, "watch", join(dir, "a.vg")]);
  let log = "";
  child.stdout.on("data", (d) => { log += d; });
  child.stderr.on("data", (d) => { log += d; });
  /** Makes a change and waits for the expected text in the output. */
  const step = async (expected: RegExp, change: () => void) => {
    log = "";
    change();
    while (!expected.test(log)) await new Promise((r) => setTimeout(r, 20));
    await new Promise((r) => setTimeout(r, 300)); // let watching of new files begin
  };
  try {
    await step(/Watching/, () => {});
    assert.match(js(), /111/);
    await step(/E404/, () => put("a.vg", 'fn f() -> int { 1 + "x" }'));
    assert.match(js(), /111/, "an error must not remove good output");
    await step(/E502/, () => put("a.vg", 'import { g } from "./b" fn f() -> int { g() }'));
    await step(/OK/, () => put("b.vg", "fn g() -> int { 222 }"));
    assert.match(js(), /222/);
    await step(/OK/, () => { put("b.tmp", "fn g() -> int { 333 }"); renameSync(join(dir, "b.tmp"), join(dir, "b.vg")); });
    assert.match(js(), /333/);
    const before = statSync(join(dir, "a.js")).mtimeMs;
    await step(/OK/, () => put("b.vg", "// comment\nfn g() -> int { 333 }"));
    eq(statSync(join(dir, "a.js")).mtimeMs, before);
    await step(/ENOENT/, () => rmSync(join(dir, "a.vg")));
    await step(/OK/, () => put("a.vg", "fn f() -> int { 444 }"));
    assert.match(js(), /444/);
    assert.match(readFileSync(join(dir, "a.d.ts"), "utf8"), /function f/);
  } finally { child.kill(); }
});
test("CLI exits with 1 for an invalid program", () => {
  const r = spawnSync(process.execPath, [cli, "check", resolve(here, "../../package.json")], { encoding: "utf8" });
  eq(r.status, 1);
  assert.match(r.stderr, /E104/);
});

test("the d.ts of every test program is valid TypeScript", () => {
  assert.ok(declarations.length > 40);
  eq(typecheck(Object.fromEntries(declarations.map((d, i) => [`p${i}.d.ts`, d]))), []);
});
