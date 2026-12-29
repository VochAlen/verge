import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { look } from "../cli-changed.js";
import { compare, describe, remember } from "../data/changed.js";
import { createMcp } from "../bridge/mcp.js";

const orders = (n: number, extra: (i: number) => object = () => ({}), drop: string[] = []) => ({ page: 1, orders: Array.from({ length: n }, (_, i) => {
  const o: Record<string, unknown> = { id: i, price: 10 + i / 2, status: ["open", "paid", "sent"][i % 3], email: `a${i}@x.me`, date: "2026-12-29", note: i % 2 ? "x y" : null, ...extra(i) };
  for (const d of drop) delete o[d];
  return o;
}) });
const diff = (a: unknown, b: unknown, lang: "en" | "me" = "en") => describe(compare(remember(a), remember(b)), lang).map((l) => l.replace(/ {2,}/g, "  "));

test("says what changed, and first what can break a program", () => {
  assert.deepEqual(diff(orders(60), orders(60, (i) => ({ price: i % 4 ? i : String(i), ...(i % 3 ? {} : { discount: 5 }), status: ["open", "paid", "refunded"][i % 3], email: i % 5 ? "a@x.me" : "" }))), [
    "! orders[].price  was number, now also text, in 25% of the records", "! orders[].email  was always filled, now empty, in 20% of the records",
    "  orders[].status  new value: \"refunded\"", "  orders[].discount  new field, in 33% of the records"]);
  assert.deepEqual(diff(orders(60), orders(60, (i) => ({ total: i }), ["price"]), "me"), ["! orders[].price  nema ga više, možda je sada orders[].total", "  orders[].total  novo polje"]);
  assert.deepEqual(diff(orders(60), orders(60, () => ({ date: "29.12.2026" }))), ["! orders[].date  was a date, now other text"]);
  assert.deepEqual(diff(orders(60), { page: 1, orders: [] }), ["  orders  the list is empty now"]);
  assert.deepEqual(diff(orders(60), { page: 1 }), ["! orders  gone"]);
  assert.deepEqual(diff(orders(60), orders(60, () => ({ note: null }))), ["  orders[].note  was empty 50%, now 100%"]);
  assert.deepEqual(diff({ temp: 1, wind: { speed: 2 } }, { temp: "1", wind: 5 }), ["! temp  was number, now text", "! wind  was object, now number"]);
  assert.deepEqual(diff([{ a: 1 }, { a: 2 }], { data: [{ a: 1 }] }), ["! the answer  was list, now object"]);
});
test("other values, other numbers of records and chance are not a change", () => {
  assert.deepEqual(diff(orders(60), orders(3)), []);
  assert.deepEqual(diff(orders(3), orders(500)), []);
  assert.deepEqual(diff({ base: "EUR", rates: { "2026-12-28": 1, "2026-12-27": 2 } }, { base: "EUR", rates: { "2026-12-29": 1, "2026-12-30": 2 } }), []);
  const money = (names: string[]) => ({ rates: Object.fromEntries(names.map((n) => [n, 1.5])) });
  const names = Array.from({ length: 30 }, (_, i) => `A${String.fromCharCode(65 + i % 26)}${i > 25 ? "B" : "A"}`);
  assert.deepEqual(diff(money(names), money(names.slice(5))), []);
  // The same source, asked again and again: rare fields and gaps move about.
  let seed = 7; const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const draw = (n: number) => Array.from({ length: n }, () => ({ id: Math.floor(random() * 1e6), gate: random() < 0.6 ? null : `G${Math.floor(random() * 9)}`, status: ["on time", "late", "landed"][Math.floor(random() * 3)], delay: random() < 0.5 ? 0 : random() * 90, ...(random() < 0.1 ? { remark: "z" } : {}), city: `City ${Math.floor(random() * 400)}` }));
  let loud = 0, breaking = 0;
  for (let k = 0; k < 400; k++) { const c = compare(remember(draw(20 + (k % 100))), remember(draw(20 + (k * 7) % 100))); loud += Number(c.length > 0); breaking += Number(c.some((x) => x.breaking)); }
  assert.ok(breaking <= 2 && loud <= 40, `${breaking} breaking and ${loud} loud of 400`);
});
test("no values of people are kept", () => {
  const people = Array.from({ length: 60 }, (_, i) => ({ name: `Ana ${i}`, city: i % 2 ? "Tivat" : "Bar", mail: i % 2 ? "a@x.me" : "b@x.me", boss: i === 0 ? "Marko" : "Petar" }));
  const kept = JSON.stringify(remember(people));
  assert.ok(kept.includes("Tivat")); // a short list that repeats
  assert.doesNotMatch(kept, /Ana|@|Marko/);
});
test("remembers once, keeps telling until accepted, and works through MCP", async () => {
  let body: unknown = orders(30);
  const server = createServer((req, res) => res.end(req.headers.authorization === "Bearer s3cret" ? JSON.stringify(body) : (res.statusCode = 401, "{}")));
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`, folder = mkdtempSync(join(tmpdir(), "verge-")), file = join(folder, "a", "api.json");
  const api = { name: "orders", url: `${base}/orders`, base, offers: [], key: { value: "s3cret", as: "bearer" as const } };
  try {
    assert.deepEqual((({ first, changes }) => [first, changes])(await look(api, { file })), [true, []]);
    assert.doesNotMatch(readFileSync(file, "utf8"), /s3cret|127\.0/);
    body = orders(30, () => ({ price: "1" }));
    for (let i = 0; i < 2; i++) assert.equal((await look(api, { file })).changes.length, 1);
    await look(api, { file, accept: true });
    assert.equal((await look(api, { file })).changes.length, 0);
    await assert.rejects(look({ ...api, key: undefined }, { file }), /key is missing/);
    writeFileSync(file, "{}");
    await assert.rejects(look(api, { file }), /was not written by/);
    const mcp = createMcp(() => [api], "1", folder);
    const ask = async () => ((await mcp({ id: 1, method: "tools/call", params: { name: "what_changed", arguments: { api: "Orders" } } })) as any).result.content[0].text as string;
    assert.match(await ask(), /Remembered/); assert.match(await ask(), /No change since/);
    body = orders(30); assert.match(await ask(), /! orders\[\]\.price {2}was text, now number/);
  } finally { server.close(); }
});
