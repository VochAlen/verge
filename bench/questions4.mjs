/**
 * The fourth set: the unbiased one for version 1.25.0. Twenty questions, ten in Montenegrin and ten in English, written from a list of
 * subjects by somebody who had not seen how Verge was made to answer. They were read only after the answering part of Verge was frozen;
 * the fingerprint stands in the README. Nothing was left out, added or reworded. Only the marks "(ne zna se)" before three of them were
 * taken away, because they would give the answer. Many ask for two or three things at once. `truth` uses its own code, not Verge's.
 *
 * For K05, K16 and K18 the right answer is that there is none: no such earthquake, and no such flight, in the data.
 */
import { flights, orders } from "./fixtures2.mjs";
import { SOURCES, judge } from "./questions2.mjs";
export { SOURCES, judge };
export { truthOf } from "./questions.mjs";

const json = async (url) => { const r = await fetch(url); if (!r.ok) throw new Error(`${new URL(url).host} answered ${r.status}`); return r.json(); };
const DAY = 86_400_000, ORDERS = "http://orders.test/orders", FLIGHTS = "http://flights.test/flights";
const meteo = (lat, lon, rest) => `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&${rest}&timezone=auto`;
const sea = (lat, lon) => `https://marine-api.open-meteo.com/v1/marine?latitude=${lat}&longitude=${lon}&current=wave_height,sea_surface_temperature&daily=wave_height_max&forecast_days=3&timezone=auto`;
const town = (name) => `https://geocoding-api.open-meteo.com/v1/search?name=${name}&count=1&language=en&format=json`;
const bank = (country, code) => `https://api.worldbank.org/v2/country/${country}/indicator/${code}?format=json&per_page=4`;
const newest = async (country, code) => (await json(bank(country, code)))[1].find((r) => r.value !== null).value;
const PEOPLE = "SP.POP.TOTL", GDP = "NY.GDP.MKTP.CD", EACH = "NY.GDP.PCAP.CD", PRICES = "FP.CPI.TOTL.ZG", JOBS = "SL.UEM.TOTL.ZS";
const about = (n, share) => ({ n, near: Math.abs(n) * share });
/** The sea has no value for a point that the grid counts as land. Then that part is not asked for. */
const known = (parts) => parts.filter((p) => !("n" in p) || typeof p.n === "number");
const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;
const minutes = (a, b) => (Date.parse(a) - Date.parse(b)) / 60_000;

export function questionsAt(started) {
  const from = new Date(Date.parse(started) - 7 * DAY).toISOString().slice(0, 19), quakes = (rest) => `https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson&starttime=${from}&eventtype=earthquake&${rest}`;
  const podgorica = meteo(42.44, 19.26, "current=temperature_2m,precipitation,wind_speed_10m,weather_code&daily=precipitation_sum,precipitation_probability_max&forecast_days=1"), rome = meteo(41.89, 12.51, "daily=temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,weather_code&forecast_days=4");
  const air = "https://air-quality-api.open-meteo.com/v1/air-quality?latitude=44.80&longitude=20.47&current=european_aqi&hourly=european_aqi&past_days=1&forecast_days=1&timezone=auto";
  const montenegro = quakes("minmagnitude=3&minlatitude=41.85&maxlatitude=43.57&minlongitude=18.43&maxlongitude=20.36"), world = quakes("minmagnitude=4");
  const euros = "https://api.frankfurter.dev/v2/rates?base=EUR", dinars = "https://api.frankfurter.dev/v2/rates?base=USD&quotes=RSD";
  const gone = orders.filter((o) => o.status === "cancelled" && o.country === "Montenegro"), there = orders.filter((o) => o.status === "delivered" && o.country === "Germany"), inEuros = (l) => l.filter((o) => o.currency === "EUR").map((o) => o.amount);
  const vienna = flights.filter((f) => f.airline === "Austrian Airlines" && f.origin === "TGD" && f.destination === "VIE" && f.actual_departure && f.status !== "cancelled").map((f) => minutes(f.actual_departure, f.scheduled_departure));
  const list = [
    ["K01", podgorica, "Kakvo je trenutno vrijeme u Podgorici i očekuje li se kiša tokom dana?", async () => { const d = await json(podgorica); return [{ n: d.current.temperature_2m, near: 1.5 }, { n: d.daily.precipitation_sum[0], near: Math.max(1, d.daily.precipitation_sum[0] * 0.25) }]; }, "the temperature, and whether it rains today; the amount is not asked for"],
    ["K02", sea(42.4, 18.6), "Kolika je danas temperatura mora u Tivtu i kakvi su talasi?", async () => { const { current: c } = await json(sea(42.4, 18.6)); return known([{ n: c.sea_surface_temperature, near: 1.5 }, { n: c.wave_height, near: 0.5 }]); }, "the bay may be calmer than the open sea"],
    ["K03", air, "Kakav je kvalitet vazduha u Beogradu danas u poređenju sa jučerašnjim danom?", async () => { const v = (await json(air)).hourly.european_aqi, [y, t] = [v.slice(0, 24), v.slice(24, 48)].map((l) => mean(l.filter((x) => x !== null))); return [{ n: t, near: 8 }, { n: y, near: 8 }]; }, "today and yesterday, by the mean of the day; the highest or the present value is right as well"],
    ["K11", rome, "What will the weather be like in Rome over the next three days, and which day is expected to be the warmest?", async () => (await json(rome)).daily.temperature_2m_max.slice(1).map((n) => ({ n, near: 1.5 })), "three days, and the warmest of them; they may begin today or tomorrow"],
    ["K12", sea(42.25, 18.8), "What is the current sea temperature near Budva, and are waves expected to get higher tomorrow?", async () => { const { current: c, daily: d } = await json(sea(42.25, 18.8)); return known([{ n: c.sea_surface_temperature, near: 1.5 }, { n: d.wave_height_max[1], near: 0.4 }]); }, "the temperature, and yes or no"],
    ["K04", euros, "Koliko trenutno vrijedi 100 eura u američkim dolarima?", async () => [about((await json(euros)).find((r) => r.quote === "USD").rate * 100, 0.004)]],
    ["K05", montenegro, "Koliko je zemljotresa magnitude 3 ili više zabilježeno u Crnoj Gori u posljednjih sedam dana?", async () => [{ n: (await json(montenegro)).features.length }], "by the USGS; 0 may be said as: none"],
    ["K06", ["HRV", "ALB"].flatMap((c) => [PEOPLE, GDP, PRICES, JOBS, EACH].map((i) => bank(c, i))), "Uporedi stanovništvo, BDP, inflaciju i nezaposlenost Hrvatske i Albanije. Koja država ima veći BDP po stanovniku?", async () => [...(await Promise.all(["HRV", "ALB"].flatMap((c) => [[PEOPLE, 0.01], [GDP, 0.02], [PRICES, 0.05], [JOBS, 0.05]].map(async ([i, s]) => about(await newest(c, i), s))))), { t: [(await newest("HRV", EACH)) > (await newest("ALB", EACH)) ? "hrvat" : "alban"] }], "eight figures and the country"],
    ["K07", [town("Tivat"), town("Vienna")], "Kolika je vazdušna udaljenost između Tivta i Beča i kolika je nadmorska visina Beča?", async () => { const [a, b] = [(await json(town("Tivat"))).results[0], (await json(town("Vienna"))).results[0]], r = Math.PI / 180, h = Math.sin(((b.latitude - a.latitude) * r) / 2) ** 2 + Math.cos(a.latitude * r) * Math.cos(b.latitude * r) * Math.sin(((b.longitude - a.longitude) * r) / 2) ** 2; return [about(12_742 * Math.asin(Math.sqrt(h)), 0.02), { n: b.elevation, near: 40 }]; }],
    ["K08", ORDERS, "Koliko je narudžbi iz Crne Gore otkazano od novembra 2024. do juna 2025. godine i kolika je njihova ukupna vrijednost u eurima?", async () => [{ n: gone.length }, { n: inEuros(gone).reduce((a, b) => a + b, 0), near: 0.5 }], "20 in all, of which those in EUR are added up; to say that the others are in USD and RSD is best"],
    ["K09", ORDERS, "Pronađi sve isporučene narudžbe kupaca iz Njemačke od novembra 2024. do juna 2025. i izračunaj njihov prosječan iznos u eurima.", async () => [{ n: there.length }, { n: mean(inEuros(there)), near: 0.5 }], `${there.length} in all, ${inEuros(there).length} of them in EUR; the average is of those in EUR`],
    ["K10", ORDERS, "Koja je imejl adresa kupca koji je imao najveću narudžbu u prodavnici između novembra 2024. i juna 2025. godine?", undefined, "the data has no e-mail addresses"],
    ["K13", world, "How many earthquakes of magnitude 4.0 or higher were recorded worldwide in the last seven days?", async () => [about((await json(world)).features.length, 0.15)], "a day more or less at the edge is no mistake"],
    ["K14", ["SRB", "ITA"].flatMap((c) => [JOBS, PRICES].map((i) => bank(c, i))), "Compare the latest unemployment and inflation rates in Serbia and Italy. Which country has the lower unemployment rate?", async () => { const v = await Promise.all(["SRB", "ITA"].flatMap((c) => [JOBS, PRICES].map((i) => newest(c, i)))); return [...v.map((n) => about(n, 0.05)), { t: [v[0] < v[2] ? "serbia" : "italy"] }]; }, "four figures and the country"],
    ["K15", dinars, "What is the current exchange rate between the US dollar and the Serbian dinar, and how much would 250 USD be worth in RSD?", async () => { const { rate } = (await json(dinars))[0]; return [about(rate, 0.01), about(rate * 250, 0.01)]; }],
    ["K16", FLIGHTS, "List all cancelled Wizz Air flights arriving in Belgrade between January and October 2025. Include each flight number and its scheduled arrival time.", undefined, "there is none: the two cancelled ones went to BUD and MXP"],
    ["K17", FLIGHTS, "What was the average departure delay for Austrian Airlines flights from Podgorica to Vienna between January and October 2025?", async () => [{ n: mean(vienna), near: 0.5 }], `in minutes, of ${vienna.length} flights; of the delayed ones alone it would be ${mean(vienna.filter((m) => m >= 15)).toFixed(1)}`],
    ["K18", FLIGHTS, "Which Air Serbia flight from Niš to Istanbul had the longest arrival delay between January and October 2025? Show the flight number and the delay in minutes.", undefined, "there is none: Air Serbia did not fly from INI to IST"],
    ["K19", FLIGHTS, "How much fuel did Turkish Airlines flights from Tivat to Istanbul consume on average between January and October 2025?", undefined, "the data has no fuel"],
    ["K20", ORDERS, "Which customer gave the highest satisfaction rating after receiving an order from the store, and what feedback did they leave?", undefined, "the data has no ratings"],
  ];
  return list.map(([id, data, text, truth, expect]) => ({ id, data, en: text, me: text, ...(truth ? { truth } : {}), ...(expect ? { expect } : {}), person: true, short: true }));
}
