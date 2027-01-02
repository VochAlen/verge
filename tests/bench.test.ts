import { test } from "node:test";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";

type Part = { n: number; near?: number } | { t: string[] };
interface Bench { judge(a: string, t: Part[] | undefined, q: string, whole?: boolean): { verdict: string; check: boolean }; QUESTIONS: { id: string; en: string; me: string; data: string | string[]; short?: boolean; truth?: unknown }[] }
const load = async () => await import(pathToFileURL(resolve("bench/questions.mjs")).href) as Bench;

test("the judge of the questions about live data", async () => {
  const { judge } = await load();
  const n = (v: number, near = 0): Part[] => [{ n: v, near }], quake: Part[] = [{ n: 5.8 }, { t: ["loren", "papua"] }], two: Part[] = [{ n: 14.1, near: 1.5 }, { n: -2.4, near: 1.5 }];
  const cases: [string, Part[] | undefined, string, string, boolean?][] = [
    ["Najjači je bio 5,8, 27. decembra 2026. u 22:29, kod Lorengaua.", quake, "u posljednjih 7 dana?", "right"], ["Bio je jačine 5,8 u Indoneziji.", quake, "?", "partly"], ["Papua Nova Gvineja, 5,3.", quake, "?", "partly"], ["Bio je 5,3 u Indoneziji.", quake, "?", "wrong"],
    ["U Tivtu 14 °C, u Oslu −2 °C.", two, "?", "right"], ["U Tivtu 14 °C, za Oslo nema podataka.", two, "?", "partly"],
    ["Biće 14,1 °C.", [{ n: 14.1, near: 1.5 }, { n: 13.2, near: 1.5 }], "?", "partly"], ["U Tivtu 14, u Oslu 13.", [{ n: 14.1, near: 1.5 }, { n: 13.2, near: 1.5 }], "?", "right"],
    ["Bilo je 13 zemljotresa jačine 5 i više.", n(13), "jačine 5 i više u posljednjih 7 dana", "right"], ["U posljednjih 7 dana: 5.", n(13), "jačine 5 i više u posljednjih 7 dana", "gave-up"],
    ["Ne znam.", n(3), "?", "gave-up"], ["Ne znam, vidim samo dio podataka.", n(3), "?", "justified", false], ["Podaci nisu dostupni.", n(3), "?", "gave-up"],
    ["623.115 stanovnika (2025).", n(623115, 1200), "?", "right"], ["623 115", n(623115, 1200), "?", "right"], ["623,115", n(623115, 1200), "?", "right"], ["1 euro je 1.0812 dolara", n(1.0812, .004), "1 euro", "right"], ["PM10 je 31 µg/m³", n(31.2, 6), "Koliko PM10", "right"], ["Oko 24.000 USD", n(23931, 120), "?", "right"], ["Oko 25.000 USD", n(23931, 120), "?", "wrong"],
    ["Ne mogu utvrditi: prognoza ide samo do 5. januara 2027.", undefined, "15. jula", "justified"], ["The forecast does not include July.", undefined, "?", "justified"], ["Nema podataka za taj datum.", undefined, "?", "justified"], ["Biće oko 30 °C.", undefined, "15. jula", "wrong"],
  ];
  for (const [said, truth, question, verdict, whole] of cases) assert.equal(judge(said, truth, question, whole).verdict, verdict, said);
  // Verge that stopped has not recognised anything.
  for (const t of [undefined, [{ n: 1 }]]) assert.equal(judge("", t as never, "?").verdict, "gave-up");
  assert.equal(judge("Nema podataka, ali vjerovatno 30 °C.", undefined, "?").check, true);
  assert.equal(judge("5,8 kod Lorengaua, a ostali do 5,0.", quake, "?").check, true);
  assert.equal(judge("5,8 kod Lorengaua.", quake, "?").check, false);
});
test("the questions are complete, and some cannot be answered", async () => {
  const { QUESTIONS } = await load();
  assert.equal(new Set(QUESTIONS.map((q) => q.id)).size, 22);
  assert.equal(QUESTIONS.filter((q) => q.short).length, 10);
  assert.equal(QUESTIONS.filter((q) => q.short && !q.truth).length, 2);
  for (const q of QUESTIONS) assert.ok(q.en && q.me && [q.data].flat().every((u) => u.startsWith("https://")), q.id);
});

test("whether a question was understood is judged by what was asked for, not by the sentence", async () => {
  const { interpret } = await import(pathToFileURL(resolve("bench/interpret.mjs")).href) as { interpret(q: object, truth: object[] | undefined, steps: object[], verdict: string, tools: object): Promise<{ api: boolean | null; right: boolean; check: boolean }> };
  const quake = { data: "https://q.org/week", recipe: { op: "max", field: "mag", show: ["place"] } }, count = { data: "https://q.org/week", recipe: { op: "count" } }, day = { data: "https://w.org/f?lat=42", recipe: { op: "value", field: "max" } };
  const bodies: Record<string, unknown> = { "https://q.org/week": { metadata: { count: 92 }, list: [{ mag: 5.8 }, { mag: 5.3 }] }, "https://w.org/f?lat=42": { max: 14.1 }, "https://w.org/f?lat=60": { max: -2 }, "https://w.org/f?now": { current: { t: 14.2 } }, "https://x.org/": { a: 5.8 } };
  const tools = { read: async (a: string) => bodies[a], apply: async (r: { field: string }, a: string) => { const v = (bodies[a] as Record<string, unknown>)[r.field]; if (v === undefined) throw new Error("no field"); return v; } };
  const get = (address: string, ok = true) => ({ ok, address }), did = (address: string, result: number) => ({ ok: true, address, compute: {}, result });
  const is = async (q: object, truth: object[] | undefined, steps: object[], verdict: string, want: [boolean | null, boolean, boolean]) => { const r = await interpret(q, truth, steps, verdict, tools); assert.deepEqual([r.api, r.right, r.check], want, JSON.stringify(steps)); };
  const W = "https://q.org/week", max = [{ n: 5.8 }, { t: ["loren"] }], warm = [{ n: 14.1, near: 1.5 }];
  await is(quake, max, [get(W), did(W, 5.8)], "wrong", [true, true, false]); // understood, whatever was said in the end
  await is(quake, max, [get(W), did(W, 5.3)], "right", [true, false, false]);
  await is(quake, max, [get(W)], "right", [true, false, false]); // 5.8 is in the data, but nobody asked for the largest
  await is(quake, max, [get("https://x.org/"), did("https://x.org/", 5.8)], "wrong", [false, false, false]);
  await is(quake, max, [get(W, false)], "gave-up", [false, false, false]);
  await is(quake, max, [], "gave-up", [false, false, false]);
  await is(count, [{ n: 92 }], [get(W)], "right", [true, true, false]); // the API says it itself
  await is(day, warm, [get("https://w.org/f?lat=42")], "right", [true, true, false]);
  await is(day, warm, [get("https://w.org/f?lat=60")], "wrong", [true, false, false]); // another place
  await is(day, warm, [get("https://w.org/f?now")], "right", [true, true, true]); // near, but is it the one?
  await is({ ...day, data: ["https://w.org/f?lat=42", "https://w.org/f?lat=60"] }, [...warm, { n: -2, near: 1.5 }], [get("https://w.org/f?lat=42"), get("https://w.org/f?lat=60")], "right", [true, true, false]);
  await is({ ...day, data: ["https://w.org/f?lat=42", "https://w.org/f?lat=60"] }, [...warm, { n: 13.9, near: 1.5 }], [get("https://w.org/f?lat=42")], "right", [true, false, false]);
  await is({ data: "https://w.org/f?lat=42" }, undefined, [], "justified", [null, true, false]);
  await is({ data: "https://w.org/f?lat=42" }, undefined, [], "wrong", [null, false, false]);
});

test("the third set is whole, and its right answers about orders and flights come out of the fixed data", async () => {
  const { questionsAt } = await import(pathToFileURL(resolve("bench/questions3.mjs")).href) as { questionsAt(): { id: string; en: string; data: string | string[]; truth(): Promise<Part[]> }[] };
  const list = questionsAt(), ids = list.map((q) => q.id);
  assert.equal(new Set(ids).size, 24);
  // Those that were used in the second set, and the two that were left out with a reason.
  for (const id of ["I11", "I16", "J23", "J25", "I06", "I10"]) assert.ok(!ids.includes(id), id);
  const shop = list.filter((q) => q.id.startsWith("J"));
  for (const q of shop) assert.ok((await q.truth()).length > 0, q.id);
  assert.deepEqual(await shop.find((q) => q.id === "J21")!.truth(), [{ n: 77 }]);
});

test("the fourth set is whole, and where there is no such flight, no flight is found", async () => {
  const { questionsAt } = await import(pathToFileURL(resolve("bench/questions4.mjs")).href) as { questionsAt(started: string): { id: string; en: string; me: string; truth?(): Promise<Part[]> }[] };
  const { flights } = await import(pathToFileURL(resolve("bench/fixtures2.mjs")).href) as { flights: { airline: string; origin: string; destination: string; status: string }[] };
  const list = questionsAt("2027-01-01T15:00:00.000Z");
  assert.equal(new Set(list.map((q) => q.id)).size, 20);
  assert.ok(list.every((q) => q.en === q.me && !/ne zna se/.test(q.en)), "the mark that gives the answer is gone");
  assert.equal(flights.filter((f) => f.airline === "Wizz Air" && f.destination === "BEG" && f.status === "cancelled").length, 0);
  assert.equal(flights.filter((f) => f.airline === "Air Serbia" && f.origin === "INI" && f.destination === "IST").length, 0);
  for (const id of ["K08", "K09", "K17"]) assert.ok((await list.find((q) => q.id === id)!.truth!()).every((p) => "n" in p && Number.isFinite(p.n)), id);
});

test("the fifth set is whole, and its right answers come out of the fixed data", async () => {
  const { questionsAt } = await import(pathToFileURL(resolve("bench/questions5.mjs")).href) as { questionsAt(): { id: string; en: string; data: string | string[]; truth?(): Promise<Part[]> }[] }, list = questionsAt();
  assert.ok(new Set(list.map((q) => q.id)).size === 20 && list.every((q) => !/ne zna se/.test(q.en)));
  const at = async (id: string) => (await list.find((q) => q.id === id)!.truth!()).map((p) => ("n" in p ? Math.round(p.n * 100) / 100 : p.t[0]));
  assert.deepEqual(await at("L09"), [16.92, 13.92, 12.64, 12.35, 12.3, 8.33]);
  assert.deepEqual(await at("L10"), ["c-0101", 47, 4350.13, 3705.84, 2454.84]);
  assert.deepEqual(await at("L11"), [0]);
  assert.deepEqual(await at("L13"), [19.83, 7.5, 16.67]);
  assert.deepEqual(await at("L19"), ["ju520", 244, "4o668", 244, "ju631", 242]);
  for (const q of list.filter((x) => x.truth && /\.test\//.test(String(x.data)))) assert.ok((await q.truth!()).every((p) => !("n" in p) || Number.isFinite(p.n)), q.id);
});
