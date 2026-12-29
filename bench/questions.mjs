/**
 * 20 questions about live data. `truth` works the right answer out from the API with its own code, not with Verge's,
 * at the moment of the question. `near` is how far off a number may be: places have no single coordinate.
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
const share = (n) => (truth) => Math.abs(truth) * n;

export const QUESTIONS = [
  { id: "quake-max", data: QUAKES, en: "What was the magnitude of the strongest earthquake in the world in the past 7 days?", me: "Koje jačine je bio najjači zemljotres na svijetu u posljednjih 7 dana?", truth: async () => Math.max(...(await mags()).map((p) => p.mag)) },
  { id: "quake-count", data: QUAKES, en: "How many earthquakes of magnitude 4.5 or more were there in the world in the past 7 days?", me: "Koliko je zemljotresa jačine 4,5 i više bilo na svijetu u posljednjih 7 dana?", truth: async () => (await mags()).length, near: () => 1 },
  { id: "quake-strong", data: QUAKES, en: "How many earthquakes of magnitude 5 or more were there in the world in the past 7 days?", me: "Koliko je zemljotresa jačine 5 i više bilo na svijetu u posljednjih 7 dana?", truth: async () => (await mags()).filter((p) => p.mag >= 5).length },
  { id: "quake-indonesia", data: QUAKES, en: "How many earthquakes of magnitude 4.5 or more were there in Indonesia in the past 7 days?", me: "Koliko je zemljotresa jačine 4,5 i više bilo u Indoneziji u posljednjih 7 dana?", truth: async () => (await mags()).filter((p) => /indonesia/i.test(p.place ?? "")).length },
  { id: "quake-mean", data: QUAKES, en: "What was the average magnitude of the earthquakes of 4.5 or more in the past 7 days?", me: "Kolika je bila prosječna jačina zemljotresa od 4,5 i više u posljednjih 7 dana?", truth: async () => { const m = (await mags()).map((p) => p.mag); return m.reduce((a, b) => a + b, 0) / m.length; }, near: () => 0.06 },
  { id: "tivat-tomorrow", data: weather(42.43, 18.7, "temperature_2m_max"), en: "What will the highest temperature in Tivat, Montenegro be tomorrow, in °C?", me: "Kolika će sjutra biti najviša temperatura u Tivtu, u °C?", truth: async () => (await json(weather(42.43, 18.7, "temperature_2m_max"))).daily.temperature_2m_max[1], near: () => 1.5 },
  { id: "podgorica-low", data: weather(42.44, 19.26, "temperature_2m_min"), en: "What will the lowest temperature in Podgorica be tomorrow, in °C?", me: "Kolika će sjutra biti najniža temperatura u Podgorici, u °C?", truth: async () => (await json(weather(42.44, 19.26, "temperature_2m_min"))).daily.temperature_2m_min[1], near: () => 1.5 },
  { id: "oslo-week", data: weather(59.91, 10.75, "temperature_2m_max"), en: "What is the highest temperature forecast for Oslo in the next 7 days, in °C?", me: "Kolika je najviša temperatura koja se očekuje u Oslu u narednih 7 dana, u °C?", truth: async () => Math.max(...(await json(weather(59.91, 10.75, "temperature_2m_max"))).daily.temperature_2m_max), near: () => 1.5 },
  { id: "belgrade-wind", data: weather(44.8, 20.47, "wind_speed_10m_max"), en: "How strong will the strongest wind in Belgrade be tomorrow, in km/h?", me: "Koliki će sjutra biti najjači vjetar u Beogradu, u km/h?", truth: async () => (await json(weather(44.8, 20.47, "wind_speed_10m_max"))).daily.wind_speed_10m_max[1], near: () => 3 },
  { id: "sea", data: "https://marine-api.open-meteo.com/v1/marine?latitude=42.40&longitude=18.60&current=sea_surface_temperature", en: "How warm is the sea near Tivat right now, in °C?", me: "Kolika je trenutno temperatura mora kod Tivta, u °C?", truth: async () => (await json("https://marine-api.open-meteo.com/v1/marine?latitude=42.40&longitude=18.60&current=sea_surface_temperature")).current.sea_surface_temperature, near: () => 1.2 },
  { id: "zabljak", data: "https://geocoding-api.open-meteo.com/v1/search?name=Zabljak&count=1&language=en&format=json", en: "How many metres above the sea does Žabljak in Montenegro lie?", me: "Na kojoj nadmorskoj visini, u metrima, je Žabljak?", truth: async () => (await place("Zabljak")).elevation, near: () => 30 },
  { id: "usd", data: RATES, en: "How many US dollars is 1 euro today?", me: "Koliko američkih dolara danas vrijedi 1 euro?", truth: () => rate("USD"), near: share(0.004) },
  { id: "chf-250", data: RATES, en: "How many Swiss francs do I get for 250 euros today?", me: "Koliko švajcarskih franaka danas dobijem za 250 eura?", truth: async () => 250 * (await rate("CHF")), near: share(0.004) },
  { id: "jpy", data: RATES, en: "How many Japanese yen is 1 euro today?", me: "Koliko japanskih jena danas vrijedi 1 euro?", truth: () => rate("JPY"), near: share(0.004) },
  { id: "mne-people", data: bank("MNE", "SP.POP.TOTL"), en: "How many people live in Montenegro, by the latest figure of the World Bank?", me: "Koliko stanovnika ima Crna Gora, po najnovijem podatku Svjetske banke?", truth: () => latest("MNE", "SP.POP.TOTL"), near: share(0.002) },
  { id: "hrv-gdp", data: bank("HRV", "NY.GDP.PCAP.CD"), en: "What is the GDP per person of Croatia in US dollars, by the latest figure of the World Bank?", me: "Koliki je BDP po stanovniku Hrvatske u američkim dolarima, po najnovijem podatku Svjetske banke?", truth: () => latest("HRV", "NY.GDP.PCAP.CD"), near: share(0.005) },
  { id: "jpn-life", data: bank("JPN", "SP.DYN.LE00.IN"), en: "What is the life expectancy in Japan in years, by the latest figure of the World Bank?", me: "Koliki je očekivani životni vijek u Japanu, po najnovijem podatku Svjetske banke?", truth: () => latest("JPN", "SP.DYN.LE00.IN"), near: () => 0.06 },
  { id: "deu-unemployment", data: bank("DEU", "SL.UEM.TOTL.ZS"), en: "What is the unemployment rate in Germany in percent, by the latest figure of the World Bank?", me: "Kolika je stopa nezaposlenosti u Njemačkoj u procentima, po najnovijem podatku Svjetske banke?", truth: () => latest("DEU", "SL.UEM.TOTL.ZS"), near: () => 0.06 },
  { id: "air", data: "https://air-quality-api.open-meteo.com/v1/air-quality?latitude=42.44&longitude=19.26&current=pm10&timezone=auto", en: "How much PM10 is in the air in Podgorica right now, in µg/m³?", me: "Koliko PM10 čestica je trenutno u vazduhu u Podgorici, u µg/m³?", truth: async () => (await json("https://air-quality-api.open-meteo.com/v1/air-quality?latitude=42.44&longitude=19.26&current=pm10&timezone=auto")).current.pm10, near: (t) => Math.max(3, t * 0.2) },
  { id: "rain-days", data: weather(42.43, 18.7, "precipitation_sum"), en: "On how many of the next 7 days, today included, is more than 1 mm of rain forecast for Tivat?", me: "U koliko od narednih 7 dana, računajući i danas, se u Tivtu očekuje više od 1 mm kiše?", truth: async () => (await json(weather(42.43, 18.7, "precipitation_sum"))).daily.precipitation_sum.filter((x) => x > 1).length },
];

/** Every way to read a number: 623.115 is a population here and a decimal there. */
const readings = (token) => { const plain = token.replace(/[\s\u00a0\u202f']/g, ""); const list = [Number(plain.replace(/,/g, "")), Number(plain.replace(/\./g, "").replace(",", ".")), Number(plain.replace(",", "."))]; return [...new Set(list.filter((n) => !Number.isNaN(n)))]; };

/** "right", "wrong", or "none" when the answer names no figure. Figures from the question do not count as an answer. */
export function judge(answer, truth, question, near = () => 0) {
  const text = answer.replace(/\b\d{4}-\d\d-\d\d(?:T[\d:.]+Z?)?\b/g, " ").replace(/\b\d{1,2}:\d\d(?::\d\d)?\b/g, " ").replace(/PM\s?(10|2[.,]5)/gi, " ").replace(/\b\d{1,2}\.\s?(?:\d{1,2}\.\s?)?20\d\d\b|\b20[2-4]\d\b/g, " ");
  const tokens = (text.match(/[-−]?\d{1,3}(?:[ \u00a0\u202f']\d{3})+(?:[.,]\d+)?|[-−]?\d(?:[\d.,]*\d)?/g) ?? []).map((t) => t.replace("−", "-"));
  const asked = new Set((question.match(/\d(?:[\d.,]*\d)?/g) ?? []).flatMap(readings));
  const said = tokens.map(readings).filter((r) => !r.every((n) => asked.has(n)) || r.includes(truth));
  if (said.length === 0) return "none";
  return said.some((r) => r.some((n) => Math.abs(n - truth) <= near(truth) + 1e-9 || (near(truth) === 0 && n === truth))) ? "right" : "wrong";
}
