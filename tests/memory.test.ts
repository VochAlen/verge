import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Model } from "../ai.js";
import { type Api, connect } from "../bridge/api.js";
import { CATALOG } from "../bridge/catalog.js";
import { Memory, formOf, templateOf, withSlots } from "../bridge/memory.js";
import { type Reply, answer } from "../bridge/run.js";

const PLACES: Record<string, [string, string, number, number]> = { Tivat: ["Montenegro", "ME", 42.43, 18.7], Bar: ["Montenegro", "ME", 42.09, 19.1], Oslo: ["Norway", "NO", 59.91, 10.75], Podgorica: ["Montenegro", "ME", 42.44, 19.26], Kotor: ["Montenegro", "ME", 42.42, 18.77], Tirana: ["Albania", "AL", 41.33, 19.82] };
const FORMS: [RegExp, string][] = [[/Tiv(?:at|ta|tu)/, "Tivat"], [/Bar[au]?(?!\p{L})/u, "Bar"], [/Osl[oau]/, "Oslo"], [/Podgoric[aeiu]/, "Podgorica"], [/Kotor[au]?/, "Kotor"], [/Tiran[aeiu]/, "Tirana"]];
const COUNTRIES: [RegExp, string][] = [[/Montenegro|Crn[aeu] Gor[aeu]/, "Montenegro"], [/Croatia|Hrvatsk\p{L}+/u, "Croatia"], [/Serbia|Srbij\p{L}+/u, "Serbia"], [/Italy|Itali\p{L}+/u, "Italy"]];
let shift = 0, extra: object[] = [];
const grove = () => [...["A", "B", "C"].flatMap((blok, b) => [0, 1, 2, 3].map((i) => ({ blok, vlaznost: 15 + b * 3 + i + shift, temperatura: 10 - b + i, padavine: i }))), ...extra];

/** Real shapes, made-up figures that depend on the place, so that a mixed-up place shows at once. */
async function world<T>(work: (apis: Api[], fetched: string[]) => Promise<T>): Promise<T> {
  const fetched: string[] = [], real = globalThis.fetch;
  globalThis.fetch = (async (input: unknown) => {
    const u = new URL(String(input)), json = (x: unknown) => new Response(JSON.stringify(x));
    fetched.push(u.pathname + u.search);
    if (u.host === "grove.test") return json(grove());
    if (u.host.startsWith("geocoding")) { const n = u.searchParams.get("name")!, p = PLACES[n]; return json(p ? { results: [{ name: n, country: p[0], country_code: p[1], latitude: p[2], longitude: p[3], elevation: Math.round(p[2] * 10) }] } : {}); }
    if (u.host.startsWith("api.open-meteo")) {
      const at = Number(u.searchParams.get("latitude")) + shift, days = Number(u.searchParams.get("forecast_days") ?? 7), past = Number(u.searchParams.get("past_days") ?? 0), t = Array.from({ length: days + past }, (_, i) => new Date(Date.parse("2027-01-01") + (i - past) * 86_400_000).toISOString().slice(0, 10));
      return json({ ...(u.searchParams.get("current") ? { current_units: { temperature_2m: "°C" }, current: { time: "2027-01-01T10:00", temperature_2m: Math.round(at * 10) / 10, precipitation: 0, wind_speed_10m: 7 } } : {}), ...(u.searchParams.get("daily") ? { daily_units: { temperature_2m_max: "°C" }, daily: { time: t, ...Object.fromEntries(u.searchParams.get("daily")!.split(",").map((f, k) => [f, t.map((_, i) => Math.round((at + k * 100 + i * 3) * 10) / 10)])) } } : {}) });
    }
    if (u.host.startsWith("api.frankfurter")) return json([["CHF", 0.93], ["GBP", 0.87], ["USD", 1.0605]].map(([quote, rate]) => ({ date: u.searchParams.get("date") ?? "2027-01-02", base: "EUR", quote, rate: Number(rate) + shift })));
    if (u.host.startsWith("api.worldbank")) { const [, , , c, , ind] = u.pathname.split("/"); return json([{ total: 3 }, [2025, 2024, 2023].map((y) => ({ indicator: { id: ind, value: ind }, country: { id: c, value: c }, date: String(y), value: c.charCodeAt(0) * 100_000 + y }))]); }
    if (u.host.startsWith("earthquake")) return json({ features: [4.6, 5.1, 6, 5.5].map((mag, i) => ({ properties: { mag: mag + shift, place: `${i} km from Nowhere, ${i % 2 ? "Chile" : "Indonesia"}`, time: Date.parse("2026-12-31T02:17Z") } })) });
    return json({ items: [] });
  }) as typeof fetch;
  try { return await work([...await Promise.all(CATALOG.map((c) => connect({ name: c.name.en, url: c.url, about: c.about }))), await connect({ name: "Maslinjak", url: "http://grove.test/mjerenja" })], fetched); } finally { globalThis.fetch = real; shift = 0; extra = []; }
}
/** A model that always decides rightly, and counts how often it was asked. */
const good = () => {
  const seen: string[] = [];
  const model: Model = async ({ messages, schema }) => {
    const p = (schema as { properties: Record<string, { enum?: string[] }> }).properties, l = messages.at(-1)!.content, q = /Question: ([^\n]*)/.exec(l)?.[1] ?? "";
    seen.push(Object.keys(p)[0]);
    const find = (list: [RegExp, string][]) => list.map(([r, n]) => [r.exec(q)?.index ?? -1, n] as const).filter(([i]) => i >= 0).sort(([a], [b]) => a - b).map(([, n]) => n);
    if (p.places) return JSON.stringify({ places: /^Which countries/.test(l) ? find(COUNTRIES) : find(FORMS) });
    if (p.apis) return '{"apis":["Places"]}';
    if (p.do) return '{"do":"cannot","text":"Ne znam."}';
    if (p.answer && /does not hold the answer/.test(l)) return '{"answer":"To se ne može znati.","found":false}';
    if (p.answer) return JSON.stringify({ answer: ([...l.matchAll(/records: (-?[\d.]+)/g)].map((m) => m[1]).join(" i ")) || [...l.matchAll(new RegExp(`"(?:${/najniž/.test(q) ? "temperature_2m_min" : /rain/.test(q) ? "temperature_2m_max|precipitation_sum" : "temperature_2m_max"}|temperature_2m|rate|value|elevation)":(-?[\\d.]+)`, "g"))].map((m) => m[1]).join(" i "), found: true });
    return JSON.stringify(Object.fromEntries(Object.entries(p).map(([k, v]) => [k, v.enum?.find((x) => (/vla/i.test(q) ? x === "vlaznost" : /rain|kiš/.test(q) ? /precipitation_sum/.test(x) : /temperatur/.test(x))) ?? v.enum?.[0] ?? null])));
  };
  return { model, seen };
};
const now = "Fri Jan 01 2027 10:00:00 GMT+0100";
/** What was read and worked out, without the sentence. */
const facts = (r: Reply) => r.steps.filter((s) => !/geocoding/.test(s.address) || r.steps.length === 1).map((s) => [s.address, s.asked, s.result]);

test("what makes two questions the same, and what does not", () => {
  const same = (a: string, b: string) => assert.equal(templateOf(a), templateOf(b), `${a} | ${b}`), other = (a: string, b: string) => assert.notEqual(templateOf(a), templateOf(b), `${a} | ${b}`);
  same("Kakvo je vrijeme danas?", "kakvo je  vrijeme sjutra"); same("magnitude 5 or more", "Magnitude 4.5 or more?"); same("in January 2025", "in March 2024");
  other("najviša temperatura u Tivtu", "najniža temperatura u Tivtu"); other("više od 20", "manje od 20"); other("Hoće li padati kiša?", "Hoće li padati snijeg?"); other("u Tivtu", "u Baru"); other("Koliko je plaćeno?", "Koliko nije plaćeno?");
  assert.deepEqual([formOf("Hoće li u Tivtu padati kiša?", "Tivat"), formOf("Je li u Beču hladno?", "Vienna"), formOf("bar 70% u Baru", "Bar"), formOf("Koliko ljudi živi u Crnoj Gori?", "Crna Gora"), formOf("Tivat ili Tivta?", "Tivat")], ["Tivtu", "Beču", "Baru", "Crnoj Gori", undefined]);
  assert.deepEqual(withSlots("U Tivtu i Baru", { Tivtu: "Tivat" }), { text: "U {place} i Baru", places: ["Tivat"] });
});

test("about a hundred questions: a remembered way reads and works out exactly what a new one does", async () => {
  const inPlace = ["Tivtu", "Baru", "Podgorici", "Kotoru", "Oslu"], asked: string[] = [];
  for (const p of inPlace) for (const q of ["Kolika će biti najviša temperatura sjutra u @?", "Kolika će biti najviša temperatura danas u @?", "Kolika je temperatura u @?", "Koliko dana će u narednih 5 dana u @ temperatura biti iznad 43 stepena?", "Koliko dana će u narednih 7 dana u @ temperatura biti iznad 45 stepeni?", "Kolika će biti najniža temperatura sjutra u @?"]) asked.push(q.replace("@", p));
  for (const [a, b] of [["Tivtu", "Oslu"], ["Oslu", "Tivtu"], ["Baru", "Kotoru"]]) asked.push(`Gdje će sjutra biti toplije, u ${a} ili ${b}?`, `Kolika će biti najviša temperatura sjutra u ${a}, a kolika u ${b}?`);
  for (const p of ["Tivat", "Bar", "Tirana"]) asked.push(`What will the highest temperature in ${p} be tomorrow?`, `What is the temperature in ${p}?`, `How many metres above the sea does ${p} lie?`, `Will it rain tomorrow in ${p}, and how high is the temperature?`);
  for (const c of ["Montenegro", "Croatia", "Serbia", "Italy"]) asked.push(`What is the population of ${c}?`, `What was the population of ${c} in 2024?`, `What is the GDP of ${c}?`);
  asked.push("How many US dollars is 1 euro today?", "How many Swiss francs is 1 euro today?", "Koliko funti vrijedi 1 euro?", "How many US dollars will 1 euro be on 1 June next year?", "What will the highest temperature in Tivat be on 15 July next year?");
  for (const n of ["5", "5.5", "4.8"]) asked.push(`How many earthquakes of magnitude ${n} or more were there in the past 7 days?`, `How many earthquakes stronger than ${n} were there in the past 7 days?`, `How many earthquakes of magnitude ${n} or more were there in Chile in the past 7 days?`);
  asked.push("What was the strongest earthquake in the past 7 days?", "What was the weakest earthquake in the past 7 days?");
  for (const b of ["A", "B", "C"]) asked.push(`Maslinjak: kolika je prosječna vlažnost u bloku ${b}?`, `Maslinjak: koliko je puta vlažnost u bloku ${b} bila ispod 18?`, `Maslinjak: koliko je puta vlažnost u bloku ${b} bila iznad 18?`, `Maslinjak: kolika je najviša temperatura u bloku ${b}?`);
  asked.push("Maslinjak: koji blok ima najnižu prosječnu vlažnost?", "Maslinjak: koji blok ima najvišu prosječnu vlažnost?", "Maslinjak: za svaki blok koliko je puta vlažnost bila ispod 18?");
  assert.ok(asked.length >= 90, String(asked.length));
  await world(async (apis) => {
    const memory = new Memory().use("m"), one = good(), two = good();
    let first = 0, later = 0, plain = 0;
    for (const round of [1, 2, 3]) {
      if (round === 3) shift = 1; // other figures: the way may be old, and the answer must not be
      for (const q of asked) {
        const fresh = await answer(two.model, apis, q, { now, lang: "me" }), before = one.seen.length, got = await answer(one.model, apis, q, { now, lang: "me", memory });
        assert.deepEqual(facts(got), facts(fresh), `${round}: ${q}`);
        assert.deepEqual([got.unconfirmed, got.from], [[], fresh.from], q);
        if (round === 1) first += one.seen.length - before; else later += one.seen.length - before;
        if (got.withoutAi) { plain++; for (const s of fresh.text.split(" i ")) { const n = Number(s); if (!Number.isNaN(n) && got.from === "api") assert.ok([String(Math.round(n * 100) / 100), n.toLocaleString("de-DE", { maximumFractionDigits: 2 }), n.toLocaleString("en-US", { maximumFractionDigits: 2 }), n.toLocaleString("de-DE", { maximumFractionDigits: 4 }), n.toLocaleString("en-US", { maximumFractionDigits: 4 })].some((t) => got.text.includes(t)), `${q}\n${fresh.text}\n${got.text}`); } }
      }
    }
    assert.equal(later, 0, "asked again, nothing costs a call");
    assert.ok(first < asked.length * 1.3, `${first} calls for ${asked.length} questions`); // many need none even the first time: only the place or the block is new
    assert.ok(plain >= asked.length * 2);
  });
});

test("it asks again when it should: another place beside it, other fields, another model, too long ago, and when told to", async () => {
  await world(async (apis, fetched) => {
    let time = Date.parse("2027-01-01");
    const memory = new Memory(undefined, "small", () => new Date(time)), g = good(), ask = async (q: string, options = {}) => { const n = g.seen.length, r = await answer(g.model, apis, q, { now, lang: "me", memory, ...options }); return [g.seen.length - n, r] as const; };
    await ask("Kolika će biti najviša temperatura sjutra u Tivtu?");
    assert.equal((await ask("Kolika će biti najviša temperatura danas u Tivtu?"))[0], 0);
    // "Baru" was never met, and with "and" it is not the same question.
    const both = await ask("Kolika će biti najviša temperatura sjutra u Tivtu i Baru?");
    assert.ok(both[0] > 0 && new Set(both[1].steps.map((s) => s.address).filter((a) => /v1\/forecast/.test(a))).size === 2);
    // The result is read anew each time.
    fetched.length = 0;
    await ask("Kolika će biti najviša temperatura sjutra u Tivtu?");
    assert.ok(fetched.some((f) => f.startsWith("/v1/forecast")));
    assert.ok((await ask("Kolika će biti najviša temperatura sjutra u Tivtu?", { fresh: true }))[0] > 0);
    memory.use("large"); assert.ok((await ask("Kolika će biti najviša temperatura sjutra u Tivtu?"))[0] > 0);
    time += 91 * 86_400_000; assert.ok((await ask("Kolika će biti najviša temperatura sjutra u Tivtu?"))[0] > 0);
    // A new field that could be meant as well: what was chosen from the old list does not count any more.
    const q = "Maslinjak: koliko je puta izmjereno više od 12?";
    await ask(q); assert.equal((await ask(q))[0], 0);
    extra = [{ blok: "A", vlaznost: 1, temperatura: 1, padavine: 1, vjetar: 30 }];
    assert.ok((await ask(q))[0] > 0);
  });
});

test("a word with a number in it is not any word with a number in it, and a longer span is not the same record", async () => {
  await world(async (apis) => {
    const memory = new Memory(undefined, "m"), g = good();
    extra = [{ blok: "JU520", vlaznost: 1, temperatura: 1, padavine: 1 }, { blok: "JU631", vlaznost: 9, temperatura: 1, padavine: 1 }];
    for (const q of ["Maslinjak: kolika je prosječna vlažnost za JU520?", "Maslinjak: kolika je prosječna vlažnost za JU631?", "Maslinjak: kolika je prosječna vlažnost za JU520?", "Kakve će temperature biti u Tivtu narednih 3 dana?", "Kakve će temperature biti u Tivtu narednih 5 dana?"]) {
      const fresh = await answer(good().model, apis, q, { now, lang: "me" }), got = await answer(g.model, apis, q, { now, lang: "me", memory });
      assert.deepEqual(facts(got), facts(fresh), q);
      if (/Kakve/.test(q)) assert.equal(got.text.split("°C").length - 1, Number(/\d/.exec(q)![0]), "each of the days is told");
    }
  });
});

test("in a conversation, a whole question stands for itself, and one that leans on the last does not", async () => {
  await world(async (apis) => {
    const memory = new Memory(undefined, "m"), g = good(), history = [{ question: "Kolika će biti najviša temperatura sjutra u Tivtu?", answer: "45.4" }], ask = async (q: string) => { const n = g.seen.length, r = await answer(g.model, apis, q, { now, memory, history, lang: "me" }); return [g.seen.slice(n).join(), r] as const; };
    await ask("Kolika će biti najviša temperatura sjutra u Baru?");
    const again = await ask("Kolika će biti najviša temperatura sjutra u Baru?");
    assert.deepEqual([again[0], again[1].withoutAi], ["", true]);
    for (const q of ["A u Baru?", "A kolika će biti u Baru?", "Kolika će biti najviša temperatura sjutra?", "Koliko ih je bilo jačih od 5?", "How many of them were stronger than 5?", "And the strongest earthquake?"]) { const r = await ask(q); assert.match(r[0], /(^|,)do/, q); assert.equal(r[1].withoutAi, undefined, q); }
  });
});

test("an answer that does not fit the question is not kept", async () => {
  await world(async (apis) => {
    const memory = new Memory(undefined, "m"), wrong: Model = async (r) => ((r.schema as { properties: { answer?: object } }).properties.answer ? '{"answer":"45.4 °C","found":true}' : '{"places":["Tivat"]}');
    for (const q of ["Kolika će biti najniža temperatura sjutra u Tivtu?"]) { await answer(wrong, apis, q, { now, memory }); assert.equal((await answer(wrong, apis, q, { now, memory })).withoutAi, undefined, q); }
  });
});

test("nothing is kept of a question that was not answered, and a damaged file is no trouble", async () => {
  await world(async (apis) => {
    const folder = mkdtempSync(join(tmpdir(), "verge-")), file = join(folder, "sub", "ways.json"), g = good();
    const memory = new Memory(file, "m");
    await answer(g.model, apis, "Ko je pobijedio na izborima?", { now, memory });
    // The place is known, but the sentence names a figure that stands nowhere.
    await answer(async (r) => ((r.schema as { properties: object }).properties as { answer?: object }).answer ? '{"answer":"Biće 77 stepeni.","found":true}' : g.model(r), apis, "Kolika će biti najviša temperatura sjutra u Tivtu?", { now, memory });
    assert.equal(Number(memory.size), 0);
    await answer(g.model, apis, "Kolika će biti najviša temperatura sjutra u Tivtu?", { now, memory });
    const text = readFileSync(file, "utf8");
    assert.ok((memory.size as number) === 2 && !text.includes("45.4") && !text.includes("najviša"), text); // no question and no result stands in it
    const again = new Memory(file, "m"), r = await answer(async () => { throw new Error("asked"); }, apis, "Kolika će biti najviša temperatura sjutra u Tivtu?", { now, memory: again, lang: "me" });
    assert.deepEqual([r.withoutAi, r.text], [true, "Tivat, Montenegro, 2. 1. 2027: najviša temperatura 45,4 °C."]);
    again.forget(); assert.equal(new Memory(file).size, 0);
    writeFileSync(file, "{oops"); assert.equal(new Memory(file).size, 0);
  });
});
