import { test } from "node:test";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import type { Model } from "../ai.js";
import { connect } from "../bridge/api.js";
import { valuesWithUnits, workedOut, wrongUnits } from "../bridge/belongs.js";
import { CATALOG } from "../bridge/catalog.js";
import { moneyIn, partsOf, wantsOf } from "../bridge/facts.js";
import { answer } from "../bridge/run.js";
import { rangeIn } from "../bridge/settle.js";

const PLACES: Record<string, [string, string, number, number, number]> = { Podgorica: ["Montenegro", "ME", 42.44, 19.26, 47], Tivat: ["Montenegro", "ME", 42.436, 18.694, 2], Budva: ["Montenegro", "ME", 42.287, 18.839, 8], Vienna: ["Austria", "AT", 48.208, 16.372, 171], Belgrade: ["Serbia", "RS", 44.804, 20.465, 117], Rome: ["Italy", "IT", 41.892, 12.511, 20] };
const BANK: Record<string, number> = { "HR SP.POP.TOTL": 3874993, "AL SP.POP.TOTL": 2349622, "HR NY.GDP.MKTP.CD": 106247911303.786, "AL NY.GDP.MKTP.CD": 30511562038.75, "HR FP.CPI.TOTL.ZG": 3.6915, "AL FP.CPI.TOTL.ZG": 2.146, "HR SL.UEM.TOTL.ZS": 5.002, "AL SL.UEM.TOTL.ZS": 10.926, "HR NY.GDP.PCAP.CD": 27418.9, "AL NY.GDP.PCAP.CD": 12985.7, "RS SL.UEM.TOTL.ZS": 7.123, "IT SL.UEM.TOTL.ZS": 6.391, "RS FP.CPI.TOTL.ZG": 3.89, "IT FP.CPI.TOTL.ZG": 1.53 };
const DAYS: Record<string, number[]> = { temperature_2m_max: [14.6, 14.3, 13.3, 9], temperature_2m_min: [5.7, 10.7, 3.5, 2.4], precipitation_sum: [21.6, 0, 1.1, 0], precipitation_probability_max: [100, 3, 43, 3], wave_height_max: [1.34, 2.48, 2.6, 1] };
/** Everything in the shape of the real sources, and the orders and flights of the bench. `places` is what the model reads. */
async function ask(question: string, places: string[] = []) {
  const { FIXTURES } = await import(pathToFileURL(resolve("bench/fixtures2.mjs")).href) as { FIXTURES: Record<string, unknown> }, real = globalThis.fetch, seen: string[] = [], fetched: string[] = [];
  globalThis.fetch = (async (input: unknown) => {
    const u = new URL(String(input)), q = u.searchParams, json = (x: unknown) => new Response(JSON.stringify(x));
    fetched.push(u.pathname + u.search);
    if (FIXTURES[String(u)]) return json(FIXTURES[String(u)]);
    if (u.host.startsWith("geocoding")) { const n = q.get("name")!, p = PLACES[n]; return json(p ? { results: [{ name: n, country: p[0], country_code: p[1], latitude: p[2], longitude: p[3], elevation: p[4], population: 100000 }] } : {}); }
    const past = Number(q.get("past_days") ?? 0), time = Array.from({ length: past + Number(q.get("forecast_days") ?? 7) }, (_, k) => new Date(Date.parse("2027-01-01") + (k - past) * 864e5).toISOString().slice(0, 10)), daily = q.get("daily") ? { daily: { time, ...Object.fromEntries(q.get("daily")!.split(",").map((f) => [f, time.map((_, k) => DAYS[f]?.[k - past] ?? 1)])) } } : {};
    if (u.host.startsWith("api.open-meteo")) return json({ ...(q.get("current") ? { current: { time: "2027-01-01T15:15", temperature_2m: 12.7, precipitation: 0, wind_speed_10m: 5.1 } } : {}), ...daily });
    if (u.host.startsWith("marine")) return json({ current: { time: "2027-01-01T15:15", wave_height: 0.58, sea_surface_temperature: 15.6 }, ...daily });
    if (u.host.startsWith("air")) return json({ current: { time: "x", european_aqi: 42 }, ...(q.get("hourly") ? { hourly: { time: time.flatMap((d) => Array.from({ length: 24 }, (_, h) => `${d}T${String(h).padStart(2, "0")}:00`)), european_aqi: time.flatMap((_, k) => Array(24).fill(k < past ? 44.8 : 46.5)) } } : {}) });
    if (u.host.startsWith("api.worldbank")) { const [, , , c, , k] = u.pathname.split("/"), code = c === "MNE" ? "ME" : c; return json([{ total: 2 }, [2025, 2024].map((y) => ({ country: { id: code, value: new Intl.DisplayNames(["en"], { type: "region" }).of(code) }, date: String(y), value: y === 2025 ? BANK[`${code} ${k}`] ?? null : 1 }))]); }
    if (u.host.includes("frankfurter")) return json([["USD", 1.0604], ["RSD", 110.87]].filter(([c]) => !q.get("quotes") || q.get("quotes") === c).map(([quote, rate]) => ({ date: "2027-01-01", base: q.get("base"), quote, rate })));
    if (u.host.startsWith("earthquake")) return json({ features: [[3.2, "12 km N of Nikšić, Montenegro"], [4.1, "Chile"], [5.5, "Honshu, Japan"]].map(([mag, place]) => ({ properties: { mag, place, time: Date.parse("2026-12-31T02:17Z"), type: "earthquake" } })) });
    return json({ items: [] });
  }) as typeof fetch;
  try {
    const apis = await Promise.all([...CATALOG.map((c) => ({ name: c.name.en, url: c.url, about: c.about })), { name: "Orders", url: "http://orders.test/orders" }, { name: "Flights", url: "http://flights.test/flights" }].map((c) => connect(c)));
    fetched.length = 0;
    const model: Model = async ({ schema }) => { const p = (schema as { properties: object }).properties; seen.push(Object.keys(p)[0]); return JSON.stringify("places" in p ? { places } : "apis" in p ? { apis: [] } : "answer" in p ? { answer: "said by the model", found: true } : { do: "cannot", text: "loop" }); };
    const r = await answer(model, apis, question, { now: "Fri Jan 01 2027 15:29:49 GMT+0100", lang: "en" });
    return { text: r.text, from: r.from, seen, fetched, where: r.steps.filter((s) => s.asked).map((s) => s.asked!.where) };
  } finally { globalThis.fetch = real; }
}

test("what is asked is read part by part, and one strange word stops it", () => {
  assert.deepEqual(partsOf("Kakvo je trenutno vrijeme u Podgorici i očekuje li se kiša tokom dana?"), ["Kakvo je trenutno vrijeme u Podgorici", "očekuje li se kiša tokom dana"]);
  const what = (q: string, names: string[]) => wantsOf(q, names)?.map((w) => `${w.what}${w.when.now ? " now" : ""}${w.when.days.map((d) => ` ${d}`).join("")}${w.when.next ? ` next ${w.when.next}` : ""}`);
  assert.deepEqual(what("What is the current sea temperature near Budva, and are waves expected to get higher tomorrow?", ["Budva"]), ["seaTemperature now", "waves 1"]);
  assert.deepEqual(what("Kolika je danas temperatura mora u Tivtu i kakvi su talasi?", ["Tivtu"]), ["seaTemperature 0", "waves 0"]);
  assert.deepEqual(what("What will the weather be like in Rome over the next three days, and which day is expected to be the warmest?", ["Rome"]), ["weather next 3", "temperature next 3"]);
  for (const q of ["What is the population density of Croatia and its GDP?", "Kolika je temperatura u Tivtu prošle godine i kakvi su talasi?", "Koliki je BDP Hrvatske i koliko je porastao od 2015?"]) assert.equal(wantsOf(q, ["Croatia", "Tivtu", "Hrvatske"]), undefined, q);
  assert.deepEqual(rangeIn("otkazano od novembra 2024. do juna 2025. godine i kolika"), { from: "2024-11-01", to: "2025-06-30", text: "od novembra 2024. do juna 2025. godine" });
  assert.deepEqual([rangeIn("between January and October 2025?")?.to, rangeIn("from November to February 2025")?.from, rangeIn("in May 2025")], ["2025-10-31", "2024-11-01", undefined]);
  assert.deepEqual(moneyIn("Koliko je 1.250 eura, a koliko 20,5 dinara?").map((m) => [m.code, m.amount]), [["EUR", 1250], ["RSD", 20.5]]);
});

test("questions of several parts: every part is answered, and only the places are asked of the model", async () => {
  for (const [q, places, ...want] of [
    ["Kakvo je trenutno vrijeme u Podgorici i očekuje li se kiša tokom dana?", ["Podgorica"], "sada (15:15): 12,7 °C", "očekuje se kiša, 21,6 mm, vjerovatnoća padavina 100%"],
    ["Kolika je danas temperatura mora u Tivtu i kakvi su talasi?", ["Tivt"], "temperatura mora 15,6 °C", "talasi sada 0,58 m"],
    ["Kakav je kvalitet vazduha u Beogradu danas u poređenju sa jučerašnjim danom?", ["Beograd"], "juče (31. 12. 2026) 44,8, danas (1. 1. 2027) 46,5", "danas lošiji nego juče"],
    ["What will the weather be like in Rome over the next three days, and which day is expected to be the warmest?", ["Rome"], "from 3.5 to 13.3 °C", "Warmest: today (1 January 2027), 14.6 °C"],
    ["What is the current sea temperature near Budva, and are waves expected to get higher tomorrow?", ["Budva"], "sea temperature 15.6 °C", "2.48 m; so they are expected to get higher"],
    ["Kolika je vazdušna udaljenost između Tivta i Beča i kolika je nadmorska visina Beča?", ["Tivta", "Beac", "Beča"], "667 km vazdušnom linijom", "Vienna, Austria: nadmorska visina 171 m"],
    // The model passed over Vienna. Half an answer would look like a whole one.
    ["Kolika je razdaljina između Podgorice i Beča i kakvo je vrijeme u Beču?", ["Podgorica"], "680 km", "Vienna, Austria – sada (15:15): 12,7 °C"],
    ["Da li će sjutra u Podgorici biti toplije nego danas?", ["Podgorica"], "sjutra je hladnije nego danas"],
  ] as [string, string[], ...string[]][]) {
    const r = await ask(q, places);
    for (const w of want) assert.ok(r.text.includes(w), `${q}\n${w}\n${r.text}`);
    assert.deepEqual([r.seen, r.from], [["places"], "api"], q);
  }
});

test("countries, money and earthquakes need no model at all", async () => {
  for (const [q, ...want] of [
    ["Uporedi stanovništvo, BDP, inflaciju i nezaposlenost Hrvatske i Albanije. Koja država ima veći BDP po stanovniku?", "stanovnika 3.874.993", "BDP 30.511.562.039 USD", "inflacija 2,15%", "nezaposlenost 10,93%", "BDP po stanovniku, više: Hrvatska"],
    ["Compare the latest unemployment and inflation rates in Serbia and Italy. Which country has the lower unemployment rate?", "Serbia: inflation 3.89% (2025), unemployment 7.12%", "unemployment, lower: Italy"],
    ["Koliko trenutno vrijedi 100 eura u američkim dolarima?", "100 EUR = 106,04 USD"],
    ["What is the current exchange rate between the US dollar and the Serbian dinar, and how much would 250 USD be worth in RSD?", "250 USD = 27,717.5 RSD", "1 USD = 110.87 RSD"],
    ["Koliko je zemljotresa magnitude 3 ili više zabilježeno u Crnoj Gori u posljednjih sedam dana?", "Crna Gora): 1."],
    ["How many earthquakes of magnitude 4.0 or higher were recorded worldwide in the last seven days?", "worldwide): 2."],
  ] as string[][]) {
    const r = await ask(q);
    for (const w of want) assert.ok(r.text.includes(w), `${q}\n${w}\n${r.text}`);
    assert.deepEqual(r.seen, [], q);
  }
  assert.ok((await ask("How many earthquakes of magnitude 4.0 or higher were recorded worldwide in the last seven days?")).fetched.some((f) => f.includes("2.5_week")), "the feed of 4.5 and more would count too few");
});

test("spans, ways from one town to another, several parts, and what is not there", async () => {
  for (const [q, want, ...text] of [
    ["Koliko je narudžbi iz Crne Gore otkazano od novembra 2024. do juna 2025. godine i kolika je njihova ukupna vrijednost u eurima?", 2, "): 20 (od", "2.627,47", "USD 5, RSD 2"],
    ["Pronađi sve isporučene narudžbe kupaca iz Njemačke od novembra 2024. do juna 2025. i izračunaj njihov prosječan iznos u eurima.", 2, "): 33. O-10005, O-10054", "157,78 (iz 20 od"],
    ["Koja je imejl adresa kupca koji je imao najveću narudžbu u prodavnici između novembra 2024. i juna 2025. godine?", 0, "ne može znati", "imejl adresa"],
    ["List all cancelled Wizz Air flights arriving in Belgrade between January and October 2025. Include each flight number and its scheduled arrival time.", 1, "There is none", "to = BEG"],
    ["Which Air Serbia flight from Niš to Istanbul had the longest arrival delay between January and October 2025? Show the flight number and the delay in minutes.", 1, "There is none", "from = INI"],
    ["How much fuel did Turkish Airlines flights from Tivat to Istanbul consume on average between January and October 2025?", 0, "cannot be known", "fuel"],
    ["Which customer gave the highest satisfaction rating after receiving an order from the store, and what feedback did they leave?", 0, "rating, comment"],
    ["Koliko je narudžbi iz Srbije, a koliko iz Italije?", 2, "Serbia): 60", "Italy): 87"], ["Koliko je narudžbi iz Francuske?", 1, "Takvih nema"],
  ] as [string, number, ...string[]][]) {
    const r = await ask(q);
    for (const w of text) assert.ok(r.text.includes(w), `${q}\n${w}\n${r.text}`);
    assert.deepEqual([r.where.length, r.seen], [want, []], q);
  }
  const vienna = await ask("What was the average departure delay for Austrian Airlines flights from Podgorica to Vienna between January and October 2025?");
  assert.deepEqual(vienna.where, ["origin = TGD and destination = VIE and airline = Austrian Airlines and scheduled_departure >= 2025-01-01 and scheduled_departure <= 2025-10-31"]);
});

test("a figure has to belong to what is said of it", () => {
  // What LFM3 1.7B was given and said on 1 January 2027. Both had passed.
  const sea = { current_units: { time: "iso8601", wave_height: "m", sea_surface_temperature: "°C" }, current: { wave_height: 0.58, sea_surface_temperature: 16.1 }, daily_units: { wave_height_max: "m" }, daily: { time: ["2027-01-01"], wave_height_max: [0.68] } };
  const wrong = (text: string, data: unknown, q = "") => wrongUnits(text, valuesWithUnits(data, data), q);
  assert.deepEqual(wrong("Temperatura mora u Tivtu danas je 26 °C a talasi su 0.68 m.", sea), ["26"]);
  assert.deepEqual(wrong("Temperatura mora je 16,1 °C, talasi 0,7 m.", sea), []);
  const rain = { current_units: { temperature_2m: "°C", precipitation: "mm" }, current: { temperature_2m: 12.7, precipitation: 0 }, daily_units: { precipitation_probability_max: "%" }, daily: { precipitation_probability_max: [100] } };
  assert.deepEqual([wrong("Vjerovatnoća je 0%.", rain), wrong("Vjerovatnoća je 100%, a padavine 0 mm.", rain), wrong("Ima -12.7 °C", rain), wrong("Iznad 20 °C neće biti, biće 12.7 °C", rain, "Hoće li biti iznad 20 stepeni?")], [["0"], [], ["-12.7"], []]);
  // And what it multiplied rightly was turned down.
  assert.ok(workedOut("27,717.50", "How much would 250 USD be worth in RSD?", [110.87]) && !workedOut("27,817.50", "How much would 250 USD be worth in RSD?", [110.87]) && !workedOut("106.04", "On 1 June 2027?", [1.0604]));
});
