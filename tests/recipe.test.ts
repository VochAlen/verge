import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { type Server, createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Message, Model } from "../ai.js";
import { type Api, OtherServer, connect } from "../bridge/api.js";
import { compute, find } from "../bridge/compute.js";
import { tell } from "../bridge/notice.js";
import { completeness } from "../bridge/whole.js";
import { createMcp } from "../bridge/mcp.js";
import { type Draft, type Recipe, RecipeError, build, expand, run, save, show } from "../bridge/recipe.js";
import { keysFor, readRecipes, writeRecipe } from "../cli-recipe.js";

type Order = Record<string, unknown>;
const make = (n: number, unpaid: number): Order[] => Array.from({ length: n }, (_, i) => ({ id: i + 1, item: ["oil", "soap", "honey"][i % 3], price: 10 + i, status: i < unpaid ? "unpaid" : "paid", due: `2026-12-${String(i % 28 + 1).padStart(2, "0")}T08:00:00` }));
let server: Server, base = "", body: unknown, asked: { url: string; key?: string }[] = [];
before(async () => { server = createServer((q, r) => { asked.push({ url: q.url!, key: q.headers.authorization }); r.end(JSON.stringify(q.url!.startsWith("/sun") ? { results: { date: "2026-12-29", sunset: "16:21:39" }, status: "OK" } : body)); }); server.listen(0, "127.0.0.1"); await new Promise((r) => server.once("listening", r)); base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`; });
after(() => server.close());
beforeEach(() => { body = { orders: make(40, 13) }; asked = []; });
const api = (name = "orders"): Api => ({ name, url: `${base}/orders`, base, offers: ["GET /orders"], key: { value: "s3cret", as: "bearer" } });
const unpaid: Draft = { label: "neplaćene", api: "orders", path: "/orders", op: "count", where: "status = unpaid" };
const now = new Date("2026-12-29T10:00:00Z"); // a Tuesday
const at = { now, zone: "Europe/Podgorica" };
const code = (e: unknown) => e instanceof RecipeError;

test("it keeps the way, not the number: 13 today, 10 tomorrow, 0 at last", async () => {
  const { recipe, result } = await build([unpaid], [api()], "Koliko narudžbi nije plaćeno?", at);
  assert.equal(result.value, 13);
  const file = JSON.stringify(recipe);
  assert.doesNotMatch(file, /s3cret|"value"|honey/);
  for (const n of [13, 10, 11, 0]) { body = { orders: make(40, n) }; assert.equal((await run(JSON.parse(file) as Recipe)).value, n); }
  body = { orders: [] };
  assert.equal((await run(recipe)).value, 0);
  assert.equal(show(await run(recipe)), "0");
});
test("when the API changes there is a reason, and never a wrong number", async () => {
  const { recipe } = await build([unpaid], [api()], "?", at);
  const change = async (f: (o: Order) => Order) => { body = { orders: make(40, 13).map(f) }; return run(recipe); };
  await assert.rejects(change(({ status, ...o }) => ({ ...o, state: status })), (e: RecipeError) => code(e) && e.changes[0].kind === "gone");
  await assert.rejects(change(({ status, ...o }) => ({ ...o, delivery: { status } })), code); // the same name in another place
  await assert.rejects(change((o) => ({ ...o, status: { code: o.status } })), code);
  body = { data: make(40, 13) }; await assert.rejects(run(recipe), /no orders any more/);
  body = { error: "x" }; await assert.rejects(run(recipe), code);
  const renamed = await change((o) => ({ ...o, status: o.status === "unpaid" ? "open" : "paid" }));
  assert.deepEqual([renamed.value, renamed.warnings.map((w) => w.now)], [0, ['"open"']]);
  assert.deepEqual((await change((o) => ({ ...o, extra: 1, price: String(o.price) }))).warnings, []); // not used here
  body = { orders: make(40, 13) };
  const { recipe: sum } = await build([{ ...unpaid, op: "sum", field: "price", where: null }], [api()], "?", at);
  body = { orders: make(40, 13).map((o) => ({ ...o, price: String(o.price) })) };
  const texts = await run(sum); assert.deepEqual([texts.value, texts.warnings.length], [1180, 1]);
});
test("days move with the day on which it is run", async () => {
  const day = (t: string, d = "2026-12-29T10:00:00Z", zone = "Europe/Podgorica") => expand(t, new Date(d), zone);
  assert.equal(day("{today} {today+3} {today-29}"), "2026-12-29 2027-01-01 2026-11-30");
  assert.equal(day("{week_start} {week_end} {month_start} {month_end} {month_end+1} {year_start} {year_end}"), "2026-12-28 2027-01-03 2026-12-01 2026-12-31 2027-01-01 2026-01-01 2026-12-31");
  assert.equal(day("{week_start} {week_end}", "2027-01-03T10:00:00Z"), "2026-12-28 2027-01-03"); // a Sunday
  assert.equal(day("{month} {month+1} {year} {year-1}"), "2026-12 2027-01 2026 2025");
  assert.equal(day("{today}", "2026-12-29T23:30:00Z"), "2026-12-30"); // already the next day in Tivat
  assert.throws(() => day("{tomorrow}"), /\{tomorrow\} is not known/);
  body = { orders: make(28, 13) };
  await assert.rejects(build([{ ...unpaid, where: "due < 2026-12-20" }], [api()], "Šta kasni?", at), /2026-12-20 would stay the same day forever/);
  await assert.rejects(build([{ ...unpaid, path: "/orders?from=2026-12-22" }], [api()], "Prošla sedmica?", at), /forever/);
  assert.equal((await build([{ ...unpaid, where: "due = 2026-12-20" }], [api()], "Koliko ih je 20. decembra?", at)).result.value, 1);
  const { recipe } = await build([{ ...unpaid, path: "/orders?day={today+1}", where: "due >= {today-9} and due <= {today-2}" }], [api()], "?", at);
  asked = [];
  assert.equal((await run(recipe, { now: new Date("2026-12-24T10:00:00Z") })).value, 8);
  assert.equal(asked[0].url, "/orders?day=2026-12-25");
});
test("values, lists and the largest, shown for people and for programs", async () => {
  const sun = await build([{ label: "zalazak", api: "sun", path: "/sun?date=today", op: "value", field: "sunset" }], [api("sun")], "Kada zalazi sunce?", at);
  assert.equal(show(sun.result), "16:21:39");
  const best = await build([{ ...unpaid, op: "max", field: "price", where: null, show: ["item", "id"] }, unpaid], [api()], "?", at);
  assert.equal(show(best.result), "neplaćene: 49\n  item: oil, id: 40\nneplaćene: 13");
  // The answer to a value may be there, and still be empty.
  body = { orders: make(5, 2) };
  const list = await build([{ ...unpaid, op: "list", show: ["id", "item"] }], [api()], "?", at);
  assert.equal(show(list.result), "2\n  id: 1, item: oil\n  id: 2, item: soap");
  await assert.rejects(build([{ ...unpaid, op: "value", field: "price" }], [api()], "?", at), /fits exactly one record, but 2 fit/);
  for (const [d, reason] of [[{ ...unpaid, path: "https://evil.com/x" }, /must be below/], [{ ...unpaid, where: "nope = 1" }, /no field "nope"/], [{ ...unpaid, op: "delete" }, /op must be/], [{ ...unpaid, where: "a = 1 or b = 2" }, /cannot read/]] as const) await assert.rejects(build([d as Draft], [api(), api("other")], "?", at), reason);
  assert.equal(asked.some((a) => a.url === "/x"), false);
});
test("an empty list counts as 0, and a rare field that nobody has now does too", async () => {
  assert.equal(compute({ orders: [] }, { op: "count" }).result, 0);
  assert.equal(compute({ page: 1, orders: [] }, { op: "count", where: "status = paid" }).result, 0);
  assert.equal(compute([], { op: "sum", field: "price" }).result, 0);
  assert.equal(compute({ hourly: { time: ["a", "b", "c"], t: [1, 2, 3] }, daily: { time: ["2026-12-29", "2026-12-30"], max: [14, 12] } }, { op: "max", field: "daily.max", where: "daily.time = 2026-12-30" }).result, 12);
  assert.equal(compute([{ a: "N/A" }, { a: 7 }], { op: "count", where: "a > 5" }).result, 1);
  body = { orders: make(40, 13).map((o, i) => (i === 3 ? { ...o, late: true } : o)) };
  const { recipe } = await build([{ ...unpaid, where: "late = true" }], [api()], "?", at);
  body = { orders: make(40, 13) };
  assert.equal((await run(recipe)).value, 0);
});
test("save: the AI answers, writes the recipe, and is corrected when the two differ", async () => {
  const k = (o: object) => JSON.stringify(o), rec = (o: object) => k({ parts: [{ field: null, where: null, show: null, ...unpaid, ...o }], cannot: null });
  const model = (...replies: string[]) => { const got: Message[][] = []; const m: Model = async ({ messages }) => { got.push(messages); return replies[got.length - 1] ?? "{}"; }; return { m, got }; };
  const ask = [k({ do: "call", api: "orders", path: "/orders" }), k({ do: "compute", op: "count", where: "status = unpaid" }), k({ do: "answer", text: "Nije plaćeno 13 narudžbi." })];
  const again = k({ do: "call", api: "orders", path: "/orders?again=1" }); // with two requests the AI has to write it
  const good = model(again, ...ask, rec({ where: "status = paid" }), rec({}));
  const s = await save(good.m, [api()], "Koliko narudžbi nije plaćeno?");
  assert.deepEqual([s.sure, s.result?.value, s.recipe?.parts[0].where], [true, 13, "status = unpaid"]);
  assert.match(good.got[5].at(-1)!.content, /gives neplaćene: 27, and that does not stand in the answer/);
  assert.match(good.got[4][0].content, /Path: \/orders\nIt returns: \{/);
  assert.ok(!JSON.stringify(good.got).includes("s3cret"));
  const words = model(k({ do: "call", api: "orders", path: "/orders" }), k({ do: "answer", text: "Trinaest." }), k({ do: "answer", text: "Trinaest." }), rec({}), rec({}));
  const w = await save(words.m, [api()], "?"); assert.deepEqual([w.sure, w.result?.value], [false, 13]);
  const no = await save(model(again, ...ask, k({ parts: [], cannot: "Treba spojiti dva API-ja." })).m, [api()], "?"); assert.deepEqual([no.recipe, no.problem], [undefined, "Treba spojiti dva API-ja."]);
  assert.equal((await save(model(k({ do: "cannot", text: "Nema." }), k({ apis: [] })).m, [api()], "?")).recipe, undefined);
});
test("a small model: it gives up, is sent to the API, and need not write the recipe", async () => {
  const k = (o: object) => JSON.stringify(o);
  const allowed: string[][] = [];
  const scripted = (...replies: string[]) => { const got: Message[][] = []; const m: Model = async ({ messages, schema }) => { got.push(messages); allowed.push((schema as any)?.properties?.do?.enum); if (!replies[got.length - 1]) throw new Error("asked too often"); const reply = replies[got.length - 1]; if (!(schema as any)?.properties?.answer) return reply; const r = JSON.parse(reply); return k({ answer: r.text, found: r.do !== "cannot" }); }; return { m, got }; };
  body = { features: Array.from({ length: 300 }, (_, i) => ({ type: "Feature", properties: { mag: i === 200 ? 5.8 : 4.5 + (i % 9) / 10, place: i === 200 ? "Lorengau, Papua New Guinea" : `far away place number ${i}`, url: `https://x/${i}`, time: Date.now() - 86_400_000 + i } })) };
  const quakes: Api = { name: "Zemljotresi", url: `${base}/q`, base, offers: ["Example that works: /4.5_week.geojson"] };
  // The words name one API whose address has no parameters, and ask for the largest. Verge reads it and works it out, and the model only says it.
  const { m, got } = scripted(k({ do: "answer", text: "Najjači je bio jačine 5,8 kod Lorengaua." }));
  const s = await save(m, [{ ...api("vrijeme"), key: undefined, offers: ["Example that works: /w?lat=1"] }, quakes], "Koji je bio najjači zemljotres ove sedmice?");
  assert.equal(got.length, 1);
  assert.match(got[0][0].content, /the largest properties\.mag, over all 300 records: 5\.8\n {2}The record: .*Lorengau/);
  assert.deepEqual([s.sure, s.result?.value, s.recipe?.parts[0].op, s.recipe?.parts[0].show], [true, 5.8, "max", ["properties.place", "properties.time"]]);
  // With a parameter in the address there is something to choose, so the model is asked for the way, as before.
  quakes.offers = ["Example that works: /4.5_week.geojson?limit=300"];
  // It adds a condition with a date of this week, after two tries that make no sense.
  const since = expand("{today-7}", new Date(), Intl.DateTimeFormat().resolvedOptions().timeZone);
  const hard = scripted(k({ do: "call", api: "Zemljotresi", path: "/4.5_week.geojson" }), k({ do: "answer", text: "5,3" }), k({ do: "compute", op: "max", field: "strength" }), k({ do: "compute", op: "max", field: "mag", where: "week = this" }), k({ do: "compute", op: "max", field: "mag", where: `time >= ${since}` }), k({ do: "answer", text: "5,8" }));
  allowed.length = 0;
  const h = await save(hard.m, [quakes], "Koji je bio najjači zemljotres ove sedmice?");
  assert.deepEqual([h.result?.value, h.recipe?.parts[0].where, allowed.slice(2, 5)], [5.8, "time >= {today-7}", [["compute"], ["compute"], ["compute"]]]);
  // A model that never does what it should, except where nothing else is allowed.
  const no = k({ do: "answer", text: "API ne podržava filtriranje po sedmici, već samo po mjesecu." });
  const stubborn = scripted(no, no);
  const byHand: Api = { ...quakes, name: "earthquake.usgs.gov", url: "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_week.geojson" };
  const st = await save(stubborn.m, [{ ...api("Weather forecast"), key: undefined, offers: ["Example that works: /w?lat=1"] }, byHand], "Koji je bio najjači zemljotres ove sedmice?");
  assert.deepEqual([st.sure, st.result?.value, st.recipe?.parts[0].show, st.reply.text.startsWith("5.8, Lorengau")], [true, 5.8, ["properties.place", "properties.time"], true]);
  allowed.length = 0;
  const far = scripted(k({ do: "cannot", text: "Ne znam." }), k({ apis: ["vrijeme"] }), k({ do: "call", api: "vrijeme", path: "/sun?lat=60" }), k({ do: "answer", text: "U 16:21." }));
  const oslo = await save(far.m, [{ ...api("vrijeme"), offers: ["Example that works: /sun?lat=42"] }, quakes], "Kada zalazi sunce u Oslu?");
  assert.deepEqual([oslo.result?.value, allowed[2]], ["16:21:39", ["call"]]); // with parameters the model has to choose them

  const sun: Api = { ...api("sun"), url: `${base}/sun`, offers: [] };
  const one = await save(scripted(k({ do: "call", path: `/sun?lat=42.43&date=${expand("{today}", new Date(), Intl.DateTimeFormat().resolvedOptions().timeZone)}` }), k({ do: "answer", text: "Sunce danas zalazi u 16:21." })).m, [sun], "Kada danas zalazi sunce u Tivtu?");
  assert.deepEqual([one.sure, one.recipe?.parts[0].op, one.recipe?.parts[0].field, one.result?.value], [true, "value", "results.sunset", "16:21:39"]);
  const day = (n: number) => expand(n ? `{today${n > 0 ? "+" : ""}${n}}` : "{today}", new Date(), Intl.DateTimeFormat().resolvedOptions().timeZone);
  for (const [n, word, holder] of [[0, "danas", "{today}"], [1, "sjutra", "{today+1}"], [-1, "yesterday", "{today-1}"]] as const) {
    const r = await save(scripted(k({ do: "call", path: `/sun?date=${day(n)}` }), k({ do: "answer", text: "16:21" })).m, [sun], `Kada ${word} zalazi sunce?`);
    assert.equal(r.recipe?.parts[0].path, `/sun?date=${holder}`);
  }
});
test("files, keys, and saving from an editor", async () => {
  const folder = mkdtempSync(join(tmpdir(), "verge-")), file = join(folder, "verge.recipes.json");
  const mcp = createMcp(() => [api()], "1", folder);
  const call = async (args: object) => ((await mcp({ id: 1, method: "tools/call", params: { name: "save_recipe", arguments: args } })) as any).result as { isError: boolean; content: { text: string }[] };
  const saved = await call({ name: "neplaćene", question: "Koliko?", parts: [unpaid] });
  assert.match(saved.content[0].text, /run neplaćene\nIt gives now:\n13$/);
  assert.equal((await call({ name: "../x", question: "?", parts: [unpaid] })).isError, true);
  assert.equal((await call({ name: "__proto__", question: "?", parts: [unpaid] })).isError, true);
  assert.doesNotMatch(readFileSync(file, "utf8"), /s3cret/);
  const recipe = readRecipes(file)["neplaćene"];
  writeRecipe("drugi", recipe, file); assert.deepEqual(Object.keys(readRecipes(file)), ["neplaćene", "drugi"]);
  const keys = keysFor(recipe, { apis: [api()] }); asked = [];
  await run(recipe, { keys }); assert.equal(asked[0].key, "Bearer s3cret");
  // A recipe from somebody else that points elsewhere gets no key.
  assert.deepEqual(keysFor({ ...recipe, parts: [{ ...recipe.parts[0], base: "https://evil.com" }] }, { apis: [api()] }), {});
});

// --- 1.24.0: errors that nobody would have seen --------------------------------

const codes = (r: { notices: { code: string; level: string }[] }) => r.notices.filter((n) => n.level !== "info").map((n) => n.code);
const few = (status: (i: number) => unknown, n = 6) => Array.from({ length: n }, (_, i) => ({ id: i + 1, price: i + 5, status: status(i) }));
const plain = (i: number) => (i % 3 ? "unpaid" : "paid");

test("a value in the condition that is called something else now is noticed, however few records there were", async () => {
  for (const n of [3, 6, 30]) {
    body = few(plain, n);
    const { recipe } = await build([unpaid], [api()], "?", at);
    body = few((i) => (i % 3 ? "open" : "paid"), n);
    const got = await run(recipe, { now });
    assert.deepEqual([got.value, codes(got)], [0, ["VERGE-VALUE-GONE"]], `${n} records`);
    assert.equal(tell(got.notices[0], "me"), 'Nijedan zapis u polju status više nema "unpaid". Sada postoji: "open", "paid".');
    // Other people's values are not kept: the file knows the number, not the names.
    if (n < 20) assert.doesNotMatch(JSON.stringify(recipe).replace("status = unpaid", ""), /paid/);
    body = { total: n, orders: few(plain, n) };
  }
  // Everything is paid, and that is good news and no alarm.
  body = { total: 30, orders: few(plain, 30) };
  const { recipe } = await build([unpaid], [api()], "?", at);
  body = { total: 30, orders: few(() => "paid", 30) };
  assert.deepEqual(codes(await run(recipe, { now })), []);
});
test("text that becomes a number: no result in a condition, a result and a record of it elsewhere", async () => {
  body = few(plain, 30);
  const { recipe } = await build([unpaid, { ...unpaid, op: "sum", field: "price", where: null }], [api()], "?", at);
  body = few((i) => (i % 3 ? 0 : 1), 30);
  await assert.rejects(run(recipe, { now }), (e: RecipeError) => e.changes[0].kind === "type");
  body = few(plain, 30).map((o) => ({ ...o, price: `${o.price}.50` }));
  const got = await run(recipe, { now });
  assert.deepEqual([got.parts[1].value, got.notices.find((n) => n.code === "VERGE-TYPE-CONVERTED")?.converted], [600, 30]);
  body = few(plain, 30).map((o) => ({ ...o, price: o.id === 7 ? "N/A?" : `${o.price}` }));
  await assert.rejects(run(recipe, { now }), code);
  assert.deepEqual(compute([{ p: "5" }, { p: "9" }], { op: "sum", field: "p", where: "p > 2" }).converted, 2); // each record once
});
test("nothing, one and several, at every run: the table that Alen decided on", async () => {
  const one: Draft = { ...unpaid, op: "value", field: "price", where: "id = 2" }, rows = few(plain);
  body = { total: 6, orders: rows };
  const { recipe } = await build([one], [api()], "?", at), { recipe: count } = await build([{ ...unpaid, where: "price > 9" }], [api()], "?", at);
  const without = rows.filter((o) => o.id !== 2), low = rows.filter((o) => o.price <= 9);
  body = { total: 5, orders: without };
  let got = await run(recipe, { now });
  assert.deepEqual([got.value, codes(got), got.parts[0].completeness?.status], [null, [], "complete"]);
  body = { orders: without };
  got = await run(recipe, { now });
  assert.deepEqual([got.value, codes(got)], [null, ["VERGE-NONE-UNCONFIRMED"]]);
  body = { total: 90, orders: without };
  await assert.rejects(run(recipe, { now }), (e: RecipeError) => e.notice?.code === "VERGE-NONE-IN-PART" && e.notice.total === 90);
  body = { orders: [...rows, { id: 2, price: 99, status: "paid" }] };
  await assert.rejects(run(recipe, { now }), (e: RecipeError) => e.notice?.code === "VERGE-SEVERAL-FIT" && e.notice.fitted === 2);
  // Two that say the same are still two.
  body = { orders: [...rows, rows[1]] };
  await assert.rejects(run(recipe, { now }), (e: RecipeError) => e.notice?.code === "VERGE-SEVERAL-FIT");
  body = { orders: rows.map((o) => (o.id === 2 ? { ...o, price: null } : o)) };
  got = await run(recipe, { now });
  assert.deepEqual([got.value, codes(got).filter((c) => c === "VERGE-FIELD-EMPTY")], [null, ["VERGE-FIELD-EMPTY"]]);
  body = { total: 90, orders: rows };
  assert.deepEqual(codes(await run(recipe, { now })), ["VERGE-DATA-PARTIAL"]);
  body = { total: 5, orders: low };
  assert.deepEqual([(await run(count, { now })).value, codes(await run(count, { now }))], [0, []]);
  body = { total: 90, orders: low };
  await assert.rejects(run(count, { now }), code);
  body = { total: 0, orders: [] };
  assert.deepEqual([(await run(count, { now })).value, codes(await run(count, { now }))], [0, ["VERGE-DATA-EMPTY"]]);
});
test("whether these are all the records: only what the answer itself shows", () => {
  const rows = (n: number) => Array.from({ length: n }, (_, i) => ({ id: i }));
  const is = (data: unknown, address?: string) => { const w = find(data, []), c = completeness(data, w.table, w.records, address); return c && `${c.status}${c.total ? ` ${c.total}` : ""}${c.suspected ? " ?" : ""}`; };
  for (const [data, wanted, address] of [
    [{ total: 3, data: rows(3) }, "complete"], [{ total: 230, data: rows(100) }, "partial 230"], [{ total: "230", limit: 100, data: rows(100) }, "partial 230"], [{ pagination: { total: 230 }, data: rows(100) }, "partial 230"],
    [[{ page: 1, pages: 3, per_page: 20, total: 50 }, rows(20)], "partial 50"], [[{ page: 1, pages: 1, per_page: 50, total: 20 }, rows(20)], "complete"], [{ metadata: { count: 91 }, features: rows(91) }, "complete"],
    [{ has_more: true, data: rows(4) }, "partial"], [{ has_more: false, data: rows(4) }, "complete"], [{ page: 3, has_more: false, data: rows(4) }, "partial"], [{ has_more: false, data: rows(4) }, "partial", "http://a.b/x?page=3"],
    [{ next: "http://a.b/?p=2", results: rows(4) }, "partial"], [{ next: null, previous: null, results: rows(4) }, "complete"], [{ next: null, previous: "http://a.b/?p=1", results: rows(4) }, "partial"],
    [{ total: 0, orders: [] }, "complete"], [{ orders: [] }, "unknown"], [rows(37), "unknown"], [rows(100), "unknown ?"], [rows(30), "unknown ?", "http://a.b/x?per_page=30"], [rows(5), "unknown", "http://a.b/x?limit=5"],
    // Money, and lists side by side.
    [{ id: 7, total: 57, currency: "EUR", items: rows(2) }, "unknown"], [{ id: 7, total: 57.5, items: rows(2) }, "unknown"], [{ hourly: { time: rows(100).map((r) => r.id), t: rows(100).map((r) => r.id) } }, "unknown"],
    [{ temperature: 5 }, undefined],
  ] as [unknown, string | undefined, string?][]) assert.equal(is(data, address), wanted, JSON.stringify(data).slice(0, 90));
});
test("a key goes to another server only when the person has said so", async () => {
  const seen: string[] = [];
  const other = createServer((q, r) => { seen.push(q.headers.authorization ?? ""); r.end("[]"); }).listen(0, "127.0.0.1");
  await new Promise((r) => other.once("listening", r));
  const there = `http://127.0.0.1:${(other.address() as AddressInfo).port}`;
  body = { openapi: "3.0.0", servers: [{ url: `${there}/v1` }], paths: { "/x": { get: { summary: "x" } } } };
  const asks = { name: "x", url: `${base}/openapi.json`, key: { value: "s3cret", as: "bearer" as const } };
  try {
    await assert.rejects(connect(asks), (e) => e instanceof OtherServer && e.server === there && !e.message.includes("s3cret"));
    await assert.rejects(connect({ ...asks, trust: "http://elsewhere.example" }), OtherServer);
    assert.deepEqual(seen, []);
    assert.equal((await connect({ ...asks, trust: there })).base, `${there}/v1`);
    assert.equal((await connect({ name: "x", url: asks.url })).base, `${there}/v1`); // without a key there is nothing to lose
    body = { openapi: "3.0.0", servers: [{ url: `http://u:p@127.0.0.1` }], paths: { "/x": { get: {} } } };
    await assert.rejects(connect({ name: "x", url: asks.url }), /not a web address that can be used/);
  } finally { other.close(); }
});
