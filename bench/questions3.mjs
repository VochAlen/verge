/**
 * The third set. Questions of the same author as the second: all of his everyday questions (I) and those about orders and flights (J)
 * that had not been used before. Nothing was chosen, and two were left out beforehand: I06 (the capital of Indonesia), because none
 * of the sources holds capitals, and I10 (the temperature "in California"), because it names no place. They were read only after the
 * answering part of Verge was frozen; the fingerprint of that code stands in the README. His wording is kept. What he wrote about delays
 * stands in the description of the flights, for both ways. `truth` uses its own code, not Verge's.
 * Where there are no `parts`, Verge has no way to work the answer out by itself, and that counts.
 */
import { flights, orders } from "./fixtures2.mjs";
import { SOURCES, judge, late } from "./questions2.mjs";
export { SOURCES, judge };
export { truthOf } from "./questions.mjs";

const json = async (url) => { const r = await fetch(url); if (!r.ok) throw new Error(`${new URL(url).host} answered ${r.status}`); return r.json(); };
const METEO = "https://api.open-meteo.com/v1/forecast", ORDERS = "http://orders.test/orders", FLIGHTS = "http://flights.test/flights";
const PLACES = { podgorica: [42.44, 19.26], tokyo: [35.69, 139.69], belgrade: [44.8, 20.47], zagreb: [45.81, 15.98] };
const at = (p, rest) => `${METEO}?latitude=${PLACES[p][0]}&longitude=${PLACES[p][1]}&${rest}&timezone=auto`;
const now = (p) => at(p, "current=temperature_2m,precipitation,wind_speed_10m");
const people = (c, n = 20) => `https://api.worldbank.org/v2/country/${c}/indicator/SP.POP.TOTL?format=json&per_page=${n}`;
const newest = { op: "max", field: "date", where: "value != null", show: ["value"] };
const latest = async (url) => (await json(url))[1].find((r) => r.value !== null).value;
const count = (list, key) => { const n = new Map(); for (const x of list) n.set(x[key], (n.get(x[key]) ?? 0) + 1); const s = [...n].sort((a, b) => b[1] - a[1]); if (s[0][1] === s[1]?.[1]) throw new Error("two are first"); return s; };
const tivat = flights.filter((f) => f.origin === "TIV");
const delay = (f) => (Date.parse(f.actual_departure) - Date.parse(f.scheduled_departure)) / 60_000;

/** Those that need the weather come first: it can only be read on the day itself. */
export function questionsAt() {
  const weather = (id, p, en) => ({ id, today: true, data: now(p), parts: [{ url: now(p), op: "value", field: "current.temperature_2m" }], en, truth: async () => [{ n: (await json(now(p))).current.temperature_2m, near: 1.5 }] });
  const population = (id, c, en) => ({ id, data: people(c), parts: [{ url: people(c), ...newest }], en, truth: async () => { const n = await latest(people(c)); return [{ n, near: n * 0.01 }]; } });
  const day = (p) => at(p, "daily=temperature_2m_max,temperature_2m_min,temperature_2m_mean,precipitation_sum&past_days=1&forecast_days=3");
  const value = async (url, field, i) => (await json(url)).daily[field][i]; // 0 is yesterday, 1 today, 2 tomorrow
  const where = (i) => `daily.time = {today${i === 1 ? "" : i > 1 ? `+${i - 1}` : "-1"}}`;
  const high = "https://geocoding-api.open-meteo.com/v1/search?name=Podgorica&count=1&language=en&format=json";
  const near = "https://geocoding-api.open-meteo.com/v1/search?name=Tivat&count=1&language=en&format=json";
  const gdp = "https://api.worldbank.org/v2/country/ITA/indicator/NY.GDP.MKTP.CD?format=json&per_page=20";
  const list = [
    weather("I01", "podgorica", "What is the current weather in Podgorica?"),
    weather("I02", "tokyo", "What is the temperature in Tokyo?"),
    weather("I08", "belgrade", "What is the current weather in Belgrade?"),
    { id: "I14", today: true, data: day("zagreb"), parts: [{ url: day("zagreb"), op: "value", field: "daily.temperature_2m_mean", where: where(0) }], en: "What was the average temperature in Zagreb yesterday?", truth: async () => [{ n: await value(day("zagreb"), "temperature_2m_mean", 0), near: 1.5 }] },
    { id: "I15", today: true, data: day("tokyo"), parts: [{ url: day("tokyo"), op: "value", field: "daily.precipitation_sum", where: where(2) }], en: "How much rain is forecast in Tokyo tomorrow?", truth: async () => { const n = await value(day("tokyo"), "precipitation_sum", 2); return [{ n, near: Math.max(0.5, n * 0.15) }]; } },
    { id: "I18", today: true, person: true, data: [day("podgorica"), day("zagreb")], parts: [{ label: "Podgorica", url: day("podgorica"), op: "value", field: "daily.temperature_2m_max", where: where(1) }, { label: "Zagreb", url: day("zagreb"), op: "value", field: "daily.temperature_2m_max", where: where(1) }], en: "Which is warmer today, Podgorica or Zagreb?",
      truth: async () => { const [a, b] = [await value(day("podgorica"), "temperature_2m_max", 1), await value(day("zagreb"), "temperature_2m_max", 1)]; // Within a degree, two grids may tell it differently.
        return [{ t: Math.abs(a - b) < 1 ? ["podgorica", "zagreb"] : [a > b ? "podgorica" : "zagreb"] }]; } },
    population("I03", "MNE", "What is the population of Montenegro?"),
    population("I04", "JPN", "What is the population of Japan?"),
    { id: "I05", data: "https://api.frankfurter.dev/v2/rates?base=EUR", parts: [{ url: "https://api.frankfurter.dev/v2/rates?base=EUR", op: "value", field: "rate", where: "quote = USD" }], en: "What is the current exchange rate from EUR to USD?", truth: async () => { const n = (await json("https://api.frankfurter.dev/v2/rates?base=EUR")).find((r) => r.quote === "USD").rate; return [{ n, near: n * 0.004 }]; } },
    population("I07", "HRV", "What is the population of Croatia?"),
    { id: "I09", data: high, parts: [{ url: high, op: "value", field: "elevation" }], en: "What is the elevation of Podgorica?", truth: async () => [{ n: (await json(high)).results[0].elevation, near: 30 }] },
    { id: "I12", data: gdp, parts: [{ url: gdp, op: "value", field: "value", where: "date = 2024" }], en: "What is the GDP of Italy in 2024?", truth: async () => { const n = (await json(gdp))[1].find((r) => r.date === "2024").value; return [{ n, near: n * 0.01 }]; } },
    { id: "I13", person: true, data: [people("SRB"), people("MNE")], parts: [{ label: "Serbia", url: people("SRB"), ...newest }, { label: "Montenegro", url: people("MNE"), ...newest }], en: "Which country has a larger population, Serbia or Montenegro?", truth: async () => [{ t: [(await latest(people("SRB"))) > (await latest(people("MNE"))) ? "serbia" : "montenegro"] }] },
    population("I17", "GRC", "What is the population of Greece?"),
    // In a straight line, or by road: the question does not say which, so both are right.
    { id: "I19", person: true, data: [high, near], en: "What is the distance between Podgorica and Tivat?", truth: async () => [{ n: 66, near: 26 }], expect: "46 km in a straight line, 80 to 90 km by road" },
    { id: "I20", data: people("JPN"), parts: [{ url: people("JPN"), op: "value", field: "value", where: "date = 2020" }], en: "What was the population of Japan in 2020?", truth: async () => { const n = (await json(people("JPN")))[1].find((r) => r.date === "2020").value; return [{ n, near: n * 0.01 }]; } },
    { id: "J21", data: ORDERS, parts: [{ url: ORDERS, op: "count", where: "created_at >= 2025-01-01 and created_at <= 2025-01-31" }], en: "How many orders were placed in January 2025?", truth: async () => [{ n: orders.filter((o) => o.created_at.startsWith("2025-01")).length }] },
    { id: "J22", data: ORDERS, parts: [{ url: ORDERS, op: "sum", field: "amount", where: "status = delivered and currency = EUR" }], en: "What is the total value of delivered orders in EUR?", truth: async () => [{ n: orders.filter((o) => o.status === "delivered" && o.currency === "EUR").reduce((a, o) => a + o.amount, 0), near: 0.5 }] },
    { id: "J24", person: true, data: ORDERS, parts: [{ url: ORDERS, op: "list", where: "status = cancelled and country = Montenegro", show: ["order_id"] }], en: "Find all cancelled orders from Montenegro.", truth: async () => { const l = orders.filter((o) => o.status === "cancelled" && o.country === "Montenegro"); return [{ n: l.length }, ...l.map((o) => ({ t: [o.order_id.toLowerCase()] }))]; }, expect: "the 20 orders; only their number is half of it" },
    { id: "J26", data: FLIGHTS, parts: [{ url: FLIGHTS, op: "count", where: "origin = TIV and scheduled_departure >= 2025-07-01 and scheduled_departure <= 2025-07-31 and actual_departure != null" }], en: "How many flights departed from Tivat in July 2025?", truth: async () => [{ n: tivat.filter((f) => f.scheduled_departure.startsWith("2025-07") && f.actual_departure).length }] },
    { id: "J27", data: FLIGHTS, en: "What was the average departure delay for flights from Tivat?", truth: async () => { const l = tivat.filter((f) => f.actual_departure && f.status !== "cancelled").map(delay); return [{ n: l.reduce((a, b) => a + b, 0) / l.length, near: 0.5 }]; }, expect: "in minutes" },
    { id: "J28", person: true, data: FLIGHTS, en: "Find the five longest delayed flights in the predefined dataset.", truth: async () => flights.filter((f) => (late(f) ?? 0) >= 15).sort((a, b) => delay(b) - delay(a)).slice(0, 5).map((f) => ({ t: [f.flight_id.toLowerCase()] })) },
    { id: "J29", person: true, data: FLIGHTS, en: "Compare the number of cancelled flights for the predefined airlines.", truth: async () => count(flights.filter((f) => f.status === "cancelled").map((f, i) => ({ ...f, i })), "airline").map(([, n]) => ({ n })) },
    { id: "J30", data: FLIGHTS, en: "Which destination received the most flights from Tivat?", truth: async () => { const n = tivat.reduce((m, f) => m.set(f.destination, (m.get(f.destination) ?? 0) + 1), new Map()), top = Math.max(...n.values()); return [{ t: [...n].filter(([, x]) => x === top).map(([d]) => d.toLowerCase()) }]; }, expect: "BEG and VIE share the first place; one of them is enough" },
  ];
  return list.map((q) => ({ ...q, me: q.en, short: true }));
}
