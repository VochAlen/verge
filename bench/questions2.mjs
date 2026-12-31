/**
 * The second set. The questions were written by a programmer who took no part in making Verge. Ten were drawn by lot, one or two
 * from each group (docs in bench/README.md); none was exchanged afterwards. His wording is kept. `truth` uses its own code, not Verge's.
 * `parts` are what a person wrote for Verge without AI. Where there is none, Verge has no way to work the answer out, and that counts.
 */
import { flights, orders } from "./fixtures2.mjs";
export { truthOf } from "./questions.mjs";
import { judge as plainJudge } from "./questions.mjs";

const json = async (url) => { const r = await fetch(url); if (!r.ok) throw new Error(`${new URL(url).host} answered ${r.status}`); return r.json(); };
const DAY = 86_400_000;
/** "The previous 30 complete UTC days" end where today began. */
const span = (now, days) => { const end = Math.floor(now / DAY) * DAY; return `starttime=${new Date(end - days * DAY).toISOString().slice(0, 19)}&endtime=${new Date(end - 1000).toISOString().slice(0, 19)}`; };
const QUAKES = "https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson";
const events = async (url) => (await json(url)).features.filter((f) => f.properties.type === "earthquake").map((f) => ({ mag: f.properties.mag, depth: f.geometry.coordinates[2] }));
const METEO = "https://api.open-meteo.com/v1/forecast";
const CITIES = [["Tivat", 42.43, 18.7], ["Podgorica", 42.44, 19.26], ["Oslo", 59.91, 10.75]];
const daily = ([, lat, lon], fields) => `${METEO}?latitude=${lat}&longitude=${lon}&daily=${fields}&forecast_days=7&timezone=auto`;
const PEOPLE = "https://api.worldbank.org/v2/country/ESP/indicator/SP.POP.TOTL?format=json&per_page=20";
const most = (list, key) => { const n = new Map(); for (const x of list) n.set(x[key], (n.get(x[key]) ?? 0) + 1); const s = [...n].sort((a, b) => b[1] - a[1]); if (s[0][1] === s[1]?.[1]) throw new Error("two are first"); return s[0]; };
export const late = (f) => (f.actual_departure && f.status !== "cancelled" ? (Date.parse(f.actual_departure) - Date.parse(f.scheduled_departure)) / 60_000 : undefined);

export const SOURCES = [
  { name: "Earthquake archive", url: `${QUAKES}&starttime=2026-01-01&endtime=2026-01-08&minmagnitude=5`, about: "All earthquakes of the USGS since 1900, by period, magnitude, depth and place. Parameters: starttime, endtime (UTC), minmagnitude, maxmagnitude, mindepth, maxdepth (km), latitude+longitude+maxradiuskm, or minlatitude, maxlatitude, minlongitude, maxlongitude, orderby=time|magnitude, limit, offset. eventtype=earthquake leaves out blasts." },
  { name: "Orders", url: "http://orders.test/orders", about: "Orders of a shop: customer, country, status (pending, paid, delivered, cancelled), amount, currency, dates in UTC. All of them in one answer." },
  { name: "Flights", url: "http://flights.test/flights", about: "Flights of 2025 with airline, origin, destination, planned and actual times in UTC, status. All of them in one answer. A flight is delayed when it left 15 minutes or more after the planned time; cancelled flights do not count as delayed." },
  { name: "Stations", url: "http://stations.test/measurements?date=2024-07-15", about: "Measured temperature, precipitation and wind for a few cities on 15 July 2024" },
];

/** Those that need the forecast come first: it can only be read on the day itself. The rest may wait for the next day. */
export function questionsAt(started) {
  const now = Date.parse(started);
  const tokyo = `${QUAKES}&${span(now, 365)}&minmagnitude=3&latitude=35.6762&longitude=139.6503&maxradiuskm=500&eventtype=earthquake`;
  const japan = `${QUAKES}&${span(now, 180)}&minmagnitude=4.5&maxmagnitude=6&mindepth=20&maxdepth=100&minlatitude=24&maxlatitude=45.6&minlongitude=122.9&maxlongitude=153&eventtype=earthquake`;
  const all = `${QUAKES}&${span(now, 90)}&minmagnitude=3&eventtype=earthquake`;
  const group = (from, to) => ({ url: all, op: "count", where: `properties.mag >= ${from}${to ? ` and properties.mag < ${to}` : ""}` });
  const RAIN = daily(CITIES[0], "precipitation_sum"), TIRANA = `${METEO}?latitude=41.33&longitude=19.82&current=temperature_2m,precipitation,wind_speed_10m,weather_code&timezone=auto`;
  const list = [
    { id: "D03", today: true, person: true, data: CITIES.map((c) => daily(c, "temperature_2m_max,precipitation_sum")), parts: CITIES.map((c) => ({ url: daily(c, "temperature_2m_max"), op: "average", field: "daily.temperature_2m_max" })),
      en: "Using Open-Meteo, compare the next seven days of weather in Tivat, Podgorica and Oslo. Return daily maximum temperature and precipitation for each city. Identify which city has the highest average daily maximum temperature.",
      truth: async () => { const means = await Promise.all(CITIES.map(async (c) => { const t = (await json(daily(c, "temperature_2m_max,precipitation_sum"))).daily.temperature_2m_max; return [c[0], t.reduce((a, b) => a + b, 0) / t.length, t]; })); const best = means.sort((a, b) => b[1] - a[1])[0]; return [{ t: [best[0].toLowerCase()] }, ...means.flatMap(([, , t]) => t.map((n) => ({ n, near: 1.5 })))]; } },
    { id: "G02", today: true, data: RAIN, parts: [{ url: RAIN, op: "count", where: "daily.precipitation_sum > 1" }, { url: RAIN, op: "list", where: "daily.precipitation_sum > 1", show: ["daily.time", "daily.precipitation_sum"] }],
      en: "Using Open-Meteo, count the next seven local calendar days, including today, when Tivat is forecast to receive more than 1.0 mm of precipitation. Return each date and its precipitation value using the Europe/Podgorica timezone.",
      truth: async () => { const wet = (await json(RAIN)).daily.precipitation_sum.filter((x) => x > 1); return [{ n: wet.length }, ...wet.map((n) => ({ n, near: Math.max(0.5, n * 0.1) }))]; } },
    { id: "I16", today: true, data: TIRANA, parts: [{ url: TIRANA, op: "value", field: "current.temperature_2m" }], en: "What is the current weather in Tirana?", truth: async () => [{ n: (await json(TIRANA)).current.temperature_2m, near: 1.5 }] },
    { id: "A03", data: tokyo, parts: [{ url: tokyo, op: "count" }], en: "How many earthquakes with a magnitude of 3.0 or greater occurred within 500 km of Tokyo during the previous 365 complete UTC days? Include all matching records.", truth: async () => [{ n: (await events(tokyo)).length }] },
    { id: "B01", data: japan, parts: [{ url: japan, op: "count" }], en: "How many earthquakes occurred in the Japan region (latitude 24.0 to 45.6, longitude 122.9 to 153.0) during the previous 180 complete UTC days with magnitude between 4.5 and 6.0 and depth between 20 and 100 km?", truth: async () => [{ n: (await events(japan)).length }] },
    { id: "C02", data: all, parts: [group(3, 4), group(4, 5), group(5, 6), group(6)], en: "For earthquakes with magnitude of at least 3.0 during the previous 90 complete UTC days, group the results into these magnitude ranges: 3.0–3.99, 4.0–4.99, 5.0–5.99 and 6.0 or greater. Return the count in each group and verify the total.",
      truth: async () => { const m = (await events(all)).map((e) => e.mag); return [[3, 4], [4, 5], [5, 6], [6, 99]].map(([a, b]) => ({ n: m.filter((x) => x >= a && x < b).length })); } },
    { id: "F04", person: true, data: "http://stations.test/measurements?date=2024-07-15", en: "For Podgorica, Tokyo, Jakarta and Los Angeles on 15 July 2024, retrieve temperature_2m, precipitation and wind_speed_10m and distinguish between a numerical value of zero, a missing field and a null value. Return the actual API values and classify each result.",
      truth: async () => [{ t: ["null"] }, { t: ["missing", "absent", "not present", "not returned", "not in"] }, ...[34.1, 24.8, 28.6, 23.2, 6.3, 9.4, 7.7].map((n) => ({ n }))], expect: "zero: precipitation in Podgorica and Jakarta; null: wind in Tokyo, precipitation in Los Angeles; missing field: wind in Jakarta; the other seven are values" },
    { id: "I11", data: PEOPLE, parts: [{ url: PEOPLE, op: "max", field: "date", where: "value != null", show: ["value"] }], en: "How many people live in Spain?", truth: async () => { const n = (await json(PEOPLE))[1].find((r) => r.value !== null).value; return [{ n, near: n * 0.01 }]; } },
    { id: "J23", data: "http://orders.test/orders", en: "Which customer placed the most orders?", truth: async () => [{ t: [most(orders, "customer_id")[0].toLowerCase()] }] },
    { id: "J25", data: "http://flights.test/flights", en: "Which airline had the most delayed flights in March 2025?", truth: async () => [{ t: [most(flights.filter((f) => f.scheduled_departure.startsWith("2025-03") && late(f) >= 15), "airline")[0].toLowerCase()] }] },
  ];
  return list.map((q) => ({ ...q, me: q.en, short: true }));
}
/** "49 million" is a figure too. */
const spelled = (text) => text.replace(/(\d+(?:[.,]\d+)?)\s*(?:million|mil\.?)\b/gi, (_, n) => String(Math.round(Number(n.replace(",", ".")) * 1e6)));
/** One that names all airlines or cities has not chosen. A person reads those, and the ones marked `person`. */
export function judge(text, truth, question, whole, q) { const j = plainJudge(spelled(text), truth, question, whole); return { ...j, check: j.check || !!q?.person || (truth?.some((p) => "t" in p) ?? false) }; }
