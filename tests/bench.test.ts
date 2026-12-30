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
