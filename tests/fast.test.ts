import { test } from "node:test";
import assert from "node:assert/strict";
import { compileVerge } from "../driver.js";
import { IRInterpreter } from "../ir/ir-interpreter.js";

/** Repeatable random numbers. */
function random(seed: number) {
  const next = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed >> 8; };
  return { to: (n: number) => next() % n, pick: <T>(list: readonly T[]): T => list[next() % list.length] };
}

/** The generated checkers must agree with the general code, which the interpreter always uses. */
test("generated checkers accept and return exactly what the general code does", async () => {
  const r = random(42);
  const NAMES = ["a", "b", "toString", "constructor", "type", "valueOf", "new"];
  const type = (depth: number): string => {
    const simple = ["string", "int", "float", "bool", "null", "Raw", "Id", "Big", "S", "U", "any"];
    if (depth === 0 || r.to(3) === 0) return r.pick(simple);
    const inner = () => type(depth - 1);
    switch (r.to(6)) {
      case 0: return `Array<${inner()}>`;
      case 1: return `NonEmpty<${inner()}>`;
      case 2: return `{ ${r.pick(NAMES)}: ${inner()}, z: ${inner()} }`;
      case 3: return `Map<string, ${inner()}>`;
      case 4: return `Result<${inner()}, string>`;
      default: { const t = inner(); return /^(Option|null|any|Raw)/.test(t) ? t : `Option<${t}>`; }
    }
  };
  class Box { a = 1; get b() { return "x"; } }
  const leaves = [1, 0, -2, 1.5, NaN, Infinity, "", "x", "abc", true, false, null, undefined, [], {}, new Map([["k", 1]]), new Box(), Object.create({ a: 1, b: "x" }), new Date(0)];
  const value = (depth: number): unknown => {
    if (depth === 0 || r.to(3) === 0) return r.pick(leaves);
    switch (r.to(6)) {
      case 0: return Array.from({ length: r.to(3) }, () => value(depth - 1));
      case 1: return { _tag: r.pick(["One", "Two", "Nope"]), n: value(0), s: value(0) };
      case 2: return { ok: r.to(2) === 0, value: value(depth - 1), error: "e" };
      case 3: return Object.assign(Object.create(null) as object, { a: value(depth - 1), k: value(0) });
      default: return Object.fromEntries([...NAMES.filter(() => r.to(2) === 0), "z"].map((n) => [n, value(depth - 1)]));
    }
  };
  /** Values that fit, so that the test also covers the way through. */
  const fitting = (t: string): unknown => {
    const inside = /^\w+<(.*)>$/.exec(t)?.[1] ?? "";
    if (t.startsWith("Array")) return [fitting(inside), fitting(inside)];
    if (t.startsWith("NonEmpty")) return [fitting(inside)];
    if (t.startsWith("Option")) return r.to(3) === 0 ? r.pick([null, undefined]) : fitting(inside);
    if (t.startsWith("Map")) return { k: fitting(inside.replace(/^string, /, "")) };
    if (t.startsWith("Result")) return { ok: true, value: fitting(inside.replace(/, string$/, "")) };
    const fields: Record<string, unknown> = { string: "s", int: 3, float: 1.5, bool: true, null: null, Id: "id", Big: 11, S: { n: 4, kids: [{ n: 5, kids: [] }] }, U: { _tag: "Two", n: 1, s: "q" } };
    if (t in fields) return fields[t];
    if (!t.startsWith("{")) return "anything";
    let depth = 0, split = 0; // "{ name: T, z: T }"
    for (let i = 0; i < t.length; i++) {
      if ("<{".includes(t[i])) depth++;
      if (">}".includes(t[i])) depth--;
      if (depth === 1 && t.startsWith(", z: ", i)) split = i;
    }
    const [name] = /\w+/.exec(t)!;
    return { [name]: fitting(t.slice(t.indexOf(":") + 2, split)), z: fitting(t.slice(split + 5, -2)) };
  };

  let accepted = 0, refused = 0;
  for (let i = 0; i < 250; i++) {
    const [a, b, c] = [type(3), type(2), type(1)];
    const source = `tag Id = string tag Big = int schema type S { n: int where self > 3, kids: Array<S> }
      type U = | One | Two(n: int, s: string)
      schema type P { a: ${a}, toString: ${b}, ${r.pick(["b", "constructor", "type"])}: ${c} }`;
    const { js, ir, diagnostics } = compileVerge(source);
    assert.ok(js && ir, source + JSON.stringify(diagnostics));
    const fast = (await import(`data:text/javascript,${encodeURIComponent(js)}`)) as Record<string, { check(v: unknown): unknown }>;
    const general = new IRInterpreter(ir).get("P");
    const last = /(\w+): [^:]*$/.exec(source.slice(source.lastIndexOf("toString:") + 9 + b.length))?.[1] ?? "b";
    for (let k = 0; k < 40; k++) {
      const input = k < 20 ? { a: fitting(a), toString: fitting(b), [last]: fitting(c) } : { a: value(3), toString: value(2), [last]: value(1) };
      if (k > 10 && k < 20) (input as Record<string, unknown>)[r.pick(["a", "toString", last])] = value(2);
      const [x, y] = [fast.P.check(input), general.check(input)] as { ok: boolean }[];
      assert.deepEqual(x, y, source);
      if (x.ok) accepted++; else refused++;
    }
  }
  assert.ok(accepted > 2000 && refused > 2000, `accepted ${accepted}, refused ${refused}`);
});

test("class instances, inherited names and __proto__", async () => {
  const { js } = compileVerge("schema type P { a: int } schema type Q { __proto__: Option<int>, b: int }");
  const { P, Q } = await import(`data:text/javascript,${encodeURIComponent(js!)}`);
  class Row { get a() { return 1; } }
  assert.deepEqual(P.check(new Row()), { ok: true, value: { a: 1 } });
  const { C } = await import(`data:text/javascript,${encodeURIComponent(compileVerge("schema type C { constructor: any, toString: Option<string> }").js!)}`);
  assert.deepEqual(C.check({}), { ok: true, value: { constructor: undefined, toString: null } });
  assert.equal(P.check([1]).ok, false);
  assert.equal(Q.check({ b: 1 }).ok, true);
});

test("rules written into the checker give the same answers as the rules as functions", async () => {
  const rules: [string, string[]][] = [
    ["string", ['self.length >= 2 && self.length <= 3', 'self == "$self" || self == "a\\"b"', '!self.includes("a") && !(self.startsWith("x") || self.endsWith("z"))', 'self > "b"', 'self.trim().length > 1', 'self != "" && self.length < 4']],
    ["int", ["self >= -2 && self < 5", "self == 3 || self % 2 == 0", "-1 < self", "!(self > 1)", "self * 2 > 3"]],
    ["float", ["self > 0.5", "self <= 1"]],
    ["T", ['self.value.length == 1 && self.value != "a"']],
  ];
  const values = ["", "a", "b", "ab", "abc", "abcd", "$self", 'a"b', "xz", " a ", -3, -2, 0, 0.5, 1, 1.5, 2, 3, 5, null];
  for (const [type, list] of rules) for (const rule of list) {
    const { js, ir } = compileVerge(`tag T = string schema type P { a: ${type} where ${rule} }`);
    const { P } = await import(`data:text/javascript,${encodeURIComponent(js!)}`);
    const general = new IRInterpreter(ir!).get("P");
    for (const a of values) assert.deepEqual(P.check({ a }), general.check({ a }), `${rule} with ${JSON.stringify(a)}`);
  }
});
