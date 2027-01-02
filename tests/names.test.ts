import { test } from "node:test";
import assert from "node:assert/strict";
import type { Model } from "../ai.js";
import { connect } from "../bridge/api.js";
import { CATALOG } from "../bridge/catalog.js";
import { Memory } from "../bridge/memory.js";
import { basicForms, namesIn, ourName } from "../bridge/names.js";
import { answer } from "../bridge/run.js";
import { distance } from "../bridge/tell.js";

// As the map has them (1 January 2027): name, country, people.
const MAP: [string, string, string, number?][] = [
  ["Bari", "Italy", "IT", 316491], ["Barnaul", "Russia", "RU", 632372], ["Barinas", "Venezuela", "VE", 397279], ["Barcelona", "Spain", "ES", 1686208], ["Baruta", "Venezuela", "VE", 244216], ["Bariadi", "Tanzania", "TZ", 260927], ["Barueri", "Brazil", "BR", 316473], ["Barasat", "India", "IN", 298127], ["Barquisimeto", "Venezuela", "VE", 809490], ["Barranquilla", "Colombia", "CO", 1206319],
  ["Bar", "Montenegro", "ME", 15868], ["Bar", "Ukraine", "UA", 15337], ["Bara", "Montenegro", "ME"], ["Baru", "Romania", "RO", 1333], ["Tivat", "Montenegro", "ME", 9367], ["Podgorica", "Montenegro", "ME", 150977], ["Kotor", "Montenegro", "ME", 5345], ["Nikšić", "Montenegro", "ME", 58212], ["Budva", "Montenegro", "ME", 13338], ["Cetinje", "Montenegro", "ME", 15137], ["Herceg Novi", "Montenegro", "ME", 12739], ["Bijelo Polje", "Montenegro", "ME", 15883], ["Pljevlja", "Montenegro", "ME", 19136], ["Berane", "Montenegro", "ME", 11073], ["Žabljak", "Montenegro", "ME", 1937], ["Ulcinj", "Montenegro", "ME", 10828], ["Petrovac", "Montenegro", "ME", 1485], ["Petrovac", "Serbia", "RS", 7851], ["Perast", "Montenegro", "ME", 349],
  ["Novi Sad", "Serbia", "RS", 215400], ["Zadar", "Croatia", "HR", 71258], ["Split", "Croatia", "HR", 176314], ["Tuzla", "Türkiye", "TR", 203351], ["Tuzla", "Bosnia and Herzegovina", "BA", 142486], ["Banja Luka", "Bosnia and Herzegovina", "BA", 221106], ["Sarajevo", "Bosnia and Herzegovina", "BA", 696731], ["Beč", "Slovenia", "SI", 11], ["Vienna", "Austria", "AT", 1691468], ["Belgrade", "Serbia", "RS", 1273651], ["Rome", "Italy", "IT", 2318895], ["Oslo", "Norway", "NO", 580000], ["London", "United Kingdom", "GB", 8961989], ["Algiers", "Algeria", "DZ", 1977663],
];
const flat = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const day = new Date("2027-01-01T12:00:00Z");
async function ask(question: string, places: string[], { memory, more = {}, says = "14.3 °C" }: { memory?: Memory; more?: object; says?: string } = {}) {
  const real = globalThis.fetch, seen: string[] = [];
  globalThis.fetch = (async (input: unknown) => {
    const u = new URL(String(input)), json = (x: unknown) => new Response(JSON.stringify(x));
    if (!u.host.startsWith("geocoding")) return json({ daily_units: { temperature_2m_max: "°C", precipitation_sum: "mm", precipitation_probability_max: "%" }, daily: { time: [0, 1, 2].map((i) => new Date(day.getTime() + i * 864e5).toISOString().slice(0, 10)), temperature_2m_max: [14.6, u.searchParams.get("latitude")!.startsWith(`${MAP.findIndex((m) => m[0] === "Vienna")}.`) ? 8.3 : 14.3, 15.3], temperature_2m_min: [10, 11, 9], precipitation_sum: [1, 22.7, 3], precipitation_probability_max: [90, 100, 20] } });
    const n = flat(u.searchParams.get("name")!), all = n === "beograd" ? [] : MAP.map((m, i) => [m, i] as const).filter(([m]) => flat(m[0]).startsWith(n)).slice(0, Number(u.searchParams.get("count")));
    return json(all.length ? { results: all.map(([[name, country, country_code, population], i]) => ({ id: i, name, country, country_code, population, latitude: i + 0.5, longitude: i + 0.25, elevation: i })) } : { generationtime_ms: 1 });
  }) as typeof fetch;
  try {
    const apis = await Promise.all(CATALOG.filter((c) => c.id === "weather" || c.id === "places").map((c) => connect({ name: c.name.en, url: c.url, about: c.about })));
    const model: Model = async ({ schema }) => { const p = (schema as { properties: object }).properties; seen.push(Object.keys(p)[0]); return JSON.stringify("places" in p ? { places } : "answer" in p ? { answer: says, found: true } : { do: "cannot", text: "?" }); };
    const reply = await answer(model, apis, question, { now: "Friday 1 January 2027 at 14:52, Europe/Podgorica", lang: "me", memory, ...more });
    const at = reply.steps.map((s) => /v1\/forecast\?latitude=([\d.]+)/.exec(s.address)?.[1]).filter(Boolean).map((x) => { const m = MAP[Number(x) - 0.5]; return `${m[0]} ${m[2]}`; });
    return { reply, seen, at: [...new Set(at)] };
  } finally { globalThis.fetch = real; }
}

test("the basic form of a name is among those that Verge writes down", () => {
  for (const [said, is] of Object.entries({ Tivtu: "Tivat", Tivta: "Tivat", Baru: "Bar", Podgorici: "Podgorica", Podgoricu: "Podgorica", Podgorice: "Podgorica", Kotoru: "Kotor", Nikšićem: "Nikšić", Budvi: "Budva", Cetinju: "Cetinje", "Herceg Novom": "Herceg Novi", "Bijelom Polju": "Bijelo Polje", Pljevljima: "Pljevlja", Beranama: "Berane", Petrovcu: "Petrovac", Zadru: "Zadar", Sarajevu: "Sarajevo", "Banjoj Luci": "Banja Luka", "Novog Sada": "Novi Sad", Oslu: "Oslo", Tuzli: "Tuzla", London: "London" })) assert.ok(basicForms(said).includes(is), `${said}: ${basicForms(said)}`);
  for (const [said, is] of Object.entries({ Beču: "Vienna", Rimu: "Rome", Pariza: "Paris", Atini: "Athens", "Nju Jorku": "New York", Tokiju: "Tokyo", Barseloni: "Barcelona" })) assert.equal(ourName(basicForms(said)), is, said);
  assert.deepEqual(namesIn("Gdje će sjutra biti toplije, u Herceg Novom ili Beču?"), ["Herceg Novom", "Beču"]);
});

test("a small model gets the ending wrong, and the right town is found all the same", async () => {
  const q = (p: string) => `Kolika će biti najviša temperatura sjutra u ${p}?`;
  // The first line is what LFM3 1.7B did on 1 January 2027: 8 calls, and no answer.
  for (const [said, model, is] of [["Tivtu", ["Tivt"], "Tivat ME"], ["Tivtu", ["Kotor"], "Tivat ME"], ["Tivtu", ["Tivt", "Kotor"], "Tivat ME"], ["Tivtu", [], "Tivat ME"], ["Baru", ["Baru"], "Bar ME"], ["Baru", ["Bar"], "Bar ME"], ["Podgorici", ["Podgorici"], "Podgorica ME"], ["Cetinju", ["Cetinj"], "Cetinje ME"], ["Herceg Novom", ["Herceg Novom"], "Herceg Novi ME"], ["Bijelom Polju", ["Bijelom Polju"], "Bijelo Polje ME"], ["Petrovcu", ["Petrovcu"], "Petrovac ME"], ["Tuzli", ["Tuzla"], "Tuzla BA"], ["Beču", ["Beč"], "Vienna AT"], ["Oslu", ["Oslu"], "Oslo NO"], ["Banjoj Luci", ["Banja Luci"], "Banja Luka BA"], ["Alžiru", ["Algiers"], "Algiers DZ"]] as [string, string[], string][]) {
    const r = await ask(q(said), model, { says: said === "Beču" ? "8.3 °C" : undefined });
    assert.deepEqual([r.at, r.reply.from, r.seen], [[is], "api", ["places", "answer"]], said);
    assert.equal(r.reply.steps.filter((s) => /geocoding/.test(s.address)).length, 1, "only the search that found it is shown");
  }
  assert.deepEqual((await ask("Gdje će sjutra biti toplije, u Tivtu ili Baru?", ["Tivt", "Baru"])).at, ["Tivat ME", "Bar ME"]);
});

test("Bar is not Bari, in English neither, and its height is its own", async () => {
  assert.deepEqual((await ask("What will the highest temperature in Bar be tomorrow?", ["Bar"])).at, ["Bar ME"]);
  assert.deepEqual((await ask("What will the highest temperature in Tuzla be tomorrow?", ["Tuzla"])).at, ["Tuzla TR"]);
  const high = await ask("Na kojoj visini je Bar?", ["Bar"]);
  assert.equal((high.reply.steps.at(-1)!.result.match(/"elevation":\s*(\d+)/) ?? [])[1], "10");
  // No such place: nothing is made up.
  assert.deepEqual((await ask("Kolika će biti najviša temperatura sjutra u Xyzzyju?", ["Xyzzy"])).at, []);
});

test("what was found once is known: the next question needs no model", async () => {
  const memory = new Memory(undefined, "m");
  await ask("Kolika će biti najviša temperatura sjutra u Tivtu?", ["Tivt"], { memory });
  const again = await ask("Kolika će biti najviša temperatura sjutra u Tivtu?", [], { memory });
  assert.deepEqual([again.seen, again.reply.text], [[], "Tivat, Montenegro, 2. 1. 2027: najviša temperatura 14,3 °C."]);
  const today = await ask("Kolika će biti najviša temperatura danas u Tivtu?", [], { memory });
  assert.deepEqual([today.seen, today.reply.text], [[], "Tivat, Montenegro, 1. 1. 2027: najviša temperatura 14,6 °C."]);
});

test("only the town that was found is shown, without warnings about all the others", async () => {
  const r = await ask("Kolika će biti najviša temperatura sjutra u Baru?", ["Bar"]), [search] = r.reply.steps;
  assert.ok(!search.result.includes("Bari") && search.cut && search.warnings.length === 0 && !search.remark, JSON.stringify(search));
});

test("how far two places lie apart, Verge works out from where they are", async () => {
  // Podgorica and Tivat as the map has them. LFM3 1.7B had said 35.5 km.
  assert.equal(distance({ latitude: 42.44124, longitude: 19.26309 }, { latitude: 42.43623, longitude: 18.69361 }), 46.7);
  assert.equal(distance({ latitude: 51.50853, longitude: -0.12574 }, { latitude: 40.71427, longitude: -74.00597 }), 5570);
  for (const [q, places] of [["What is the distance between Podgorica and Tivat?", ["Podgorica", "Tivat"]], ["How far is Podgorica from Tivat?", ["Podgorica", "Tivat"]], ["Koliko je Podgorica udaljena od Tivta?", ["Podgorica", "Tivta"]], ["Kolika je razdaljina između Podgorice i Tivta?", ["Podgorica", "Tivt"]], ["Koliko kilometara ima od Podgorice do Tivta?", []]] as [string, string[]][]) {
    const r = await ask(q, places);
    assert.deepEqual([r.seen, r.reply.from, r.reply.steps.length], [["places"], "api", 3], q);
    assert.match(r.reply.text, /^Podgorica, Montenegro (?:–|to) Tivat, Montenegro: [\d.,]+ km (?:vazdušnom linijom|in a straight line)\./, q);
  }
  // The model says it in English, and the question has it in front, without a preposition.
  const ours = await ask("Koliko je Beograd udaljen od Tivta?", ["Belgrade", "Tivat"]);
  assert.match(ours.reply.text, /^Belgrade, Serbia – Tivat, Montenegro: /);
  // With one place only, there is nothing to work out.
  assert.ok((await ask("How far is Tivat?", ["Tivat"])).seen.includes("do"));
  const memory = new Memory(undefined, "m");
  await ask("Kolika je razdaljina između Podgorice i Tivta?", ["Podgorica", "Tivat"], { memory });
  const again = await ask("Kolika je razdaljina između Tivta i Podgorice?", [], { memory });
  assert.deepEqual([again.seen, again.reply.withoutAi, /^Tivat.* – Podgorica/.test(again.reply.text)], [[], true, true]);
});

test("where it is warmer, Verge says, and in the language of the question", async () => {
  // What LFM3 1.7B answered on 1 January 2027: both figures, in English, and not where.
  const two = await ask("Gdje će sjutra biti toplije, u Herceg Novom ili Beču?", ["Herceg Novi", "Vienna"]);
  assert.deepEqual([two.seen, two.reply.text], [["places"], "Toplije: Herceg Novi, Montenegro, 14,3 °C. Vienna, Austria: 8,3 °C. (najviša temperatura, 2. 1. 2027)"]);
  assert.equal((await ask("Where will it be colder tomorrow, in Herceg Novi or Vienna?", ["Herceg Novi", "Vienna"])).reply.text, "Colder: Vienna, Austria, 8.3 °C. Herceg Novi, Montenegro: 14.3 °C. (highest temperature, 2 January 2027)");
  assert.match((await ask("Gdje će sjutra biti toplije, u Tivtu ili Baru?", ["Tivat", "Bar"])).reply.text, /^Jednako: Tivat, Montenegro i Bar, Montenegro, 14,3 °C\./);
  const rain = await ask("Hoće li sjutra u Nikšiću padati kiša?", ["Nikšić"], { says: "Precipitation sum (kiša) for Nikšić on 2027-01-02 is 22.7 mm with a maximum probability of 100%." });
  assert.equal(rain.reply.text, "Nikšić, Montenegro, 2. 1. 2027: padavine 22,7 mm, vjerovatnoća padavina 100%.");
  const good = "Sjutra će u Nikšiću padati kiša, 22.7 mm.";
  assert.equal((await ask("Hoće li sjutra u Nikšiću padati kiša?", ["Nikšić"], { says: good })).reply.text, good, "a good sentence of the model stays");
});

test("the distance is worked out in the middle of a conversation too", async () => {
  const history = [{ question: "Hoće li sjutra u Žabljaku padati snijeg?", answer: "2,45 cm" }];
  const r = await ask("Kolika je razdaljina između Beograda i Tivta?", ["Beograd", "Tivu"], { more: { history } });
  assert.deepEqual([r.seen, /^Belgrade, Serbia – Tivat, Montenegro: /.test(r.reply.text)], [["places"], true]);
  assert.ok((await ask("A koliko je daleko?", [], { more: { history } })).seen.includes("do"));
});
