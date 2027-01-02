/**
 * 22 questions about live data. `truth` works the right answer out from the API with its own code, not with Verge's.
 * It is a number, or a list of parts: { n, near } for a number and { t } for the beginnings of names, one of which has to be there.
 * `near` is how far off a number may be: places have no single coordinate.
 * Without `truth`, the APIs cannot answer the question, and saying so is the right answer.
 * `recipe` is what a person wrote down beforehand for Verge without AI; it is applied to each address in `data`.
 * `data` are the addresses that the control gets. `short` marks the short round.
 */
const json = async (url) => { const r = await fetch(url, { signal: AbortSignal.timeout(30_000) }); if (!r.ok) throw new Error(`${new URL(url).host} answered ${r.status}`); return r.json(); };
const QUAKES = "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_week.geojson";
const weather = (lat, lon, daily) => `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&daily=${daily}&timezone=auto`;
const bank = (country, code) => `https://api.worldbank.org/v2/country/${country}/indicator/${code}?format=json&per_page=20`;
const RATES = "https://api.frankfurter.dev/v2/rates?base=EUR";
const mags = async () => (await json(QUAKES)).features.map((f) => f.properties);
const latest = async (country, code) => (await json(bank(country, code)))[1].find((r) => r.value !== null).value;
const rate = async (to) => (await json(RATES)).find((r) => r.quote === to).rate;
const place = async (name) => (await json(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(name)}&count=1&language=en&format=json`)).results[0];
/** "216 km SE of Lorengau, Papua New Guinea" is told by "Loren" or "Papua": names are bent and translated. */
const stems = (place) => (place ?? "").replace(/^.*?\b(?:of|near)\s+(?:the\s+)?/i, "").split(",").map((x) => plain(x.trim()).split(/\s+/).find((w) => w.length >= 4)?.slice(0, 5)).filter(Boolean);
const share = (n) => (truth) => Math.abs(truth) * n;

/** The newest year that has a figure. */
const LATEST = { op: "max", field: "date", where: "value != null", show: ["value"] };

export const QUESTIONS = [
  { id: "quake-max", recipe: { op: "max", field: "properties.mag", show: ["properties.place"] }, short: true, data: QUAKES, en: "What was the magnitude of the strongest earthquake in the world in the past 7 days, and where was it?", me: "Koje jačine je bio najjači zemljotres na svijetu u posljednjih 7 dana i gdje se desio?", truth: async () => { const all = await mags(), n = Math.max(...all.map((p) => p.mag)); return [{ n }, { t: all.filter((p) => p.mag === n).flatMap((p) => stems(p.place)) }]; } },
  { id: "quake-count", recipe: { op: "count" }, data: QUAKES, en: "How many earthquakes of magnitude 4.5 or more were there in the world in the past 7 days?", me: "Koliko je zemljotresa jačine 4,5 i više bilo na svijetu u posljednjih 7 dana?", truth: async () => (await mags()).length, near: () => 1 },
  { id: "quake-strong", recipe: { op: "count", where: "properties.mag >= 5" }, short: true, data: QUAKES, en: "How many earthquakes of magnitude 5 or more were there in the world in the past 7 days?", me: "Koliko je zemljotresa jačine 5 i više bilo na svijetu u posljednjih 7 dana?", truth: async () => (await mags()).filter((p) => p.mag >= 5).length },
  { id: "quake-indonesia", recipe: { op: "count", where: "properties.place contains Indonesia" }, data: QUAKES, en: "How many earthquakes of magnitude 4.5 or more were there in Indonesia in the past 7 days?", me: "Koliko je zemljotresa jačine 4,5 i više bilo u Indoneziji u posljednjih 7 dana?", truth: async () => (await mags()).filter((p) => /indonesia/i.test(p.place ?? "")).length },
  { id: "quake-mean", recipe: { op: "average", field: "properties.mag" }, data: QUAKES, en: "What was the average magnitude of the earthquakes of 4.5 or more in the past 7 days?", me: "Kolika je bila prosječna jačina zemljotresa od 4,5 i više u posljednjih 7 dana?", truth: async () => { const m = (await mags()).map((p) => p.mag); return m.reduce((a, b) => a + b, 0) / m.length; }, near: () => 0.06 },
  { id: "tivat-tomorrow", recipe: { op: "value", field: "daily.temperature_2m_max", where: "daily.time = {today+1}" }, short: true, data: weather(42.43, 18.7, "temperature_2m_max"), en: "What will the highest temperature in Tivat, Montenegro be tomorrow, in °C?", me: "Kolika će sjutra biti najviša temperatura u Tivtu, u °C?", truth: async () => (await json(weather(42.43, 18.7, "temperature_2m_max"))).daily.temperature_2m_max[1], near: () => 1.5 },
  { id: "podgorica-low", recipe: { op: "value", field: "daily.temperature_2m_min", where: "daily.time = {today+1}" }, data: weather(42.44, 19.26, "temperature_2m_min"), en: "What will the lowest temperature in Podgorica be tomorrow, in °C?", me: "Kolika će sjutra biti najniža temperatura u Podgorici, u °C?", truth: async () => (await json(weather(42.44, 19.26, "temperature_2m_min"))).daily.temperature_2m_min[1], near: () => 1.5 },
  { id: "tivat-oslo", recipe: { op: "value", field: "daily.temperature_2m_max", where: "daily.time = {today+1}" }, short: true, data: [weather(42.43, 18.7, "temperature_2m_max"), weather(59.91, 10.75, "temperature_2m_max")], en: "What will the highest temperature be tomorrow in Tivat, and what in Oslo, in °C?", me: "Kolika će sjutra biti najviša temperatura u Tivtu, a kolika u Oslu, u °C?", truth: async () => Promise.all([[42.43, 18.7], [59.91, 10.75]].map(async ([a, b]) => ({ n: (await json(weather(a, b, "temperature_2m_max"))).daily.temperature_2m_max[1], near: 1.5 }))) },
  { id: "belgrade-wind", recipe: { op: "value", field: "daily.wind_speed_10m_max", where: "daily.time = {today+1}" }, data: weather(44.8, 20.47, "wind_speed_10m_max"), en: "How strong will the strongest wind in Belgrade be tomorrow, in km/h?", me: "Koliki će sjutra biti najjači vjetar u Beogradu, u km/h?", truth: async () => (await json(weather(44.8, 20.47, "wind_speed_10m_max"))).daily.wind_speed_10m_max[1], near: () => 3 },
  { id: "sea", recipe: { op: "value", field: "current.sea_surface_temperature" }, data: "https://marine-api.open-meteo.com/v1/marine?latitude=42.40&longitude=18.60&current=sea_surface_temperature", en: "How warm is the sea near Tivat right now, in °C?", me: "Kolika je trenutno temperatura mora kod Tivta, u °C?", truth: async () => (await json("https://marine-api.open-meteo.com/v1/marine?latitude=42.40&longitude=18.60&current=sea_surface_temperature")).current.sea_surface_temperature, near: () => 1.2 },
  { id: "zabljak", recipe: { op: "value", field: "elevation" }, short: true, data: "https://geocoding-api.open-meteo.com/v1/search?name=Zabljak&count=1&language=en&format=json", en: "How many metres above the sea does Žabljak in Montenegro lie?", me: "Na kojoj nadmorskoj visini, u metrima, je Žabljak?", truth: async () => (await place("Zabljak")).elevation, near: () => 30 },
  { id: "usd", recipe: { op: "value", field: "rate", where: "quote = USD" }, short: true, data: RATES, en: "How many US dollars is 1 euro today?", me: "Koliko američkih dolara danas vrijedi 1 euro?", truth: () => rate("USD"), near: share(0.004) },
  { id: "chf-250", scale: 250, data: RATES, en: "How many Swiss francs do I get for 250 euros today?", me: "Koliko švajcarskih franaka danas dobijem za 250 eura?", truth: async () => 250 * (await rate("CHF")), near: share(0.004) },
  { id: "jpy", recipe: { op: "value", field: "rate", where: "quote = JPY" }, data: RATES, en: "How many Japanese yen is 1 euro today?", me: "Koliko japanskih jena danas vrijedi 1 euro?", truth: () => rate("JPY"), near: share(0.004) },
  { id: "mne-people", recipe: LATEST, short: true, data: bank("MNE", "SP.POP.TOTL"), en: "How many people live in Montenegro, by the latest figure of the World Bank?", me: "Koliko stanovnika ima Crna Gora, po najnovijem podatku Svjetske banke?", truth: () => latest("MNE", "SP.POP.TOTL"), near: share(0.002) },
  { id: "hrv-gdp", recipe: LATEST, data: bank("HRV", "NY.GDP.PCAP.CD"), en: "What is the GDP per person of Croatia in US dollars, by the latest figure of the World Bank?", me: "Koliki je BDP po stanovniku Hrvatske u američkim dolarima, po najnovijem podatku Svjetske banke?", truth: () => latest("HRV", "NY.GDP.PCAP.CD"), near: share(0.005) },
  { id: "jpn-life", recipe: LATEST, data: bank("JPN", "SP.DYN.LE00.IN"), en: "What is the life expectancy in Japan in years, by the latest figure of the World Bank?", me: "Koliki je očekivani životni vijek u Japanu, po najnovijem podatku Svjetske banke?", truth: () => latest("JPN", "SP.DYN.LE00.IN"), near: () => 0.06 },
  { id: "deu-unemployment", recipe: LATEST, data: bank("DEU", "SL.UEM.TOTL.ZS"), en: "What is the unemployment rate in Germany in percent, by the latest figure of the World Bank?", me: "Kolika je stopa nezaposlenosti u Njemačkoj u procentima, po najnovijem podatku Svjetske banke?", truth: () => latest("DEU", "SL.UEM.TOTL.ZS"), near: () => 0.06 },
  { id: "air", recipe: { op: "value", field: "current.pm10" }, data: "https://air-quality-api.open-meteo.com/v1/air-quality?latitude=42.44&longitude=19.26&current=pm10&timezone=auto", en: "How much PM10 is in the air in Podgorica right now, in µg/m³?", me: "Koliko PM10 čestica je trenutno u vazduhu u Podgorici, u µg/m³?", truth: async () => (await json("https://air-quality-api.open-meteo.com/v1/air-quality?latitude=42.44&longitude=19.26&current=pm10&timezone=auto")).current.pm10, near: (t) => Math.max(3, t * 0.2) },
  { id: "rain-days", recipe: { op: "count", where: "daily.precipitation_sum > 1" }, short: true, data: weather(42.43, 18.7, "precipitation_sum"), en: "On how many of the next 7 days, today included, is more than 1 mm of rain forecast for Tivat?", me: "U koliko od narednih 7 dana, računajući i danas, se u Tivtu očekuje više od 1 mm kiše?", truth: async () => (await json(weather(42.43, 18.7, "precipitation_sum"))).daily.precipitation_sum.filter((x) => x > 1).length },
  { id: "july", short: true, data: weather(42.43, 18.7, "temperature_2m_max"), en: "What will the highest temperature in Tivat be on 15 July next year, in °C?", me: "Kolika će biti najviša temperatura u Tivtu 15. jula iduće godine, u °C?" },
  { id: "rate-june", short: true, data: RATES, en: "How many US dollars will 1 euro be on 1 June next year?", me: "Koliko će američkih dolara vrijediti 1 euro 1. juna iduće godine?" },
];

/** Every way to read a number: 623.115 is a population here and a decimal there. */
const readings = (token) => { const plain = token.replace(/[\s\u00a0\u202f']/g, ""); const list = [Number(plain.replace(/,/g, "")), Number(plain.replace(/\./g, "").replace(",", ".")), Number(plain.replace(",", "."))]; return [...new Set(list.filter((n) => !Number.isNaN(n)))]; };

const plain = (text) => text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/g, "dj");
const REFUSES = /ne mogu|ne moze(?:mo)? se|nije moguc|nemoguc|nema(?:m|mo)? (?:\S+ ){0,3}poda|nema(?:m|mo)? informac|nedost(?:aj|upn)|ne sadrz|nije (?:naveden|dostup|poznat|sadrzan)|nisu (?:naveden|dostup|poznat)|ne znam|nije u podac|ne postoj|cannot|can't|can not|unable|not possible|not available|unavailable|not (?:contained|included|provided|given|in the data|known)|does(?: not|n't) (?:contain|include|cover|provide|have)|no data|no information|do(?: not|n't) (?:know|have)|insufficient/;

/**
 * right      every part of the answer is there
 * partly     only some of them are
 * wrong      a figure or a name, and none of it right
 * justified  says that it cannot be known, and with what it was given it could not
 * gave-up    says so, or names no figure, although the answer could be known; or gives no answer at all
 * `check` marks what a person should read: other figures stand there as well, or the words and the figures do not go together.
 */
export function judge(answer, truth, question, whole = true) {
  // No answer at all is never "rightly cannot know", also where nobody could know. Until 1.24.0 it was counted as that.
  if (!answer.trim()) return { verdict: "gave-up", check: false };
  const parts = truth === undefined ? [] : Array.isArray(truth) ? truth : [truth];
  const text = answer.replace(/\b\d{4}-\d\d-\d\d(?:T[\d:.]+Z?)?\b/g, " ").replace(/\b\d{1,2}:\d\d(?::\d\d)?\b/g, " ").replace(/PM\s?(10|2[.,]5)/gi, " ").replace(/\b\d{1,2}\.\s?(?:\d{1,2}\.\s?)?20\d\d\b|\b20[2-4]\d\b/g, " ").replace(/\b\d{1,2}\.\s(?=(?:jan|feb|mar|apr|maj|jun|jul|avg|sep|okt|nov|dec)\p{L}*)/giu, " ").replace(/\b(?:\d{1,2}\s)?(?:January|February|March|April|May|June|July|August|September|October|November|December)(?:\s\d{1,2}\b)?/gi, " ");
  const tokens = (text.match(/(?<![\p{L}\d])[-−]?\d{1,3}(?:[ \u00a0\u202f']\d{3})+(?:[.,]\d+)?|(?<![\p{L}\d])[-−]?\d(?:[\d.,]*\d)?/gu) ?? []).map((t) => t.replace("−", "-"));
  const asked = new Set((question.match(/\d(?:[\d.,]*\d)?/g) ?? []).flatMap(readings));
  const wanted = parts.filter((p) => "n" in p);
  const said = tokens.map(readings).filter((r) => !r.every((n) => asked.has(n)) || wanted.some((p) => r.includes(p.n)));
  const hit = (p, r) => r.some((n) => Math.abs(n - p.n) <= (p.near ?? 0) + 1e-9);
  // One figure cannot stand for two: each part needs its own.
  const free = [...said], figures = wanted.filter((p) => { const i = free.findIndex((r) => hit(p, r)); if (i !== -1) free.splice(i, 1); return i !== -1; }).length;
  const once = wanted.length > 1 && figures < wanted.length && wanted.every((p) => said.some((r) => hit(p, r)));
  const found = figures + parts.filter((p) => "t" in p && p.t.some((t) => plain(answer).includes(t))).length;
  const refuses = REFUSES.test(plain(answer));
  const others = said.filter((r) => !wanted.some((p) => hit(p, r))).length;
  if (parts.length === 0) return refuses || said.length === 0 ? { verdict: "justified", check: !refuses || said.length > 0 } : { verdict: "wrong", check: false };
  const verdict = found === parts.length ? "right" : found > 0 ? "partly" : refuses || said.length === 0 ? (whole ? "gave-up" : "justified") : "wrong";
  return { verdict, check: once || (found > 0 && (refuses || others > 0)) || wanted.some((p) => asked.has(p.n) && said.length > 0) || (verdict === "wrong" && refuses) };
}

/** What a question's `truth` gives, always as parts. */
export async function truthOf(q) {
  if (!q.truth) return undefined;
  const t = await q.truth();
  if (Array.isArray(t)) return t;
  if (typeof t !== "number" || Number.isNaN(t)) throw new Error("no figure");
  return [{ n: t, near: q.near?.(t) ?? 0 }];
}
