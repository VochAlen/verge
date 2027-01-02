import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { type Server, createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { mkdtempSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Message, Model } from "../ai.js";
import { openai } from "../ai.js";
import { type Api, connect, get, offersFor, resolvePath, shorten } from "../bridge/api.js";
import { answer, byWords, instructions, unclosed, unknownNumbers, withoutNow } from "../bridge/run.js";
import { startServer } from "../bridge/server.js";
import { createMcp, serveMcp } from "../bridge/mcp.js";
import { warnings } from "../bridge/warn.js";
import { tell } from "../bridge/notice.js";
import { compute, readable } from "../bridge/compute.js";
import { CATALOG } from "../bridge/catalog.js";
import { countryCode, dayIn, planFor } from "../bridge/plan.js";
import { PassThrough } from "node:stream";

let api: Server, other: Server, at = "", away = "";
const seen: { url: string; key?: string }[] = [];
const listen = async (s: Server) => { s.listen(0, "127.0.0.1"); await new Promise((r) => s.once("listening", r)); return `http://127.0.0.1:${(s.address() as AddressInfo).port}`; };
before(async () => {
  other = createServer((req, res) => { seen.push({ url: `away${req.url}`, key: req.headers.authorization }); res.end("{}"); });
  away = await listen(other);
  api = createServer((req, res) => {
    const url = new URL(req.url!, "http://x");
    seen.push({ url: req.url!, key: (req.headers.authorization ?? req.headers["x-api-key"]) as string });
    const json = (x: unknown, code = 200) => { res.writeHead(code, { "content-type": "application/json" }); res.end(JSON.stringify(x)); };
    if (url.pathname === "/v1/weather") return url.searchParams.get("city") ? json({ city: url.searchParams.get("city"), days: [{ date: "2026-12-29", max: 12.34, rain: 0 }] }) : json({ reason: "city is required" }, 400);
    if (url.pathname === "/doc.json") return json({ openapi: "3.0.0", servers: [{ url: "/shop" }], components: { parameters: { id: { name: "id", in: "path", required: true } } }, paths: { "/pets/{id}": { get: { summary: "One pet", parameters: [{ $ref: "#/components/parameters/id" }, { name: "lang", in: "query", schema: { enum: ["en", "me"] } }] }, delete: { summary: "no" } }, "/orders": { post: {} } } });
    if (url.pathname === "/private") return req.headers["x-api-key"] === "s3" || url.searchParams.get("token") === "s3" ? json({ ok: 1 }) : json({}, 401);
    if (url.pathname === "/moved") { res.writeHead(302, { location: "/v1/weather?city=Kotor" }); return res.end(); }
    if (url.pathname === "/leaves") { res.writeHead(302, { location: `${away}/x` }); return res.end(); }
    if (url.pathname === "/loop") { res.writeHead(302, { location: "/loop" }); return res.end(); }
    if (url.pathname === "/page") return res.end("<html>");
    return json({}, 404);
  });
  at = await listen(api);
});
after(() => { api.close(); other.close(); });

const call = (path: string, name = "weather") => JSON.stringify({ do: "call", api: name, path, text: null });
const say = (text: string) => JSON.stringify({ do: "answer", api: null, path: null, text });
/** Where only a sentence is asked for, the same words come without the action around them. */
const plainly = (reply: string, schema: unknown) => { const p = (schema as any)?.properties; if (!p?.answer) return reply; try { const r = JSON.parse(reply); return r.text === undefined ? reply : JSON.stringify({ answer: r.text, found: r.do !== "cannot" }); } catch { return reply; } };
const scripted = (...replies: string[]) => { const asked: Message[][] = []; const model: Model = async ({ messages, schema }) => { asked.push(messages); return plainly(replies[asked.length - 1] ?? say("?"), schema); }; return { model, asked }; };
const now = "Monday 28 December 2026";

test("learns an API from one example, and from an OpenAPI description", async () => {
  const w = await connect({ name: "weather", url: `${at}/v1/weather?city=Tivat` });
  assert.equal(w.base, at);
  assert.match(w.offers.join("\n"), /\/v1\/weather\?city=Tivat\nIt returns: \{\n? *city: string[\s\S]*max: number/);
  const d = await connect({ name: "shop", url: `${at}/doc.json` });
  assert.equal(d.base, `${at}/shop`);
  assert.deepEqual(d.offers, ["GET /pets/{id} - One pet [id (required); lang: en|me]"]);
  await assert.rejects(connect({ name: "x", url: `${at}/page` }), /web page/);
  await assert.rejects(connect({ name: "x", url: "file:///etc/passwd" }), /not a web address/);
  await assert.rejects(connect({ name: "x", url: `${at}/private` }), /key is missing or wrong/);
  await assert.rejects(connect({ name: "x", url: "http://127.0.0.1:1/" }), /cannot be reached/);
});
test("keys are used, and never shown to the model or to another server", async () => {
  const h = await connect({ name: "p", url: `${at}/private`, key: { value: "s3", as: "header" } });
  assert.doesNotMatch(h.offers.join(), /s3/);
  const q = await connect({ name: "p", url: `${at}/private?a=1&token=s3` });
  assert.deepEqual([q.key, q.url], [{ value: "s3", as: "query", name: "token" }, `${at}/private?a=1`]);
  assert.doesNotMatch(q.offers.join(), /s3/);
  const b: Api = { name: "x", url: at, base: at, offers: [], key: { value: "s3", as: "bearer" } };
  await assert.rejects(get(b, `${at}/leaves`), /has moved to/);
  assert.ok(!seen.some((s) => s.url.startsWith("away")));
  await assert.rejects(get(b, `${at}/loop`), /circles/);
  assert.equal((await get(b, `${at}/moved`) as { city: string }).city, "Kotor");
});
test("a request cannot leave its API", () => {
  const a = { name: "a", url: "", base: "https://x.com/shop", offers: [] };
  assert.equal(resolvePath(a, "/pets/1?a=b#c"), "https://x.com/shop/pets/1?a=b");
  assert.equal(resolvePath(a, "/shop/pets"), "https://x.com/shop/pets");
  assert.equal(resolvePath(a, "pets"), "https://x.com/shop/pets");
  assert.equal(resolvePath(a, "https://x.com/shop/pets"), "https://x.com/shop/pets");
  for (const bad of ["https://evil.com/", "/../admin", "/shop/../../admin", "https://x.com.evil.com/shop", "https://x.com@evil.com/shop", "https://x.com/shopping"]) assert.throws(() => resolvePath(a, bad), /must be below/, bad);
  assert.equal(new URL(resolvePath({ ...a, base: "https://x.com" }, "//evil.com/x")).host, "x.com");
});
test("asks the API, reads the reason of a failure, and answers", async () => {
  const w = await connect({ name: "weather", url: `${at}/v1/weather?city=Tivat` });
  const { model, asked } = scripted("Let me look.", call("/v1/weather"), call("/v1/weather?city=Kotor", "Weather"), say("Sjutra, 29. decembra, do 12 stepeni, bez kiše."));
  const steps: string[] = [];
  const r = await answer(model, [w], "Kakvo je vrijeme sjutra u Kotoru?", { now, onStep: (s) => steps.push(`${s.ok}`) });
  assert.deepEqual([r.text, r.unconfirmed, r.from, steps], ["Sjutra, 29. decembra, do 12 stepeni, bez kiše.", [], "api", ["false", "true"]]);
  assert.match(asked[2].at(-1)!.content, /The call failed: refused \(400: \{"reason":"city is required"\}\)/);
  assert.match(asked[0][0].content, /Now it is Monday 28 December 2026[\s\S]*## weather/);
});
test("an invented number is sent back once, then pointed out", async () => {
  const w = await connect({ name: "weather", url: `${at}/v1/weather?city=Tivat` });
  const once = scripted(call("/v1/weather?city=Bar"), say("Biće 17 stepeni."), say("Biće 12,3 stepena."));
  assert.deepEqual((await answer(once.model, [w], "?", { now })).unconfirmed, []);
  assert.match(once.asked[2].at(-1)!.content, /Not accepted: 17 is not in the data/);
  const twice = scripted(say("Biće 17 stepeni."), '{"apis":[]}', say("Biće 17 stepeni."));
  const r = await answer(twice.model, [w], "?", { now });
  assert.deepEqual([r.unconfirmed, r.from], [["17"], "model"]);
});
test("numbers: rounding, dates, counts and grouping are fine", () => {
  const data = [{ a: 1234567.891, t: -3.46, day: "2026-01-05", list: [1, 2, 3, 4, 5, 6, 7], s: "0.8731" }];
  for (const ok of ["1.234.567,89", "1,234,568", "1234567.9", "-3,5", "3", "5. januar 2026.", "05.01.2026.", "7 stavki", "0,87", "PM10 je 2"]) assert.deepEqual(unknownNumbers(ok, data, [now]), [], ok);
  for (const bad of ["1.234.569", "3,6", "8 stavki", "2025.", "0,88"]) assert.equal(unknownNumbers(bad, data, [now]).length, 1, bad);
});
test("stops after the allowed calls, and when nothing usable comes", async () => {
  const w = await connect({ name: "weather", url: `${at}/v1/weather?city=Tivat` });
  const many = scripted(call("/v1/weather?city=Bar"), call("/v1/weather?city=Budva"), call("/v1/weather?city=Kotor"), say("Ne znam."));
  assert.equal((await answer(many.model, [w], "?", { calls: 2 })).steps.length, 2);
  assert.deepEqual(await answer(async () => "hm", [w], "?"), { text: "", steps: [], unconfirmed: [], from: "nowhere", notice: { code: "VERGE-STOPPED", level: "error", why: "stuck", calls: 3, seconds: 120 } });
  assert.equal((await answer(scripted(call("/", "nope"), say("Nema.")).model, [w, { ...w, name: "b" }], "?")).steps.length, 0);
});
test("long data and long lists of operations are cut", () => {
  const long = shorten({ list: Array.from({ length: 5000 }, (_, i) => ({ i, s: "x".repeat(50) })), total: 5000 });
  assert.ok(long.cut && long.text.length <= 8000 && /"\.\.\. \d+ more"/.test(long.text) && /"total":5000/.test(long.text));
  const big = { name: "b", url: "", base: "https://x.com", offers: Array.from({ length: 300 }, (_, i) => `GET /thing${i} - ${i === 250 ? "currency rates" : "other"}`) };
  const got = offersFor(big, "What are the currency rates?");
  assert.ok(got.length === 40 && got.some((o) => o.includes("currency")));
});
test("the local server: settings, keys, asking, and strangers", async () => {
  const folder = join(mkdtempSync(join(tmpdir(), "verge-")), "v");
  const s = await startServer({ port: 0, folder, ollamaUrl: "http://127.0.0.1:1" });
  let n = 0;
  const ai = createServer((req, res) => { req.resume(); res.end(JSON.stringify({ choices: [{ message: { content: n++ ? say("Do 12 stepeni.") : call("/v1/weather?city=Bar") } }] })); });
  const aiUrl = `${await listen(ai)}/v1`;
  try {
    const page = await (await fetch(s.url)).text();
    const token = /TOKEN="(\w{48})"/.exec(page)![1];
    const act = (a: string, body: unknown, headers: Record<string, string> = { "x-verge": token }) => fetch(`${s.url}/do/${a}`, { method: "POST", headers, body: JSON.stringify(body) });
    assert.equal((await act("state", {}, {})).status, 403);
    assert.equal((await act("constructor", {})).status, 404);
    assert.match((await (await act("ask", { question: "?" })).json() as { error: string }).error, /no AI model/);
    assert.equal((await (await act("add", { url: "nope" })).json() as { error: string }).error, "not a web address");
    await act("add", { name: "weather", url: `${at}/v1/weather?city=Tivat`, key: { value: "tajna", as: "header" } });
    const state = await (await act("ai", { kind: "openai", url: aiUrl, model: "m", key: "tajna2" })).text();
    assert.doesNotMatch(state, /tajna/);
    assert.match(readFileSync(join(folder, "settings.json"), "utf8"), /tajna2/);
    if (process.platform !== "win32") assert.equal(statSync(join(folder, "settings.json")).mode & 0o777, 0o600);
    const lines = (await (await act("ask", { question: "Koliko će biti toplo?", history: [], now })).text()).trim().split("\n").map((l) => JSON.parse(l));
    assert.deepEqual([lines[0].step.ok, lines[1].reply.text, lines[1].reply.from], [true, "Do 12 stepeni.", "api"]);
    assert.deepEqual(JSON.parse(await (await act("remove", { name: "weather" })).text()).apis, []);
  } finally { s.close(); ai.close(); }
});
test("an online model that cannot be held to a schema works too", async () => {
  const bodies: any[] = [];
  const ai = createServer((req, res) => { let b = ""; req.on("data", (d) => { b += d; }).on("end", () => {
    const body = JSON.parse(b); bodies.push(body);
    if (body.model === "wrong") { res.writeHead(404); return res.end("no such model"); }
    if (body.response_format) { res.writeHead(404); return res.end("No endpoints found that support the requested parameters"); }
    return res.end(JSON.stringify({ choices: [{ message: { content: bodies.length > 2 ? `<think>{hm}</think>\nHere it is: ${say("Do 12 stepeni.")} Bye.` : call("/v1/weather?city=Bar") } }] }));
  }); });
  try {
    const url = `${await listen(ai)}/v1`;
    const { openai } = await import("../ai.js");
    const w = await connect({ name: "weather", url: `${at}/v1/weather?city=Tivat` });
    assert.equal((await answer(openai({ model: "free", url }), [w], "?", { now })).text, "Do 12 stepeni.");
    assert.deepEqual(bodies.map((b) => !!b.response_format), [true, false, false]);
    assert.match(bodies[1].messages.at(-1).content, /JSON Schema:\n\{"type":"object"/);
    await assert.rejects(openai({ model: "wrong", url })({ messages: [{ role: "user", content: "x" }], schema: {} }), /404: no such model/);
  } finally { ai.close(); }
});

const orders = Array.from({ length: 30 }, (_, i) => ({ id: i + 1, seats: i % 5 + 1, status: i % 2 ? "paid" : "open", email: `a${i}@x.me` })) as Record<string, unknown>[];
orders[6].seats = "3"; orders[11].seats = -4; orders[20].email = "ana.x.me";
test("records that do not fit the others are named, and clean or short lists are left alone", () => {
  assert.deepEqual(warnings({ data: orders }).map((w) => w.split(" (")[0]), ['record 7, seats: "3"', "record 12, seats: -4", 'record 21, email: "ana.x.me"']);
  assert.match(warnings({ data: orders }, "me").join(), /zapis 7, seats: "3" \(stigao kao tekst/);
  assert.deepEqual(warnings(orders.filter((_, i) => ![6, 11, 20].includes(i))), []);
  for (const x of [null, 5, "x", [], {}, orders.slice(0, 9), ["a"], { hourly: { t: [1, 2] } }]) assert.deepEqual(warnings(x), [], JSON.stringify(x)?.slice(0, 40));
});
test("a comparison without figures is sent back, and 'cannot' is an answer", async () => {
  const w = await connect({ name: "weather", url: `${at}/v1/weather?city=Tivat` });
  const vague = scripted(call("/v1/weather?city=Bar"), say("U Baru je toplo."), say("U Baru je 12,3 stepena."));
  assert.equal((await answer(vague.model, [w], "?", { now })).text, "U Baru je 12,3 stepena.");
  assert.match(vague.asked[2].at(-1)!.content, /Give the figures/);
  const text = scripted(call("/v1/weather?city=Bar"), say("Bar."), say("Bar."));
  assert.equal((await answer(text.model, [w], "?", { now })).text, "Bar.");
  const none = JSON.stringify({ do: "cannot", api: null, path: null, text: "Nemam podataka o izborima." });
  const cannot = await answer(scripted(none, '{"apis":[]}').model, [w], "?", { now });
  assert.deepEqual([cannot.text, cannot.from], ["Nemam podataka o izborima.", "none"]);
});
test("MCP: old and new clients, tools, handles and errors", async () => {
  const w = await connect({ name: "weather", url: `${at}/v1/weather?city=Tivat` });
  const secret = { ...(await connect({ name: "p", url: `${at}/private?token=s3` })) };
  const mcp = createMcp(() => [w, secret], "1.0.0");
  const ask = async (method: string, params: object = {}, id: number | undefined = 1) => await mcp({ jsonrpc: "2.0", id, method, params }) as any;
  const tool = async (name: string, args: object) => { const { result } = await ask("tools/call", { name, arguments: args }); return [result.isError, result.content[0].text] as [boolean, string]; };
  assert.equal((await ask("initialize", { protocolVersion: "2025-06-18" })).result.protocolVersion, "2025-06-18");
  assert.equal((await ask("initialize", { protocolVersion: "1999-01-01" })).result.protocolVersion, "2025-11-25");
  assert.equal(await mcp({ jsonrpc: "2.0", method: "notifications/initialized" }), undefined);
  const _meta = { "io.modelcontextprotocol/protocolVersion": "2026-07-28" };
  assert.deepEqual((await ask("server/discover", { _meta })).result.supportedVersions, ["2026-07-28"]);
  assert.equal((await ask("tools/list", { _meta })).result.resultType, "complete");
  assert.equal((await ask("tools/list")).result.resultType, undefined);
  assert.equal((await ask("tools/list", { _meta: { "io.modelcontextprotocol/protocolVersion": "2030-01-01" } })).error.code, -32022);
  assert.equal((await ask("server/discover")).error.code, -32601);
  assert.equal((await ask("tools/call", { name: "rm" })).error.code, -32602);
  const [, listed] = await tool("list_apis", {});
  assert.match(listed, /## weather[\s\S]*## p/);
  assert.doesNotMatch(listed, /s3/);
  assert.match((await tool("call_api", { api: "Weather", path: "/v1/weather?city=Bar" }))[1], /^Data d1 from [\s\S]*"max":12\.34/);
  assert.deepEqual(await tool("check_answer", { answer: "Biće 12,3 stepena.", data: ["d1"] }), [false, "Every number is in the data. This does not prove that the right ones were picked."]);
  assert.match((await tool("compute", { data: "d1", op: "max", field: "max" }))[1], /^Data d2, computed from d1[\s\S]*"result":12\.34/);
  assert.match((await tool("check_answer", { answer: "Biće 17.", data: ["d1"] }))[1], /Not in the data: 17/);
  for (const [name, args, reason] of [["call_api", { api: "x", path: "/" }, /no API named/], ["call_api", { api: "weather", path: "https://evil.com/" }, /must be below/], ["call_api", { api: "weather", path: "/v1/weather" }, /city is required/], ["check_answer", { answer: "1", data: ["d9"] }, /no data d9/]] as const) {
    const [bad, text] = await tool(name, args);
    assert.ok(bad); assert.match(text, reason);
  }
  const [input, output] = [new PassThrough(), new PassThrough()];
  const served = serveMcp(mcp, input, output);
  input.end('{"jsonrpc":"2.0","id":1,"method":"ping"}\r\n\nnope\n');
  await served;
  const lines = String(output.read()).trim().split("\n").map((l) => JSON.parse(l));
  assert.ok(lines.some((l) => l.id === 1 && l.result) && lines.some((l) => l.error?.code === -32700));
});

test("counts, sums and extremes over everything, in the shapes APIs use", () => {
  const quakes = { metadata: { count: 200 }, features: Array.from({ length: 200 }, (_, i) => ({ type: "Feature", properties: { mag: 4.5 + (i % 30) / 10, place: `p${i}`, tsunami: i % 50 ? 0 : 1 } })) };
  const max = compute(quakes, { op: "max", field: "mag" });
  assert.deepEqual([max.result, max.records, (max.found as { properties: { place: string } }[])[0].properties.place], [7.4, 200, "p29"]);
  for (const field of ["properties.mag", "features.properties.mag", "features[].properties.mag", "MAG"]) assert.equal(compute(quakes, { op: "max", field }).result, 7.4, field);
  assert.equal(compute(quakes, { op: "count", where: "mag >= 7 and tsunami = 0" }).result, 30);
  assert.equal(compute(quakes, { op: "count", where: "place contains p19" }).result, 11);
  const daily = { latitude: 42, daily: { time: ["2026-12-29", "2026-12-30", "2026-12-31"], max: [12.1, 14.5, null], rain: ["0", "8,4", "1"] } };
  assert.deepEqual(compute(daily, { op: "max", field: "max" }).found, [{ time: "2026-12-30", max: 14.5, rain: "8,4" }]);
  assert.deepEqual([compute(daily, { op: "sum", field: "max" }).result, compute(daily, { op: "sum", field: "max" }).counted], [26.6, 2]);
  assert.equal(compute(daily, { op: "count", where: "time > 2026-12-29" }).result, 2);
  // The World Bank sends [about the answer, [records]].
  assert.equal(compute([{ page: 1 }, [{ date: "2025", value: 623115 }, { date: "2024", value: null }]], { op: "average", field: "value" }).result, 623115);
  assert.equal(compute([{ a: 0.1 }, { a: 0.2 }], { op: "sum", field: "a" }).result, 0.3);
  assert.equal(compute([{ s: "Paid" }, { s: "open" }], { op: "count", where: "s = 'paid'" }).result, 1);
  assert.equal(compute([{ a: 1 }], { op: "max", field: "a", where: "a > 5" }).result, null);
  for (const [q, reason] of [[{ op: "max" }, /needs a field/], [{ op: "max", field: "x" }, /no field "x"\. There are: a, b\.c/], [{ op: "count", where: "a" }, /cannot read/], [{ op: "median", field: "a" }, /op must be/]] as const) assert.throws(() => compute([{ a: 1, b: { c: 2 } }], q as never), reason);
  assert.throws(() => compute("x", { op: "count" }), /no list/);
});
test("moments become dates, and nothing else does", () => {
  assert.deepEqual(readable({ time: 1798474915000, updated_at: 1798474915, created_at_i: 1752554135, dt: 1798474915, n: [{ date: 1798474915000 }] }), { time: "2026-12-28T16:21Z", updated_at: "2026-12-28T16:21Z", created_at_i: "2025-07-15T04:35Z", dt: "2026-12-28T16:21Z", n: [{ date: "2026-12-28T16:21Z" }] });
  const same = { time: 12, population: 1798474915, processingTimeMS: 1798474915, utc_offset_seconds: 3600, id: 1798474915000, date: "2025", uptime: 5000, runtime: 0.5 };
  assert.deepEqual(readable(same), same);
});
test("Verge computes on the last data, and the result counts as data", async () => {
  const w = await connect({ name: "weather", url: `${at}/v1/weather?city=Tivat` });
  const comp = (op: string, field: string | null) => JSON.stringify({ do: "compute", api: null, path: null, op, field, where: null, text: null });
  const { model, asked } = scripted(comp("max", "max"), call("/v1/weather?city=Bar"), comp("max", "nope"), comp("max", "max"), say("Najviše 12,3."));
  const r = await answer(model, [w], "?", { now });
  assert.deepEqual([r.text, r.unconfirmed, r.steps.map((s) => !!s.computed)], ["Najviše 12,3.", [], [false, true]]);
  assert.match(asked[1].at(-1)!.content, /no data yet/);
  assert.match(asked[3].at(-1)!.content, /no field "nope"\. There are: date, max, rain/);
});
test("with many APIs the model picks first, and can look at the others", async () => {
  const w = await connect({ name: "weather", url: `${at}/v1/weather?city=Tivat`, about: "weather by city" });
  const many: Api[] = [...Array.from({ length: 30 }, (_, i) => ({ name: `api${i}`, url: at, base: at, about: `thing ${i}`, offers: [`secret-offer-${i}`] })), w];
  const { model, asked } = scripted('{"apis":["api3","Weather","api3","none"]}', '{"do":"look","api":"api7"}', call("/v1/weather?city=Bar"), say("Do 12,3."));
  const r = await answer(model, many, "Kakvo je vrijeme?", { now, history: [{ question: "Ranije?", answer: "Da." }] });
  assert.equal(r.text, "Do 12,3.");
  assert.match(asked[0][0].content, /- api29: thing 29\n- weather: weather by city\n\nEarlier question: Ranije\?/);
  const system = asked[1][0].content;
  assert.ok(system.includes("secret-offer-3\n") && !system.includes("secret-offer-7") && system.includes("- api7: thing 7"));
  assert.match(asked[2].at(-1)!.content, /secret-offer-7/);
  const fallback = scripted("hm", say("?"));
  await answer(fallback.model, many, "weather please", { now });
  assert.match(fallback.asked[1][0].content, /## weather/);
});
test("a pasted text: quoted, invented, and not there", async () => {
  const texts = [{ name: "Ugovor", text: "Član 1.\nKirija je 450 eura.\nOtkaz se daje 30 dana ranije." }];
  const q = (text: string, quote: string | null, act = "answer") => JSON.stringify({ do: act, text, quote });
  const good = scripted(q("Kirija je 450 eura.", "kirija je 450 eura"));
  const r = await answer(good.model, [], "Kolika je kirija?", { now, texts });
  assert.deepEqual([r.from, r.quote, r.unconfirmed], ["text", { name: "Ugovor", line: 2, text: "kirija je 450 eura" }, []]);
  assert.doesNotMatch(good.asked[0][0].content, /"call"|APIs:/);
  assert.match(good.asked[0][0].content, /## Ugovor\n<<<\nČlan 1/);
  const invented = scripted(q("Depozit je 900 eura.", "Depozit je 900 eura"), q("Depozit je dvije kirije.", "Depozit je dvije kirije"), q("To ne piše u ugovoru.", null, "cannot"));
  const n = await answer(invented.model, [], "Koliki je depozit?", { now, texts });
  assert.deepEqual([n.from, invented.asked.length], ["none", 3]);
  assert.match(invented.asked[1].at(-1)!.content, /900 is not in the data/);
  assert.match(invented.asked[2].at(-1)!.content, /does not stand in a pasted text/);
  const bareText = await answer(scripted(q("Da.", null), q("Da.", null)).model, [], "?", { now, texts });
  assert.equal(bareText.from, "model");
});
test("the catalogue is complete and unique", () => {
  for (const c of CATALOG) { assert.ok(new URL(c.url).protocol === "https:" && c.about && c.name.en && c.name.me && c.idea.en && c.idea.me, c.id); assert.ok(c.about.length <= 420, c.id); }
  for (const key of ["id", "url"] as const) assert.equal(new Set(CATALOG.map((c) => c[key])).size, CATALOG.length);
});

test("the present date is no excuse for an invented number", async () => {
  const wrong = (text: string, n: string) => unknownNumbers(withoutNow(text, n), [], []);
  for (const n of ["2026-12-29T14:17:12.000Z", "Tue Dec 29 2026 14:17:12 GMT+0100", "Tuesday, December 29, 2026 at 14:17", "Tuesday 29 December 2026 at 14:17, Europe/Podgorica"]) {
    for (const ok of ["Danas je 29.12.2026.", "Danas je 29. 12. 2026.", "Danas, 29. decembra 2026.", "Danas, 29. prosinca 2026.", "On December 29, 2026", "On 29th December", "2026-12-29", "12/29/2026", "Sada je 14:17."]) assert.deepEqual(wrong(ok, n), [], `${ok} / ${n}`);
    for (const [bad, found] of [["Biće 12 stepeni.", ["12"]], ["Biće 29 stepeni.", ["29"]], ["Biće 17.", ["17"]], ["Biće 14 stepeni", ["14"]], ["29,12 eura", ["29,12"]]] as const) assert.deepEqual(wrong(bad, n), found, `${bad} / ${n}`);
  }
  const w = await connect({ name: "weather", url: `${at}/v1/weather?city=Tivat` });
  const { model } = scripted(call("/v1/weather?city=Bar"), say("Biće 28 stepeni."), say("Biće 28 stepeni."));
  assert.deepEqual((await answer(model, [{ ...w }], "?", { now: "2027-01-28T10:00:00Z" })).unconfirmed, ["28"]);
});

test("month names excuse only a date, and every month is known", () => {
  const forms = ["januara siječnja January", "februara veljače February", "marta ožujka March", "aprila travnja April", "maja svibnja May", "juna lipnja June", "jula srpnja July", "avgusta kolovoza August", "septembra rujna September", "oktobra listopada October", "novembra studenog November", "decembra prosinca December"];
  forms.forEach((names, m) => { for (const name of names.split(" ")) assert.deepEqual(unknownNumbers(withoutNow(`29. ${name}`, `2026-${String(m + 1).padStart(2, "0")}-29`), [], []), [], name); });
  for (const [bad, day] of [["12 maraka", "2026-03-12"], ["12 studenata", "2026-11-12"], ["12 prodavnica", "2026-12-12"], ["12 novih", "2026-11-12"]]) assert.deepEqual(unknownNumbers(withoutNow(bad, day), [], []), ["12"], bad);
});
test("the page's language decides which words are used, and the zone is not named", () => {
  const text = (lang?: "en" | "me") => instructions([], "?", now, [], [], lang);
  assert.match(text("me"), /write Montenegrin[\s\S]*po tvom vremenu/);
  assert.doesNotMatch(text(), /write Montenegrin/);
  assert.match(text(), /do not slip into Croatian/);
  assert.match(text(), /your time/);
});
test("an API is found by words, without a model", () => {
  const apis = CATALOG.map((c): Api => ({ name: c.name.en, url: c.url, base: new URL(c.url).origin, offers: [] }));
  const mine: Api = { name: "Narudžbe", url: "https://x.me/orders", base: "https://x.me", offers: [] };
  for (const c of CATALOG) if (c.id !== "tech-news") for (const q of c.id === "places" ? [c.idea.me] : [c.idea.en, c.idea.me]) assert.ok(byWords([...apis, mine], q).some((a) => a.url === c.url), `${c.id}: ${q}`);
  assert.deepEqual(byWords([...apis, mine], "Koliko narudžbi nije plaćeno?").map((a) => a.name), ["Narudžbe"]);
  assert.deepEqual(byWords([...apis, mine], "Ko je pobijedio na izborima?"), []);
});

test("a small model that sends blanks instead of the end, and one that sends nothing usable", async () => {
  // Word for word what LFM3 1.7B sent on 31 December 2026.
  const real = `{\n  "do": "call",\n  "api": "earthquakes",\n  "path": "/earthquakes/feed/v1.0/summary/4.5_week.geojson"\n  \n${"  \t \t".repeat(3000)}`;
  assert.deepEqual(unclosed(real), { do: "call", api: "earthquakes", path: "/earthquakes/feed/v1.0/summary/4.5_week.geojson" });
  for (const bad of ['{"do":"call","api":"earthq', '{"do":"call","api"', '{"parts":[1,2', '{"a":{"b":1', '{"n":12', "", "text"]) assert.equal(unclosed(bad), undefined, bad);
  let calls = 0, letters = 0;
  const got = await answer(async ({ messages }) => { calls++; letters += messages.reduce((n, m) => n + m.content.length, 0); return "x".repeat(20_000); }, [{ name: "a", url: "http://127.0.0.1:1/", base: "http://127.0.0.1:1", offers: [] }], "?", {});
  assert.deepEqual([got.from, calls], ["nowhere", 3]);
  assert.ok(letters < 20_000, `${letters} letters were sent`);
});

test("fewer calls and less text: the words of the question decide, and a long list is read only once", async () => {
  const { CATALOG } = await import("../bridge/catalog.js");
  for (const lang of ["me", "en"] as const) {
    const all = CATALOG.map((c) => ({ name: c.name[lang], url: c.url, base: new URL(c.url).origin, offers: [] }));
    const names = (q: string) => byWords(all, q).map((a) => CATALOG.find((c) => c.url === a.url)!.id);
    for (const [q, id] of lang === "me" ? [["Koliko je zemljotresa jačine 4,5 i više bilo?", "earthquakes"], ["Kolika je temperatura mora kod Tivta?", "sea"], ["Na kojoj nadmorskoj visini je Žabljak?", "places"]] as const
      : [["How many earthquakes of magnitude 4.5 or more were there?", "earthquakes"], ["How warm is the sea near Tivat?", "sea"], ["What is the altitude of Žabljak above sea level?", "places"]] as const) assert.ok(names(q).includes(id), q);
    assert.equal(names("How many earthquakes of magnitude 4.5 or more were there?").includes("sea"), false);
  }
  const quakes = Array.from({ length: 200 }, (_, i) => ({ mag: 4 + (i % 20) / 10, place: `${i} km from a town with quite a long name`, more: "x".repeat(60) }));
  const s = createServer((_, r) => r.end(JSON.stringify(quakes))).listen(0, "127.0.0.1");
  await new Promise((r) => s.once("listening", r));
  const at = `http://127.0.0.1:${(s.address() as AddressInfo).port}`;
  const apis = ["Earthquakes", "Alpha", "Bravo", "Charlie", "Delta", "Foxtrot", "Golfing"].map((name) => ({ name, url: `${at}/${name}`, base: at, offers: ["GET /x"] }));
  try {
    const sizes: number[] = [];
    const answers = ['{"do":"call","api":"Earthquakes","path":"/x"}', '{"do":"compute","op":"count","field":null,"where":"mag > 5"}', '{"do":"answer","text":"There were 90."}'];
    const got = await answer(async ({ messages }) => { sizes.push(messages.reduce((n, m) => n + m.content.length, 0)); return answers[sizes.length - 1]; }, apis, "How many earthquakes were stronger than 5?", {});
    assert.deepEqual([got.text, got.unconfirmed, sizes.length], ["There were 90.", [], 3]);
    assert.ok(sizes[2] < sizes[1] - 4000, `${sizes}`);
    assert.deepEqual([got.steps[0].completeness?.suspected, got.steps[0].remark], [true, "Exactly 200 records came. That may be only the first page."]);
  } finally { s.close(); }
});

test("it knows when to stop: no way on, too many calls, too long, and a server that only says that it is there", async () => {
  const w = await connect({ name: "weather", url: `${at}/v1/weather?city=Tivat` });
  const why = async (m: Model, options = {}) => { const start = Date.now(), r = await answer(m, [w], "Kakvo je vrijeme?", { now, ...options }); return [r.from, r.notice?.why, r.notice?.calls, Date.now() - start < 3000]; };
  // Invented addresses, one after the other.
  let n = 0;
  assert.deepEqual(await why(async () => call(`/nema/${n++}`)), ["nowhere", "stuck", 3, true]);
  // The same request again brings nothing new, and is not sent to the API again.
  const before = seen.length;
  assert.deepEqual(await why(async () => call("/v1/weather?city=Bar")), ["nowhere", "stuck", 4, true]);
  assert.equal(seen.length, before + 1);
  // Always something new, and never an answer.
  n = 0;
  assert.deepEqual(await why(async () => call(`/v1/weather?city=Bar${n++}`), { calls: 50 }), ["nowhere", "calls", 8, true]);
  // One that does not even listen to the signal.
  assert.deepEqual(await why(() => new Promise(() => {}), { seconds: 0.2 }), ["nowhere", "time", 1, true]);
  const waiting = createServer((_, r) => { r.writeHead(200, { "content-type": "text/event-stream" }); const t = setInterval(() => r.write(": OPENROUTER PROCESSING\n\n"), 20); r.on("close", () => clearInterval(t)); }).listen(0, "127.0.0.1");
  await new Promise((r) => waiting.once("listening", r));
  try { assert.deepEqual(await why(openai({ model: "m", url: `http://127.0.0.1:${(waiting.address() as AddressInfo).port}` }), { seconds: 0.3 }), ["nowhere", "time", 1, true]); } finally { waiting.closeAllConnections(); waiting.close(); }
  // Stopped by the person is something else, and so is an error of the server.
  await assert.rejects(why(() => new Promise(() => {}), { signal: AbortSignal.timeout(50) }), /abort|timeout/i);
  await assert.rejects(why(async () => { throw new Error("429"); }), /429/);
  // The last word of a model that was sent back twice is passed on, with the doubt, and not thrown away.
  const stubborn = await answer(scripted(call("/v1/weather?city=Bar"), ...Array(5).fill(say("Biće 77 stepeni."))).model, [w], "Kakvo je vrijeme?", { now });
  assert.deepEqual([stubborn.text, stubborn.unconfirmed], ["Biće 77 stepeni.", ["77"]]);
  assert.equal(tell({ code: "VERGE-STOPPED", level: "error", why: "time", seconds: 120 }, "me"), "Verge je stao, jer ni poslije 120 s nema odgovora. Pitaj drugim riječima, ili uzmi jači model.");
});

/** The sources of the catalogue, with answers in the shape that the real ones send. */
async function withCatalogue<T>(work: (apis: Api[], asked: string[]) => Promise<T>): Promise<T> {
  const asked: string[] = [], real = globalThis.fetch, places: Record<string, [string, string, number, number]> = { Tivat: ["Montenegro", "ME", 42.43, 18.7], Oslo: ["Norway", "NO", 59.91, 10.75], Paris: ["United States", "US", 33.66, -95.55] };
  globalThis.fetch = (async (input: unknown) => {
    const u = new URL(String(input)), json = (x: unknown) => new Response(JSON.stringify(x));
    if (u.hostname === "127.0.0.1") return real(u);
    asked.push(u.pathname + u.search);
    if (u.host.startsWith("geocoding")) { const p = places[u.searchParams.get("name")!]; return json(p ? { results: [{ name: u.searchParams.get("name"), country: p[0], country_code: p[1], latitude: p[2], longitude: p[3], elevation: 10 }, ...(p[1] === "US" ? [{ name: "Paris", country: "France", country_code: "FR", latitude: 48.85, longitude: 2.35 }] : [])] } : {}); }
    if (u.host.startsWith("api.open-meteo")) return json({ latitude: Number(u.searchParams.get("latitude")), daily: { time: [1, 2, 3, 4, 5, 6, 7].map((d) => `2027-01-0${d}`), temperature_2m_max: [14.6, 14.4, 15.1, 10.5, 9.9, 11.5, 11.9], precipitation_sum: [13.5, 16.6, 29.6, 20.9, 0.4, 0, 0] } });
    if (u.host.startsWith("api.frankfurter")) return json([["CHF", 0.93], ["RSD", 117.2], ["USD", 1.0605]].map(([quote, rate]) => ({ date: u.searchParams.get("date") ?? "2027-01-02", base: "EUR", quote, rate })));
    if (u.host.startsWith("api.worldbank")) return json([{ total: 66 }, [2026, 2025, 2024].map((y) => ({ country: u.pathname.split("/")[3], date: String(y), value: y === 2026 ? null : 600_000 + y }))]);
    if (u.host.startsWith("earthquake")) return json({ features: [4.6, 5.1, 6].map((mag) => ({ properties: { mag, place: `place of ${mag}`, time: Date.parse("2026-12-31T02:17Z") } })) });
    return json({ items: [] });
  }) as typeof fetch;
  try { return await work(await Promise.all(CATALOG.map((c) => connect({ name: c.name.en, url: c.url, about: c.about }))), asked); } finally { globalThis.fetch = real; }
}
const newYear = "Fri Jan 01 2027 10:46:34 GMT+0100";

test("what a small model really sent: 'look' with a whole request is a request, and a name is chosen from a list", async () => {
  await withCatalogue(async (apis, asked) => {
    // Word for word from LFM3 1.7B on 1 January 2027. Verge 1.24.0 answered each with a description, three times, and gave up.
    const look = '{"do":"look","api":"earthquakes","path":"/earthquakes/feed/v1.0/summary/4.5_week.geojson","op":null,"field":null,"where":null,"text":"?"}';
    const direct = scripted(look, say("The strongest was 6."));
    const d = await answer(direct.model, apis.slice(0, 6), "What shook the ground?", { now: newYear });
    assert.deepEqual([d.text, d.unconfirmed, d.steps.map((s) => s.ok)], ["The strongest was 6.", [], [true]]);
    let first: any;
    await answer(async ({ schema }) => { first ??= schema; return say("Not known."); }, apis.slice(0, 6), "What shook the ground?", { now: newYear });
    assert.deepEqual([first.properties.do.enum, first.properties.api.anyOf[0].enum], [["call", "compute", "answer", "cannot"], apis.slice(0, 6).map((a) => a.name)]);
  });
  // The pattern of an example is not a request. It is asked for a real one, and then nothing else is allowed.
  const w = await connect({ name: "weather", url: `${at}/v1/weather?city=Tivat` });
  for (const nothing of ["/path?with=parameters", "?", "", null]) {
    const allowed: unknown[] = [], got = scripted(JSON.stringify({ do: "look", api: "weather", path: nothing }), JSON.stringify({ do: "call", api: "weather", path: "?city=Bar" }), say("12,3"));
    const r = await answer(async (m) => { allowed.push((m.schema as any).properties.do.enum); return got.model(m); }, [w], "Kakvo je vrijeme?", { now });
    assert.deepEqual([r.text, allowed[1], new URL(r.steps[0].address).search], ["12,3", ["call"], "?city=Bar"], String(nothing));
  }
  assert.ok(!instructions([w], "?", now).includes("/path?with"), "small models copy a pattern as it stands");
});

test("where the words are clear, Verge finds the way: places, countries, currencies and days", async () => {
  await withCatalogue(async (apis, asked) => {
    const run = async (question: string, places: string[], ...replies: string[]) => {
      asked.length = 0;
      const sent: Message[][] = []; let n = 0;
      const r = await answer(async ({ messages, schema }) => { sent.push(messages); const p = (schema as any).properties; return p.places ? JSON.stringify({ places }) : plainly(replies[n++] ?? say("?"), schema); }, apis, question, { now: newYear });
      return { r, sent, asked: [...asked], last: sent.at(-1)!.at(-1)!.content };
    };
    const tomorrow = await run("What will the highest temperature in Tivat be tomorrow?", ["Tivat, Montenegro"], say("14.4 °C"));
    assert.deepEqual([tomorrow.r.text, tomorrow.sent.length, tomorrow.asked.length], ["14.4 °C", 2, 2]);
    assert.match(tomorrow.asked[1], /latitude=42\.43&longitude=18\.7&/);
    // Only the day that the question is about is shown, and no menu of actions: LFM3 1.7B had the whole week, and asked back which day is tomorrow.
    assert.match(tomorrow.last, /tomorrow is 2027-01-02\.[\s\S]*For Tivat, Montenegro, from Weather forecast:\n<<<\n\{"record":\{"time":"2027-01-02","temperature_2m_max":14\.4,"precipitation_sum":16\.6\}\}\n>>>/);
    assert.ok(tomorrow.last.length < 1000 && !tomorrow.last.includes("compute"));
    const two = await run("Gdje će sjutra biti toplije, u Tivtu ili Oslu, i kolika je temperatura?", ["Tivat", "Oslo"], say("U Tivtu, 14,4."));
    assert.deepEqual(two.asked.filter((a) => a.startsWith("/v1/forecast")).map((a) => new URL(a, "http://x").searchParams.get("latitude")), ["42.43", "59.91"]);
    // Two places, and a question about which of them: Verge works out each, and says which is first. The values that were asked for stand there too.
    const best = await run("Compare the next seven days in Tivat and Oslo. Return the daily maximum temperature for each city. Which city has the highest average maximum temperature?", ["Tivat", "Oslo"], say("Both are 12.56."));
    assert.match(best.last, /- Tivat, Montenegro: the average of temperature_2m_max, over all 7 records: 12\.56\n- Oslo, Norway: the average of[^\n]*12\.56\n- So the most: Tivat, Montenegro and Oslo, Norway, with 12\.56[\s\S]*The values themselves[\s\S]*For Oslo, Norway: \{/);
    // There are many towns called Paris.
    assert.match((await run("Will it rain in Paris, France?", ["Paris, France"], say("13.5"))).asked[1], /latitude=48\.85/);
    const people = await run("Koliko stanovnika ima Crna Gora?", ["Montenegro"], say("602025"));
    assert.deepEqual([people.r.text, people.r.unconfirmed], ["602025", []]);
    assert.match(people.asked[0], /country\/ME\/indicator\/SP\.POP\.TOTL/);
    assert.match(people.last, /"date":"2025","value":602025/); // the newest year has no figure yet
    const usd = await run("Koliko dolara vrijedi 1 euro?", [], say("1,0605"));
    assert.deepEqual([usd.asked, usd.sent.length, usd.r.text], [["/v2/rates?base=EUR"], 1, "1,0605"]);
    assert.ok(usd.last.includes('"quote":"USD"') && !usd.last.includes("CHF"));
    assert.match((await run("How many dollars was 1 euro on 3 March 2020?", [], say("1.0605"))).asked[0], /date=2020-03-03/);
    // Nobody knows the rate of a day to come, and a small model does not notice.
    for (const q of ["How many US dollars will 1 euro be on 1 June next year?", "Koliko će dolara vrijediti euro 1. juna sljedeće godine?"]) assert.match((await run(q, [], say("It cannot be known."))).last, /about 2028-06-01\. This data ends on 2027-01-02, so it does not hold the answer/, q);
    assert.ok(!usd.last.includes("do not hold"));
    // Counted by Verge although the list is short.
    const rain = await run("On how many days is more than 1 mm of rain forecast for Tivat?", ["Tivat"], '{"field":"precipitation_sum"}', say("On 4 days."));
    assert.deepEqual([rain.r.text, rain.r.steps.at(-1)!.computed, JSON.parse(rain.r.steps.at(-1)!.result).result], ["On 4 days.", true, 4]);
    // No place in the question, or one that is not found: the model goes on as before.
    for (const places of [[], ["Nigdjezemska"]]) assert.equal((await run("Hoće li sjutra padati kiša?", places, say("Ne znam."))).asked.some((a) => a.startsWith("/v1/forecast")), false);
  });
});

test("coordinates and days that come from nowhere are not sent", async () => {
  await withCatalogue(async (apis, asked) => {
    const ask = async (question: string, ...replies: string[]) => { asked.length = 0; const s = scripted(...replies); const r = await answer(s.model, apis.slice(0, 6), question, { now: newYear, history: [{ question: "Zdravo", answer: "Zdravo" }] }); return { r, s, asked: [...asked] }; };
    // 42.73, 17.39 is what LFM3 1.7B believed to be Tivat. It lies in Croatia.
    const wrong = call("/v1/forecast?latitude=42.7358&longitude=17.39&daily=temperature_2m_max&timezone=auto", "Weather forecast");
    const found = call("/v1/search?name=Tivat&count=3&language=en&format=json", "Places"), right = wrong.replace("42.7358", "42.43").replace("17.39", "18.7");
    const t = await ask("A u Tivtu?", wrong, found, right, say("14,4"));
    assert.deepEqual([t.r.text, t.asked.length], ["14,4", 2]);
    assert.match(t.s.asked[1].at(-1)!.content, /^Not sent: these coordinates do not come from a source/);
    const old = await ask("A koliko je danas dolar?", call("/v2/rates?base=EUR&date=2026-01-15", "Exchange rates"), call("/v2/rates?base=EUR", "Exchange rates"), say("1,0605"));
    assert.deepEqual([old.r.text, old.asked], ["1,0605", ["/v2/rates?base=EUR"]]);
  });
});

test("days, countries, and where there is no plan", () => {
  for (const [q, d] of [["on 15 July next year", "2028-07-15"], ["1. juna 2027", "2027-06-01"], ["July 4, 2026", "2026-07-04"], ["2026-02-03", "2026-02-03"], ["31 June 2027", undefined], ["15 July", undefined], ["tomorrow", undefined], ["3. marta ove godine", "2027-03-03"]] as const) assert.equal(dayIn(q, "2027-01-01"), d, q);
  for (const [n, c] of [["Montenegro", "ME"], ["Crna Gora", "ME"], ["Hrvatska", "HR"], ["Njemačka", "DE"], ["Germany", "DE"], ["USA", "US"], ["Japan", "JP"], ["Narnia", undefined], ["Serbia", "RS"], ["United Kingdom", "GB"]] as const) assert.equal(countryCode(n), c, n);
  const plan = (id: string, q: string) => { const c = CATALOG.find((x) => x.id === id)!; return planFor({ name: id, url: c.url, base: new URL(c.url).origin, offers: [] }, q, "2027-01-01"); };
  // Where it is not clear, nothing is assumed.
  for (const [id, q] of [["currency", "How many dollars is 1 pound?"], ["currency", "How many dollars and francs is 1 euro?"], ["currency", "Koliko je dolara vrijedio euro prošle godine?"], ["countries", "Kolika je inflacija i nezaposlenost u Srbiji?"], ["weather", "Koliko je kiše palo prošle sedmice u Baru?"], ["earthquakes", "Koliko je zemljotresa bilo prošle godine?"], ["npm", "Which npm packages check data?"]]) assert.equal(plan(id, q), undefined, `${id}: ${q}`);
  // Each asks for other days, and gets exactly those. Counted over the seven that come without asking, "the next 3 days" would be wrong.
  const at = { name: "Tivat", latitude: 42.43, longitude: 18.7 }, query = (q: string) => Object.fromEntries(new URL(plan("weather", q)!.path(at), "http://x").searchParams);
  assert.deepEqual([query("Kolika je temperatura u Tivtu?").current?.split(",")[0], query("Kolika je temperatura u Tivtu?").daily], ["temperature_2m", undefined]);
  assert.deepEqual([query("What was the average temperature in Zagreb yesterday?").past_days, query("What was the average temperature in Zagreb yesterday?").daily.includes("temperature_2m_mean")], ["1", true]);
  for (const [q, past, next] of [["Koliko je kiše palo prekjuče?", "2", "1"], ["How much rain fell in the past 7 days?", "7", "0"], ["How much rain falls in the next 3 days?", undefined, "3"], ["Hoće li sjutra padati kiša?", undefined, undefined], ["Will it rain in the next 10 days?", undefined, "10"], ["rain on 25 December 2026", "7", "1"]] as const) assert.deepEqual([query(q).past_days, query(q).forecast_days, query(q).current], [past, next, undefined], q);
  assert.match(plan("countries", "What is the GDP of Italy in 2024?")!.path({ name: "Italy", code: "IT" }), /IT\/indicator\/NY\.GDP\.MKTP\.CD/);
  assert.match(plan("countries", "What is the GDP per capita of Italy?")!.path({ name: "Italy", code: "IT" }), /NY\.GDP\.PCAP\.CD/);
  assert.match(plan("earthquakes", "Koliko je zemljotresa bilo danas?")!.path(), /4\.5_day/);
  assert.match(plan("countries", "How did the population of Italy change since 2000?")!.path({ name: "Italy", code: "IT" }), /\/IT\/.*per_page=70/);
});
