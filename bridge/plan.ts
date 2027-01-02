/**
 * The way to the data, where the words of a question leave no doubt about it.
 *
 * A small model reads well, and is bad at writing addresses: LFM3 1.7B made up coordinates for Tivat, wrote MNT for
 * Montenegro, and asked for the rate of a year ago. So it is only asked what it can know from the question, which is the
 * name of a place. Coordinates, codes and dates are found by Verge. Where there is doubt, there is no plan, and the model
 * goes on as before.
 */
import type { Api } from "./api.js";
import { readyOf } from "./catalog.js";
import type { Question } from "./compute.js";
import { testsOf } from "./settle.js";

export interface Plan {
  api: Api;
  /** What has to be known from the question first. */
  needs?: "place" | "country";
  /** The path, once the place is known. */
  path: (place?: Spot) => string;
  /** Finds the one record that the question is about, where a model would have to search a list for it. */
  one?: Question;
}
export interface Spot { name: string; country?: string; latitude?: number; longitude?: number; code?: string; /** Metres above the sea, where the map knows it. */ elevation?: number; /** Where it was found, and what came back. */ path?: string; text?: string }

const B = "(?<!\\p{L})", E = "(?!\\p{L})";
const has = (question: string, words: string) => new RegExp(`${B}(?:${words})`, "iu").test(question);
const whole = (question: string, words: string) => new RegExp(`${B}(?:${words})${E}`, "iu").test(question);

/** A day or a span that the newest data does not cover. */
const DATE = /\d{4}-\d\d-\d\d|(?<![\d.,])\d{1,2}\.\s?\d{1,2}\.|(?<!\d)(?:19|20)\d\d(?!\d)/;
const MONTH = "januar|februar|mart[aau]?|april|maj[au]?|jun[aeiu]?|jul[aiuy]?|avgust|septemb|oktob|novemb|decemb|january|february|march|may|june|july|august|october";
const PAST = "juče|jučer|prekjuče|prošl|prije|yesterday|last|ago|previous";
const LATER = "sljedeć\\p{L}* (?:godin|mjesec)|naredn\\p{L}* (?:godin|mjesec)|next (?:year|month)|do godine|sjutra|sutra|tomorrow";

const CURRENCY: [string, string][] = [["USD", "američk\\p{L}* dolar|us dollar|u\\.s\\. dollar"], ["CAD", "kanadsk\\p{L}* dolar|canadian dollar"], ["AUD", "australijsk\\p{L}* dolar|australian dollar"], ["GBP", "funt|pound|sterling"], ["CHF", "švajcarsk|švicarsk|franak|franka|swiss|franc"], ["JPY", "jen[aiu]?(?!\\p{L})|yen"], ["RSD", "dinar"], ["TRY", "turs?k\\p{L}* lir|turkish lira"], ["CNY", "juan|yuan|renminbi"], ["PLN", "zlot"], ["HUF", "forint"], ["SEK", "švedsk\\p{L}* krun|swedish kron"], ["NOK", "norvešk\\p{L}* krun|norwegian kron"], ["CZK", "češk\\p{L}* krun|czech koruna"]];
function currencyIn(question: string): string | undefined {
  const found = CURRENCY.filter(([, words]) => has(question, words)).map(([code]) => code);
  for (const code of question.match(/(?<!\p{L})[A-Z]{3}(?!\p{L})/gu) ?? []) if (CURRENCY.some(([c]) => c === code) && !found.includes(code)) found.push(code);
  // "Dollars" alone are those of the United States.
  if (has(question, "dolar|dollar") && !found.some((c) => ["USD", "CAD", "AUD"].includes(c))) found.push("USD");
  return found.length === 1 ? found[0] : undefined;
}

const INDICATOR: [string, string][] = [["SP.POP.TOTL", "stanovnik[a]?(?!\\p{L}*u)|population|people live|inhabitants"], ["NY.GDP.PCAP.CD", "(?:bdp|gdp) (?:per|po) "], ["NY.GDP.MKTP.CD", "(?:bdp|gdp)(?!\\p{L}|\\s+(?:per|po) )"], ["FP.CPI.TOTL.ZG", "inflacij|inflation"], ["SP.DYN.LE00.IN", "životni vijek|očekivano trajanje života|life expectancy"], ["SL.UEM.TOTL.ZS", "nezaposlen|unemployment"]];

/** Extra daily values, asked for only when the question is about them. */
const DAILY: [string, string][] = [["wind_speed_10m_max", "vjet|vjetar|wind"], ["snowfall_sum", "snijeg|snjeg|snow"], ["sunrise,sunset", "izlaz|zalaz|sunrise|sunset"]];

const days = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
/** A day that the question names together with its year: "15 July 2027", "1. juna sljedeće godine", "2027-07-15". Without the year it may be either, so it is left alone. */
export function dayIn(question: string, today: string): string | undefined {
  const iso = /(?<!\d)(\d{4}-\d\d-\d\d)(?!\d)/.exec(question)?.[1];
  if (iso) return Number.isNaN(Date.parse(iso)) ? undefined : iso;
  const names = ["jan", "feb|velja", "mar|ožuj", "apr|trav", "ma[jy]|svib", "jun|lip", "jul|srp", "a[uv]g|kolov", "sep|ruj", "o[ck]t|listop", "nov|stude", "dec|prosin"];
  const year = "[\\s,.]*(?:((?:19|20)\\d\\d)|(next year|sljedeće godine|iduće godine|naredne godine|dogodine)|(this year|ove godine))";
  for (const [i, m] of names.entries()) {
    const found = new RegExp(`(?<!\\d)(\\d{1,2})(?:\\.|st|nd|rd|th)?\\s+(?:of\\s+)?(?:${m})\\p{L}*${year}`, "iu").exec(question) ?? new RegExp(`${B}(?:${m})\\p{L}*\\s+(\\d{1,2})(?:st|nd|rd|th)?${year}`, "iu").exec(question);
    if (!found) continue;
    const y = found[2] ? Number(found[2]) : Number(today.slice(0, 4)) + (found[3] ? 1 : 0), day = `${y}-${String(i + 1).padStart(2, "0")}-${found[1].padStart(2, "0")}`;
    return Number.isNaN(Date.parse(day)) || new Date(day).getUTCDate() !== Number(found[1]) ? undefined : day;
  }
  return undefined;
}

function weather(question: string, url: URL, ahead: number | undefined): string | undefined {
  const span = Number(/(\d{1,2})\s*(?:\p{L}+\s+)?(?:dan|day)/iu.exec(question)?.[1] ?? 0);
  const back = ahead !== undefined ? Math.max(0, -ahead) : has(question, "prekjuče|day before yesterday") ? 2 : has(question, "juče|jučer|yesterday") ? 1 : 0;
  const pastSpan = span > 0 && has(question, "(?:past|last|previous|posljednj\\p{L}*|protekl\\p{L}*|prethodn\\p{L}*|prošl\\p{L}*) ");
  if (back > 90 || (pastSpan && span > 90) || (!pastSpan && span > 16)) return undefined;
  // "Last week" and "two days ago" in other words may mean several things.
  if (ahead === undefined && back === 0 && !pastSpan && (has(question, PAST) || DATE.test(question))) return undefined;
  const more = DAILY.filter(([, words]) => has(question, words)).map(([name]) => name);
  if (has(question, "prosje|srednj|average|mean")) more.push("temperature_2m_mean");
  if (more.length) url.searchParams.set("daily", [url.searchParams.get("daily"), ...more].join(","));
  if (back > 0) { url.searchParams.set("past_days", String(back)); url.searchParams.set("forecast_days", "1"); return url.pathname + url.search; }
  // The past seven complete days, without today.
  if (pastSpan) { url.searchParams.set("past_days", String(span)); url.searchParams.set("forecast_days", "0"); return url.pathname + url.search; }
  // "The temperature in Tokyo", without a day, is the one of this moment.
  const bare = ahead === undefined && span === 0 && !has(question, "sjutra|sutra|danas|dan|sedmic|nedjelj|nedelj|vikend|petak|subot|ponedjelj|utorak|srijed|četvrt|veče|noć|jutr|tomorrow|today|tonight|day|week|monday|tuesday|wednesday|thursday|friday|saturday|sunday|morning|evening|night|forecast|prognoz|will|going to|expect|hoće|će|biće|bude|naj|maks|max|min|high|low|warmest|coldest|prosje|average|mean") && !has(question, MONTH);
  if (bare || whole(question, "sada|sad|trenutno|trenutn\\p{L}+|now|right now|current|currently|at the moment")) {
    url.searchParams.set("current", "temperature_2m,precipitation,wind_speed_10m");
    // Next to the present temperature, a small model takes the highest of the day for it.
    if (bare || !has(question, "sjutra|sutra|danas|dan|sedmic|tomorrow|today|day|week|forecast|prognoz")) url.searchParams.delete("daily");
  }
  // "The next 3 days" are three, and not the seven that come without asking: counted over all of them, the figure would be wrong.
  if (span > 0 && span < 7) url.searchParams.set("forecast_days", String(span));
  if (span > 7 && span <= 16) url.searchParams.set("forecast_days", String(span));
  else if (ahead !== undefined || has(question, `sljedeć\\p{L}* sedmic|naredn\\p{L}* sedmic|next week|two weeks|dvije sedmice|${MONTH}`)) url.searchParams.set("forecast_days", "16");
  return url.pathname + url.search;
}

/** One plan for one API that the words of the question name, or none. */
export function planFor(api: Api, question: string, today?: string): Plan | undefined {
  const day = today && dayIn(question, today), ahead = day ? days(today, day) : undefined;
  const ready = readyOf(api);
  if (!ready) {
    // An API of the person's own: there is nothing to choose when its address has no parameters, and is the only one.
    const example = exampleOf(api);
    return api.offers.length <= 2 && example && !/[?{]/.test(example) ? { api, path: () => example } : undefined;
  }
  const url = new URL(ready.url), plain = url.pathname + url.search;
  const at = (path: string) => (s?: Spot) => { const u = new URL(path, ready.url); u.searchParams.set("latitude", String(s!.latitude)); u.searchParams.set("longitude", String(s!.longitude)); return u.pathname + u.search; };
  switch (ready.id) {
    case "earthquakes": {
      if (has(question, "prošl|last year|godin|year") || DATE.test(question) || has(question, `(?:u|in) (?:${MONTH})`)) return undefined;
      // The feed holds 4.5 and more, of a day, a week or a month. For anything else it gives a figure that looks right.
      const span = Number(/(\d+)\s*(?:[\p{L}]+\s+){0,2}(?:dan|day)/iu.exec(question)?.[1] ?? 0);
      if (![0, 1, 7, 30].includes(span) || has(question, "depth|dubin|latitude|longitude|within|krugu|radius") || testsOf(question).some((c) => c.tests.some((t) => t.n < 4.5))) return undefined;
      if (span === 1 || whole(question, "danas|today|past day|24 (?:h|hours|sata)|posljednji dan")) return { api, path: () => plain.replace("_week", "_day") };
      return { api, path: () => (has(question, "mjesec|month|30 da") ? plain.replace("_week", "_month") : plain) };
    }
    case "currency": {
      const code = currencyIn(question);
      if (!code || !has(question, "eur")) return undefined;
      const one: Question = { op: "list", where: `quote = ${code}` };
      // For a day to come there is no rate. The newest is read, and it is said that it is not for that day.
      if (ahead !== undefined) return { api, path: () => (ahead < 0 ? `${plain}&date=${day}` : plain), one };
      return has(question, `${PAST}|${LATER}|${MONTH}`) || DATE.test(question) ? undefined : { api, path: () => plain, one };
    }
    case "countries": {
      const fit = INDICATOR.filter(([, words]) => has(question, words));
      if (fit.length !== 1) return undefined;
      const year = /(?<!\d)((?:19|20)\d\d)(?!\d)/.exec(question)?.[1];
      // How it changed needs all the years. Otherwise it is the newest one that has a figure, which is often not the first.
      const many = has(question, `mijenja|kretal|trend|porast|pad |rast|od \\d|since|change|grow|history|${PAST}|${LATER}`);
      if (year && year > (today ?? "").slice(0, 4)) return undefined;
      return { api, needs: "country", ...(many ? {} : { one: year ? { op: "list", where: `date = ${year}` } : { op: "max", field: "date", where: "value != null" } }), path: (s) => (year || many ? plain.replace("per_page=10", "per_page=70") : plain).replace("/MNE/", `/${s!.code}/`).replace("SP.POP.TOTL", fit[0][0]) };
    }
    case "places": return { api, needs: "place", path: (s) => { url.searchParams.set("name", s!.name); return url.pathname + url.search; } };
    case "weather": { const path = weather(question, url, ahead); return path ? { api, needs: "place", path: at(path) } : undefined; }
    case "sea": case "air": return has(question, `${PAST}|posljednj|protekl|zadnj|past|hour|sat[aei](?!\\p{L})|hourly|naj|worst|best|highest|lowest`) || DATE.test(question) ? undefined : { api, needs: "place", path: at(plain) };
    default: return undefined;
  }
}

export const exampleOf = (api: Api): string | undefined => /^Example that works: (\S+)/.exec(api.offers[0] ?? "")?.[1];

const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/gi, "dj").toLowerCase().replace(/[^\p{L}\d]+/gu, " ").trim();
const ALSO: Record<string, string> = { usa: "US", "united states of america": "US", america: "US", uk: "GB", "great britain": "GB", england: "GB", "czech republic": "CZ", turkey: "TR", macedonia: "MK", "bosnia and herzegovina": "BA", bosnia: "BA", holland: "NL", "south korea": "KR", russia: "RU" };
let names: Map<string, string> | undefined;
/** The two letters of a country, by its English or Montenegrin name. The World Bank takes them as well as three. */
export function countryCode(name: string): string | undefined {
  if (!names) {
    names = new Map();
    for (const lang of ["sr-Latn-ME", "hr", "en"]) {
      const say = new Intl.DisplayNames([lang], { type: "region", fallback: "none" });
      for (let a = 65; a <= 90; a++) for (let b = 65; b <= 90; b++) { const code = String.fromCharCode(a, b); if (/^(EU|EZ|UN|XA|XB|QO|ZZ|UK|AN|CS|DD|FX|SU|TP|YU|ZR|BU|NT|VD|YD)$/.test(code)) continue; const n = say.of(code); if (n) names.set(plain(n), code); }
    }
  }
  const key = plain(name);
  return ALSO[key] ?? names.get(key);
}

/** The place that was meant, out of what the search for its name gave. */
export function spotIn(found: unknown, wanted: string): Spot | undefined {
  const [, ...rest] = wanted.split(",").map((x) => x.trim()), list = ((found as { results?: unknown })?.results ?? []) as { name?: unknown; country?: unknown; country_code?: unknown; latitude?: unknown; longitude?: unknown; elevation?: unknown }[];
  const good = Array.isArray(list) ? list.filter((r) => r && typeof r.latitude === "number" && typeof r.longitude === "number") : [];
  const country = rest.at(-1), code = country && countryCode(country);
  const fit = country ? good.find((r) => (code && r.country_code === code) || plain(String(r.country ?? "")) === plain(country)) : good[0];
  return fit && { name: String(fit.name), country: fit.country ? String(fit.country) : undefined, latitude: fit.latitude as number, longitude: fit.longitude as number, ...(typeof fit.elevation === "number" ? { elevation: fit.elevation } : {}) };
}
