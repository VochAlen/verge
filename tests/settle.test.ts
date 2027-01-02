import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import type { Model } from "../ai.js";
import { connect } from "../bridge/api.js";
import { answer } from "../bridge/run.js";
import { daysOf, fieldNamed, filterNamed, testsOf } from "../bridge/settle.js";

const today = "2027-01-01"; // a Friday

test("a condition is taken from the words as they say it", () => {
  const cases: [string, string][] = [
    ["magnitude 5 or more", ">=5"], ["jačine 5 i više", ">=5"], ["more than 1 mm of rain", ">1"], ["kiša preko 1,5 mm", ">1.5"], ["između 4,5 i 6", ">=4.5 <=6"], ["ispod 20%", "<20"],
    ["najmanje 3 stepena", ">=3"], ["bar 70%", ">=70"], ["najviše 10 km/h", "<=10"], ["ne više od 5", "<=5"], ["not more than 5", "<=5"], ["not less than 5", ">=5"], ["over 1,000 euros", ">1000"], ["below -5", "<-5"],
    ["above 20 and below 30", ">20 <30"], ["iznad 20 i ispod 30", ">20 <30"], ["vlažnost veću od 20 i temperaturu manju od 10", ">20 | <10"],
    // No conditions.
    ["in the past 7 days", ""], ["from 1 January to 5 January", ""], ["od 1. do 5. januara", ""], ["između 3. i 5. januara", ""], ["at least one", ""],
  ];
  for (const [q, want] of cases) assert.equal(testsOf(q).map((c) => c.tests.map((t) => t.op + t.n).join(" ")).join(" | "), want, q);
});

test("days, fields and names in a question", () => {
  for (const [q, want] of [["Hoće li sjutra kiša?", "2027-01-02"], ["today and tomorrow", "2027-01-01,2027-01-02"], ["the next 7 days, today included", ""], ["ove sedmice", ""], ["u subotu i nedjelju", "2027-01-02,2027-01-03"], ["prekosjutra", "2027-01-03"], ["on Friday", "2027-01-08"], ["15 July next year", "2028-07-15"]]) assert.equal(daysOf(q, today).join(), want, q);
  const fields = ["properties.mag", "properties.time", "properties.felt"];
  assert.equal(fieldNamed("How strong in magnitude?", fields), "properties.mag");
  assert.equal(fieldNamed("How much rain?", ["temperature_2m_max", "precipitation_sum"]), undefined);
  const data = [{ place: "Lorengau, Papua New Guinea", from: "TIV", to: "BEG", status: "paid" }, { place: "Bitung, Indonesia", from: "BEG", to: "TIV", status: "open" }, { place: "Tonga", from: "TIV", to: "ZRH", status: "open" }];
  assert.deepEqual(filterNamed("How many were there in Indonesia?", data), { where: "place contains Indonesia", open: [] });
  assert.deepEqual(filterNamed("How many are paid?", data), { where: "status = paid", open: [] });
  assert.deepEqual(filterNamed("How many are there?", data), { open: [] });
  // In which field, and whether the data calls it so, cannot be told. That is left open, and two values of one field are refused.
  assert.deepEqual([filterNamed("How many flights from TIV?", data), filterNamed("Koliko ih je bilo u Crnoj Gori?", data)], [{ open: ["TIV"] }, { open: ["Crnoj Gori"] }]);
  assert.equal(filterNamed("How many are paid or open?", data), undefined);
});

const orders = [
  ["A", "paid", 100, "EUR"], ["A", "open", 50, "EUR"], ["B", "paid", 900, "RSD"], ["A", "paid", 20, "EUR"], ["C", "cancelled", 300, "RSD"], ["B", "open", 10, "EUR"],
].map(([customer, status, amount, currency], i) => ({ order: `O-${i}`, customer, status, amount, currency, created: `2026-12-${20 + i}T10:00:00Z` }));
const readings = ["A", "B", "C"].flatMap((block, b) => [0, 1, 2, 3].map((i) => ({ blok: block, vrijeme: `2026-12-31T0${i}:00Z`, vlaznost: 15 + b * 3 + i, temperatura: 10 - b + i })));

/** What Verge tells the model, or "loop" where it leaves the way to the model. `choose` stands in for a model that picks from the lists. */
async function told(list: unknown, name: string, question: string, choose: Record<string, string | string[] | null> = {}, about?: string): Promise<string> {
  const s = createServer((_, r) => r.end(JSON.stringify(list))).listen(0, "127.0.0.1");
  await new Promise((r) => s.once("listening", r));
  try {
    const api = await connect({ name, ...(about ? { about } : {}), url: `http://127.0.0.1:${(s.address() as AddressInfo).port}/list` });
    let facts = "loop";
    const model: Model = async ({ messages, schema }) => {
      const p = (schema as { properties: Record<string, { enum?: string[] }> }).properties;
      if (p.do) return '{"do":"cannot","text":"?"}';
      if (p.answer) { facts = /Do not calculate yourself:\n([\s\S]*?)\n\n/.exec(messages[0].content)?.[1] ?? "read"; return JSON.stringify({ answer: [...facts.matchAll(/records: (-?[\d.]+)/g)].map((m) => m[1]).join(" "), found: true }); }
      return JSON.stringify(Object.fromEntries(Object.keys(p).map((k) => [k, choose[k] ?? null])));
    };
    await answer(model, [api], question, { now: "Fri Jan 01 2027 10:00:00 GMT+0100" });
    return facts;
  } finally { s.close(); }
}
const figures = (facts: string) => (/^(loop|read)$/.test(facts) ? facts : [...facts.matchAll(/records: (-?[\d.]+)/g)].map((m) => m[1]).join(" "));

test("Verge works it out, and the model only chooses a field and says the result", async () => {
  const grove: [string, string, Record<string, string>?][] = [
    ["Koliko puta je u bloku B vlažnost bila ispod 20?", "2"], ["Koliko je puta vlažnost u bloku B bila 20 ili više?", "2"], ["Kolika je prosječna vlažnost u bloku C?", "22.5"],
    ["Koja je najviša temperatura u bloku A?", "13"], ["Koliko ima mjerenja?", "12"], ["Za svaki blok izračunaj koliko je puta vlažnost bila ispod 20%", "4 2 0"],
    ["Koji blok ima najnižu prosječnu vlažnost?", "16.5 19.5 22.5"], ["Koliko mjerenja ima vlažnost veću od 20 i temperaturu manju od 12?", "4", { condition_1: "vlaznost" }],
  ];
  for (const [q, want, choose] of grove) assert.equal(figures(await told(readings, "mjerenja", q, choose)), want, q);
  assert.match(await told(readings, "mjerenja", "Koji blok ima najnižu prosječnu vlažnost?"), /So the least: A, with 16\.5$/);
  const shop: [string, string, Record<string, string | string[]>?][] = [
    ["How many orders are paid?", "3"], ["How many orders are above 40 EUR?", "2"], ["How many orders for each status?", "3 2 1"], ["Which customer placed the most orders?", "3 2 1", { op: "count" }],
    // Dinars and euros are never added up, and never compared.
    ["What is the total amount of all orders?", "180 1200"], ["What is the largest order?", "100 900", { field: "amount" }],
    // What the words leave open, the model may say, but only with a value that the data has.
    ["Koliko je narudžbi plaćeno?", "3"], ["Koliko je narudžbi izmireno?", "loop"], ["Koliko je orders izmireno?", "3", { meant_1: "status = paid" }], ["Koliko je orders izmireno?", "loop", { meant_1: "status = izmireno" }], ["Koliko je orders izmireno?", "loop", { meant_1: "none of these" }], ["Koliko je orders izmireno?", "loop"],
  ];
  for (const [q, want, choose] of shop) assert.equal(figures(await told(orders, "Orders", q, choose)), want, q);
});

const flights = [["TIV", "BEG", 0], ["TIV", "VIE", 20], ["BEG", "TIV", 95], ["TIV", "BEG", -5], ["TIV", "VIE", null], ["ZRH", "TIV", 15], ["TIV", "BEG", 40]].map(([from, to, late], i) => ({ flight: `F${i}`, airline: i % 2 ? "Air Serbia" : "Air Montenegro", origin: from, destination: to, status: late === null ? "cancelled" : "landed", scheduled_departure: `2025-0${3 + (i % 2)}-10T10:00:00Z`, actual_departure: late === null ? null : new Date(Date.parse(`2025-0${3 + (i % 2)}-10T10:00:00Z`) + Number(late) * 60_000).toISOString(), scheduled_arrival: `2025-0${3 + (i % 2)}-10T12:00:00Z` }));

test("delays, dates, lists, the first few, and names that the data writes in another way", async () => {
  const rule = "A flight is delayed when it left 15 minutes or more after the planned time.";
  const cases: [string, string | RegExp, Record<string, string | string[]>?, string?][] = [
    // In the data Tivat is TIV. The model chooses it from the values that there are.
    ["How many flights departed from Tivat?", "4"], ["How many flights from Tivat are there?", "5"], ["How many flights departed from Tivat in March 2025?", "2", { meant_1: "origin = TIV" }],
    // 0, 20, -5 and 40 minutes: the cancelled one has no delay, and is not a zero.
    ["What was the average departure delay for flights from Tivat?", "13.75", { meant_1: "origin = TIV" }],
    ["How many flights were delayed?", "4", {}, rule], ["How many flights were delayed?", "loop"], // from when on, nobody said
    ["Find the 2 longest delayed flights", /the first 2 by actual_departure - scheduled_departure[\s\S]*: 95\n[\s\S]*"flight":"F2"[\s\S]*"flight":"F6"/, {}, rule],
    ["Which airline had the most delayed flights in March 2025?", /So the most: Air Montenegro, with 2/, { date: "scheduled_departure" }, rule],
    ["How many flights were there in March 2025?", "4"],
    ["Compare the number of flights of the airlines", "4 3"], ["Find all cancelled flights", /: 1\n {2}The record: \{"flight":"F4"/],
    ["Which destination received the most flights from Tivat?", /So the most: BEG, with 3/, { op: "count", meant_1: "origin = TIV" }],
    ["How many flights did Air Serbia have?", "3"], ["How many flights from Tivat to Belgrade?", "3", { meant_1: "origin = TIV", meant_2: "destination = BEG" }], ["How many flights from Tivat to Belgrade?", "3"],
  ];
  for (const [q, want, choose, about] of cases) {
    const facts = await told(flights, "Flights", q, choose, about);
    if (typeof want === "string") assert.equal(figures(facts), want, q); else assert.match(facts, want, q);
  }
});

test("where a word was not understood, nothing is calculated: a wrong count looks like a right one", async () => {
  for (const q of ["How many orders are not settled?", "How many orders are paid or open?", "How many orders are unpaid?", "How many orders have more than two items?", "How many orders were there last week?", "How many customers are there?", "What is the average amount without cancelled ones?", "How many orders came from Greece?", "Which are the 2 largest orders in total?", "How many orders did customer 7 place?"]) assert.equal(await told(orders, "Orders", q), "loop", q);
});

test("invented figures next to a right one do not get through", async () => {
  const s = createServer((_, r) => r.end(JSON.stringify(readings))).listen(0, "127.0.0.1");
  await new Promise((r) => s.once("listening", r));
  try {
    const api = await connect({ name: "mjerenja", url: `http://127.0.0.1:${(s.address() as AddressInfo).port}/list` }), ask = "Koliko puta je u bloku B vlažnost bila ispod 20?", sent: string[] = [];
    // LFM3 1.7B was told "4 days", and wrote the rain of seven days out of its head.
    const made = await answer(async ({ messages }) => { sent.push(messages[0].content); return '{"answer":"Bilo je 2 puta: 3,7 i 8,8."}'; }, [api], ask, { lang: "me" });
    assert.deepEqual([made.text, made.unconfirmed, sent.length], ["2", [], 2]);
    assert.match(sent[0], /Those records: \[\{"blok":"B".*"vlaznost":18/);
    assert.match(sent[1], /These numbers do not stand above: 3,7, 8,8/);
    // It also repeated a part of the form.
    assert.equal((await answer(async () => '{"answer":"Bilo je 2 puta; found: false"}', [api], ask, { lang: "me" })).text, "Bilo je 2 puta.");
  } finally { s.close(); }
});

test("it says by which date it counted, and how many records went into an average", async () => {
  const real = globalThis.fetch; let sheets = "";
  const rows = [["2025-06-30", "2025-07-01"], ["2025-07-02", "2025-07-02"], ["2025-07-31", null], ["2025-08-03", "2025-08-03"]].map(([s, a], i) => ({ flight: `F${i}`, scheduled_departure: `${s}T10:00:00Z`, actual_departure: a && `${a}T10:${20 + i}:00Z` }));
  globalThis.fetch = (async () => new Response(JSON.stringify(rows))) as typeof fetch;
  try {
    const api = await connect({ name: "Flights", url: "http://flights.test/flights" });
    const ask = (q: string, date: string, answer_: string) => answer(async ({ schema, messages }) => { const p = (schema as { properties: object }).properties; if ("answer" in p) sheets += messages.at(-1)!.content; return JSON.stringify("date" in p ? { date } : "answer" in p ? { answer: answer_ } : { do: "cannot", text: "?" }); }, [api], q, { lang: "me", now: "Fri Jan 01 2027 10:00:00 GMT+0100" });
    assert.equal((await ask("How many flights were there in July 2025?", "scheduled_departure", "There were 2.")).text, "There were 2. (By the date: planned departure.)");
    assert.equal((await ask("Koliko je letova bilo u julu 2025?", "actual_departure", "Bila su 2 leta")).text, "Bila su 2 leta. (Po datumu: planirani polazak.)");
    await ask("What is the average departure delay?", "", "x");
    assert.match(sheets, /the average of actual_departure - scheduled_departure \(in minutes\), from 3 of 4 records: /);
  } finally { globalThis.fetch = real; }
});

test("a question in our language about data in English", async () => {
  const { FIXTURES } = await import(new URL("../../bench/fixtures2.mjs", import.meta.url).href) as { FIXTURES: Record<string, { orders?: unknown[]; flights?: unknown[] }> }, real = globalThis.fetch;
  type Row = Record<string, string> & { amount: number };
  const rows = (u: string, k: "orders" | "flights") => (FIXTURES[u][k] ?? FIXTURES[u]) as Row[], o = rows("http://orders.test/orders", "orders"), l = rows("http://flights.test/flights", "flights"), n = (a: Row[], f: (x: Row) => boolean) => String(a.filter(f).length);
  globalThis.fetch = (async (u: unknown) => new Response(JSON.stringify(FIXTURES[String(u)]))) as typeof fetch;
  try {
    const apis = [await connect({ name: "Orders", url: "http://orders.test/orders" }), await connect({ name: "Flights", url: "http://flights.test/flights", about: "A departure is delayed when it leaves 15 minutes or more after the plan." })];
    for (const [q, want] of [
      ["Koliko je narudžbi otkazano?", n(o, (x) => x.status === "cancelled")], ["Koliko je plaćenih narudžbi?", n(o, (x) => x.status === "paid")], ["Koliko narudžbi nije plaćeno?", n(o, (x) => x.status !== "paid")], ["Koliko je narudžbi iz Njemačke?", n(o, (x) => x.country === "Germany")], ["Nađi sve otkazane narudžbe iz Crne Gore.", "20"],
      ["Kolika je ukupna vrijednost isporučenih narudžbi u EUR?", String(Math.round(o.filter((x) => x.status === "delivered" && x.currency === "EUR").reduce((a, x) => a + x.amount, 0) * 100) / 100)], ["Koliko je letova otkazano?", n(l, (x) => x.status === "cancelled")], ["Koliko je letova otkazala Air Serbia?", n(l, (x) => x.status === "cancelled" && x.airline === "Air Serbia")],
      ["Koliko je letova poletjelo u julu 2025?", n(l, (x) => String(x.actual_departure).startsWith("2025-07"))], ["Koja avio-kompanija ima najviše otkazanih letova?", "16 11 7"], ["Nađi 5 letova sa najvećim kašnjenjem", "244"], ["U kom gradu ima najviše narudžbi?", "loop"],
    ]) {
      let sheet = "";
      const r = await answer(async ({ schema, messages }) => { const p = (schema as { properties: object }).properties; if (!("answer" in p)) return '{"do":"cannot","text":"loop"}'; sheet = messages.at(-1)!.content; return '{"answer":"x","found":true}'; }, apis, q, { lang: "me", now: "Fri Jan 01 2027 10:00:00 GMT+0100" });
      assert.equal(r.text === "loop" ? "loop" : [...sheet.matchAll(/records: (-?[\d.]+)/g)].map((m) => m[1]).join(" "), want, q);
    }
  } finally { globalThis.fetch = real; }
});
