import { test } from "node:test";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { connect } from "../bridge/api.js";
import { CATALOG } from "../bridge/catalog.js";
import { asksIn, missedIn } from "../bridge/facts.js";
import { isSmall } from "../bridge/model.js";
import { type Reply, answer } from "../bridge/run.js";

const PLACES: Record<string, [string, string, number, number, number]> = { Podgorica: ["Montenegro", "ME", 42.44, 19.26, 49], Ljubljana: ["Slovenia", "SI", 46.05, 14.51, 295], Rome: ["Italy", "IT", 41.89, 12.51, 20], Vienna: ["Austria", "AT", 48.21, 16.37, 171], Budapest: ["Hungary", "HU", 47.5, 19.04, 104], Nikšić: ["Montenegro", "ME", 42.77, 18.94, 630] };
/** `says` is what the small model makes of the data. What it was given comes back as `given`. */
async function ask(question: string, places: string[], says: (given: string) => string, small = true): Promise<{ r: Reply; given: string; asked: string[] }> {
  const { FIXTURES } = await import(pathToFileURL(resolve("bench/fixtures2.mjs")).href) as { FIXTURES: Record<string, unknown> }, real = globalThis.fetch, asked: string[] = [];
  let given = "";
  globalThis.fetch = (async (input: unknown) => {
    const u = new URL(String(input)), q = u.searchParams, json = (x: unknown) => new Response(JSON.stringify(x)), time = Array.from({ length: 7 }, (_, i) => `2027-01-0${i + 1}`);
    if (FIXTURES[String(u)]) return json(FIXTURES[String(u)]);
    if (u.host.startsWith("geocoding")) { const n = q.get("name")!, p = PLACES[n]; return json(p ? { results: [{ name: n, country: p[0], country_code: p[1], latitude: p[2], longitude: p[3], elevation: p[4], population: 100000 }] } : {}); }
    if (u.host.startsWith("api.open-meteo")) return json({ current: { time: "2027-01-01T16:00", temperature_2m: 3, precipitation: 0, wind_speed_10m: 4 }, daily_units: { temperature_2m_max: "°C", temperature_2m_mean: "°C", precipitation_sum: "mm" }, daily: { time, temperature_2m_max: [4, 8.9, 5, 3, 2, 1, 4], temperature_2m_min: [0, 1, 0, -3, -4, -5, 0], temperature_2m_mean: [2, 5, 3, 1, 0, -1, 2], precipitation_sum: [0, 34.75, 2, 0, 0, 0, 0], precipitation_probability_max: [0, 100, 50, 0, 0, 0, 0] } });
    if (u.host.startsWith("air")) return json({ current: { time: "2027-01-01T16:00", european_aqi: 35 }, hourly: { time: Array.from({ length: 48 }, (_, i) => `${i < 24 ? "2026-12-31" : "2027-01-01"}T${String(i % 24).padStart(2, "0")}:00`), european_aqi: Array.from({ length: 48 }, (_, i) => (i === 19 ? 68 : i === 45 ? 99 : 30)) } });
    if (u.host.includes("frankfurter")) return json([{ date: "2027-01-01", base: q.get("base"), quote: "EUR", rate: q.get("base") === "USD" ? 0.94306 : 0.008506 }]);
    if (u.host.startsWith("earthquake")) return json({ features: [4.6, 6, 5.5, 5.8].map((mag, i) => ({ properties: { mag, place: `place ${i}`, time: 1798791712777, url: "https://long.example/x" }, geometry: { coordinates: [1, 2, 10 + i] } })) });
    return json({ items: [] });
  }) as typeof fetch;
  try {
    const apis = await Promise.all([...CATALOG.map((c) => ({ name: c.name.en, url: c.url, about: c.about })), { name: "Orders", url: "http://orders.test/orders" }, { name: "Flights", url: "http://flights.test/flights" }].map((c) => connect(c)));
    const r = await answer(async ({ schema, messages, limit }) => {
      const p = (schema as { properties: Record<string, { enum?: string[] }> }).properties, l = messages.at(-1)!.content;
      asked.push(Object.keys(p)[0]);
      if (/which was just read for it/.test(l)) { given = l; assert.ok(limit! > 0, "it cannot go on for ever"); return says(l); }
      return JSON.stringify("places" in p ? { places } : "do" in p ? { do: "cannot", text: "the menu" } : Object.fromEntries(Object.entries(p).map(([k, v]) => [k, v.enum?.at(-1) ?? null])));
    }, apis, question, { now: "Fri Jan 01 2027 16:47:00 GMT+0100", lang: "me", small });
    return { r, given, asked };
  } finally { globalThis.fetch = real; }
}
const say = (answer: string, found = true) => () => JSON.stringify({ answer, found });
const LJUBLJANA = "Kakvo će vrijeme biti u Ljubljani narednih sedam dana? Pronađi dan sa najvećom količinom padavina, dan sa najvišom temperaturom i izračunaj prosječnu dnevnu temperaturu za cijeli period.";

test("a small model gets the data and one try, and what it says is checked", async () => {
  const good = await ask(LJUBLJANA, ["Ljubljana"], say("Najviše padavina je 2. januara, 34,75 mm, a najtoplije je istog dana, 8,9 °C."));
  assert.deepEqual([good.r.from, good.r.readByModel, good.r.unconfirmed], ["api", true, []]);
  assert.match(good.given, /"time":"2027-01-02","temperature_2m_max":8\.9/, "each day on its own line");
  // One of three figures had looked like the whole answer: "Ljubljana, Slovenia: 2.114".
  for (const bad of ["Najviše padavina je 2. januara, 47 mm.", "Najtoplije je 34,75 °C.", "Wait, let's parse the daily array first. 8.9", "Ne znam."]) {
    const r = (await ask(LJUBLJANA, ["Ljubljana"], say(bad))).r;
    assert.deepEqual([r.beyond, r.from, /^Ovo još ne umijem/.test(r.text)], [true, "none", true], bad);
  }
  for (const broken of ['{"answer":"Najviše padavina je 2. januara, a', "", JSON.stringify({ answer: "8,9 °C", found: false })]) assert.equal((await ask(LJUBLJANA, ["Ljubljana"], () => broken)).r.beyond, true);
  assert.ok(!good.asked.includes("do"), "no menu");
});

test("it gets what belongs together: both amounts, all the towns, the hours that are over, the strongest first", async () => {
  const money = await ask("Koliko bih eura dobio ako zamijenim 2.500 USD i 180.000 RSD po trenutnim kursevima? Prikaži obje konverzije odvojeno i izračunaj ukupnu vrijednost u eurima.", [], say("2.500 USD je 2.357,65 EUR, a 180.000 RSD je 1.531,08 EUR, ukupno 3.888,73 EUR."));
  assert.equal(money.r.from, "api", money.r.text);
  assert.equal((await ask("Koliko bih eura dobio ako zamijenim 2.500 USD i 180.000 RSD po trenutnim kursevima?", [], say("Ukupno 3.999,73 EUR."))).r.beyond, true);
  // The model named two of the five.
  const towns = await ask("Ako krenem iz Podgorice, koji je od gradova Rim, Beč, Ljubljana i Budimpešta najbliži vazdušnom linijom, a koji je najudaljeniji? Navedi udaljenost i nadmorsku visinu svakog grada.", ["Podgorica", "Ljubljana"], say("Najbliža je Ljubljana, 551 km."));
  for (const t of ["Rome, Italy", "Vienna, Austria", "Budapest, Hungary"]) assert.ok(towns.given.includes(`"from":"Podgorica, Montenegro","to":"${t}"`) || towns.given.includes(`"to":"${t}"`), t);
  const two = await ask("Ako krenem iz Podgorice, koji je od gradova Rim, Beč, Ljubljana i Budimpešta najbliži vazdušnom linijom? Navedi udaljenost svakog grada.", ["Podgorica"], say("Najbliža je Ljubljana, 551 km."));
  assert.ok(two.r.readByModel && !/Budapest/.test(two.r.text), two.r.text);
  const air = await ask("Pronađi sate tokom dana kada je kvalitet vazduha u Podgorici bio najlošiji u posljednja 24 sata. Navedi vrijednosti indeksa i uporedi ih sa vrijednostima u Nikšiću u istom periodu.", ["Podgorica", "Nikšić"], say("Najlošije je bilo 31. decembra u 19:00, indeks 68."));
  assert.ok(air.given.includes('"time":"2026-12-31 19:00","european_aqi":68') && !air.given.includes(":99") && !air.given.includes("2026-12-31 16:00"), "yesterday at 16:00 is more than 24 hours ago, and 21:00 is still to come");
  const quakes = await ask("Pronađi pet najjačih zemljotresa zabilježenih u svijetu tokom posljednjih sedam dana. Za svaki navedi magnitudu, dubinu i lokaciju. Kolika je razlika u magnitudi između najjačeg i petog najjačeg?", [], say("Najjači je 6, na dubini 11 km."));
  assert.match(quakes.given, /\[\{"magnitude":6,.*?"depth_km":11\},\{"magnitude":5\.8/);
});

test("where it cannot see everything, it does not guess, and says what Verge can do", async () => {
  for (const q of ["Za svaku državu iz evidencije narudžbi izračunaj procenat otkazanih narudžbi u odnosu na ukupan broj narudžbi iz te države. Poređaj države od najvećeg do najmanjeg procenta.", "Calculate the average number of days between order placement and delivery for all delivered orders from Germany, Italy and Albania. Compare the three averages and identify the country with the shortest delivery time.", "Find all cancelled flights operated by Air Serbia and Wizz Air between January and October 2025. Count them separately by airline and departure airport, then identify which airline had the highest cancellation rate among its recorded flights."]) {
    const { r, given, asked } = await ask(q, [], say("1"));
    assert.deepEqual([r.beyond, given, asked.includes("do")], [true, "", false], q);
    assert.match(r.text, /640 (?:zapisa|records)|820 records/);
  }
  // A large model goes on as before, with all the tools.
  assert.ok((await ask(LJUBLJANA, ["Ljubljana"], say("x"), false)).asked.includes("do"));
});

test("how much is asked, which names were passed over, and how large a model is", async () => {
  assert.deepEqual([LJUBLJANA, "Kolika je razdaljina između Podgorice i Tivta?", "Which flight had the longest delay? Show the flight number and the delay.", "What was the strongest earthquake, and where was it?"].map(asksIn), [3, 1, 1, 1]);
  assert.deepEqual(missedIn("Uporedi vrijeme u Podgorici, Rim i Beč, i BDP Italije", ["Podgorica", "Vienna"]), ["Rim"]);
  const real = globalThis.fetch;
  globalThis.fetch = (async () => new Response(JSON.stringify({ models: [{ name: "lfm3:1.7b", details: { parameter_size: "1.7B" } }, { name: "mine", details: { parameter_size: "350.5M" } }, { name: "big", details: { parameter_size: "27.4B" } }] }))) as typeof fetch;
  try {
    const of = (model: string, kind: "ollama" | "openai" = "ollama") => isSmall({ kind, url: "http://x", model });
    assert.deepEqual(await Promise.all([of("lfm3:1.7b"), of("mine"), of("big"), of("unknown"), of("liquid/lfm-3-1.7b:free", "openai"), of("gpt-5", "openai"), of("qwen3.5-9b", "openai")]), [true, true, false, false, true, false, false]);
  } finally { globalThis.fetch = real; }
});
