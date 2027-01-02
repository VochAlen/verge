/**
 * Questions that ask for several things at once: "the sea temperature near Budva, and will the waves get higher tomorrow?"
 *
 * Each thing that is asked has its own short way, and Verge puts the answer together. A small model that is given all of it loses
 * half, or invents it. So the model is only asked which places are meant. Nothing here guesses: when one word of the question is
 * not understood, or one part cannot be read, there is no answer from here, and the question goes the way it went before.
 */
import type { Lang } from "../messages.js";
import type { Api } from "./api.js";
import { readyOf } from "./catalog.js";
import { type Spot, dayIn } from "./plan.js";
import { basicForms, ourName } from "./names.js";
import { countryIn } from "./same.js";
import { NUMBERS, testsOf } from "./settle.js";
import { day, distance, number, sayDistance } from "./tell.js";

type Rec = Record<string, unknown>;
export interface Hands {
  apis: Api[]; today: string; now: string; lang: Lang;
  /** Reads an address, and gives back the data, or nothing. */
  read: (api: Api, path: string) => Promise<unknown>;
  places: () => Promise<string[]>;
  spot: (name: string) => Promise<Spot | undefined>;
  /** Shows what was worked out, next to the data. */
  show: (api: Api, result: object) => void;
}

const re = (words: string) => new RegExp(`(?<!\\p{L})(?:${words})(?!\\p{L})`, "giu");
type What = "weather" | "temperature" | "rain" | "snow" | "wind" | "seaTemperature" | "waves" | "air" | "people" | "gdp" | "perHead" | "prices" | "jobs" | "life" | "height" | "distance";
/** In this order: what an earlier one has taken is gone for the later ones. "The temperature of the sea" is not the weather. */
const WHAT: [What, RegExp][] = ([
  ["distance", "(?:vazdušn\\p{L}*\\s+)?(?:udaljen\\p{L}*|razdaljin\\p{L}*)(?:\\s+vazdušn\\p{L}* linij\\p{L}*)?|(?:air |straight-line )?distance|how far(?: is| away)?|koliko (?:je |ima )?(?:daleko|kilomet\\p{L}+)|how many (?:km|kilomet\\p{L}+|miles)"],
  ["height", "nadmorsk\\p{L}*\\s+visin\\p{L}*|na kojoj visini|elevation|altitude|(?:how high|height|metres|meters)?\\s*above (?:the )?sea(?: level)?"],
  ["seaTemperature", "temperatur\\p{L}*\\s+(?:mora|vode)|(?:sea|water)(?: surface)? temperature|temperature of the (?:sea|water)|how (?:warm|cold) is the (?:sea|water)|topl\\p{L}+ (?:je )?(?:more|voda)|more(?= (?:je |biti )?(?:topl|hladn))|sea(?= (?:at|in|near|off|by) .{2,40}(?:warmer|colder))"],
  ["waves", "talas\\p{L}*|valov\\p{L}*|waves?(?: heights?)?"],
  ["air", "kvalitet\\p{L}*\\s+(?:vazduha|zraka)|(?:vazduh|zrak) (?:čist|zagađen)\\p{L}*|zagađen\\p{L}* (?:vazduha|zraka)|air quality(?: index)?|air pollution|quality of the air|aqi"],
  ["perHead", "(?:bdp|gdp)(?:-a|-om)?\\s+(?:po (?:glavi )?stanovnik\\p{L}*|per (?:capita|person|head))"], ["gdp", "bdp(?:-a|-om)?|gdp|bruto domać\\p{L}+ proizvod\\p{L}*|gross domestic product"],
  ["people", "stanovni(?:štv\\p{L}*|k\\p{L}*)|population|inhabitants|(?:how many )?people live"], ["prices", "(?:stop\\p{L}+ )?inflacij\\p{L}*|inflation(?: rates?)?"], ["jobs", "(?:stop\\p{L}+ )?nezaposlenost\\p{L}*|unemployment(?: rates?)?"], ["life", "životn\\p{L}+ vijek\\p{L}*|očekivan\\p{L}+ trajanj\\p{L}+ života|life expectancy"],
  ["snow", "snijeg\\p{L}*|snjež\\p{L}+|snow\\p{L}*"], ["rain", "kiš\\p{L}*|padavin\\p{L}*|rain\\p{L}*|precipitation"], ["wind", "vjetar|vjetr\\p{L}+|wind\\p{L}*"],
  ["temperature", "temperatur\\p{L}*|how (?:warm|hot|cold)|koliko (?:je |će biti )?(?:toplo|hladno)"], ["weather", "vrijeme|vremenu|vremensk\\p{L}+(?: prognoz\\p{L}+)?|prognoz\\p{L}+|weather(?: be)?(?: like)?|forecast"],
] as const).map(([w, r]) => [w, re(`${r}(?!\\p{L})`)]);
const SOURCE: Record<What, string> = { weather: "weather", temperature: "weather", rain: "weather", snow: "weather", wind: "weather", seaTemperature: "sea", waves: "sea", air: "air", people: "countries", gdp: "countries", perHead: "countries", prices: "countries", jobs: "countries", life: "countries", height: "places", distance: "places" };
export const BANK: Partial<Record<What, [string, string, string, string]>> = { people: ["SP.POP.TOTL", "population", "stanovnika", ""], gdp: ["NY.GDP.MKTP.CD", "GDP", "BDP", " USD"], perHead: ["NY.GDP.PCAP.CD", "GDP per person", "BDP po stanovniku", " USD"], prices: ["FP.CPI.TOTL.ZG", "inflation", "inflacija", "%"], jobs: ["SL.UEM.TOTL.ZS", "unemployment", "nezaposlenost", "%"], life: ["SP.DYN.LE00.IN", "life expectancy", "životni vijek", ""] };

const HIGHER = re("već\\p{L}+|viš\\p{L}+|jač\\p{L}+|toplij\\p{L}+|boljij?\\p{L}*|(?:get |be )?higher|larger|bigger|greater|stronger|warmer|rise|grow|porast\\p{L}*|poveća\\p{L}*|pojača\\p{L}*"), LOWER = re("manj\\p{L}+|niž\\p{L}+|slabij\\p{L}+|hladnij\\p{L}+|lower|smaller|weaker|colder|calmer|drop|fall|smanj\\p{L}*|opas\\p{L}+");
const MOST: [RegExp, string, 1 | -1, string, string][] = [[re("najtoplij\\p{L}*|warmest|hottest"), "temperature_2m_max", 1, "Warmest", "Najtoplije"], [re("najhladnij\\p{L}*|coldest"), "temperature_2m_min", -1, "Coldest", "Najhladnije"], [re("najviše (?:kiše|padavina)|najkišovitij\\p{L}*|rainiest|wettest|most rain"), "precipitation_sum", 1, "Most precipitation", "Najviše padavina"], [re("najvjetrovitij\\p{L}*|windiest|najjači vjetar|strongest wind"), "wind_speed_10m_max", 1, "Strongest wind", "Najjači vjetar"]];

/** When: this moment, single days as so many from today, or the next few. */
interface When { now: boolean; days: number[]; next?: number }
const NOW = re("sada|sad|trenutn\\p{L}*|now|right now|currently|current|at the moment|present"), TODAY = re("danas|današnj\\p{L}*|večeras|tokom dana|u toku dana|today|tonight|during the day|later today"), TOMORROW = re("sjutra(?:šnj\\p{L}*)?|sutra(?:šnj\\p{L}*)?|tomorrow"), YESTERDAY = re("juče|jučer|jučeraš?nj\\p{L}*|yesterday"), AFTER = re("prekosjutra|prekosutra|the day after tomorrow|day after tomorrow");
const NEXT = re(`(?:the )?(?:next|coming|following|naredn\\p{L}*|sljedeć\\p{L}*|idu[ćc]\\p{L}*)\\s+(\\d{1,2}|${Object.keys(NUMBERS).join("|")})\\s+(?:dan\\p{L}*|days?)`), WEEK = re("ove sedmice|ove nedjelje|naredn\\p{L}+ sedmic\\p{L}+|this week|the next week|next week");
const MONTHS = "januar|februar|mart|april|maj|jun|jul|avgust|septemb|oktob|novemb|decemb|january|february|march|may|june|july|august|october";
/** Times that are not for here: a year, a month, last week. */
const OTHER = new RegExp(`(?<!\\p{L})(?:${MONTHS})\\p{L}*|(?<!\\d)(?:19|20)\\d\\d(?!\\d)|(?<!\\p{L})(?:prošl\\p{L}+|posljednj\\p{L}+ (?:\\d|mjesec|godin)|last (?:week|month|year|\\d)|past|ago|since|godin\\p{L}*|years?|mjesec\\p{L}*|months?|vikend\\p{L}*|weekend|monday|tuesday|wednesday|thursday|friday|saturday|sunday|ponedjelj\\p{L}+|utor\\p{L}+|srijed\\p{L}+|četvrt\\p{L}+|pet(?:ak|ka)|subot\\p{L}+|nedjelj\\p{L}+|noć\\p{L}*|night|jutro|ujutro|morning|hour\\p{L}*|sat[ai]?)(?!\\p{L})`, "iu");

/** Words that carry nothing of their own here. Any other word stops this way: "population density" is not the population. */
const PLAIN = /^(?:a|i|u|o|je|su|li|se|da|do|od|iz|na|za|po|sa|s|kod|blizu|oko|ili|te|pa|to|će|biti|bude|budu|bi|ima|imaju|koja|koji|koje|kojoj|kojem|kojih|kakav|kakva|kakvo|kakvi|kakve|kolik[aoi]|koliki|šta|sta|gdje|kada|dan|dana|danu|danom|dani|dane|između|izmedju|uporedi|poređenj\p{L}*|uporedbi|odnosu|prema|nego|sa|očekuj\p{L}*|predviđ\p{L}*|hoće|padati|pasti|biće|bilo|bio|bila|država|države|državu|zemlja|zemlje|grad|grada|gradu|mjesto|mjesta|iznos\p{L}*|vrijednost\p{L}*|trenutno|posljednj\p{L}+|najnovij\p{L}+|podac\p{L}*|podat\p{L}*|reci|mi|molim|te|prikaži|navedi|njihov\p{L}*|njegov\p{L}*|njen\p{L}*|više|manje|mora|more|moru|morska|blizini|okolini|lokaln\p{L}*|stopa|stope|stopu|what|whats|is|are|will|be|the|an|of|in|at|on|to|for|from|with|and|or|than|which|who|how|it|its|there|their|near|nearby|around|by|like|over|has|have|had|does|do|did|expected|expect|likely|going|get|compare|compared|comparison|between|versus|vs|strong|strength|heavy|high|jak\p{L}*|velik\p{L}*|visok\p{L}*|day|days|country|countries|city|town|place|latest|newest|most recent|recent|rate|rates|level|levels|value|values|show|tell|me|give|please|much|many|any|also|both|two|respective|respectively|sea|there's|currently|metres|meters|degrees|celsius|sjeveru|jugu|ovog|ove|this|that|these|those|can|could|would|should|you|we|i|one|same|time)$/iu;

const PARTS = /[?!;]+|\.(?=\s|$)|,?\s+(?:a|i|te|and)\s+(?=(?:koj|kolik|kakv|gdje|hoće|da li|je li|očekuj|ima li|what|which|how|where|is|are|will|does|do|can)\p{L}*(?!\p{L}))|,\s*(?=(?:koj|kolik|kakv|hoće|what|which|how|where|is|are|will)\p{L}*(?!\p{L}))/giu;
/** Each thing that the question wants to know, as it stands there. "3,5" and "2024." do not end a part. */
export const partsOf = (question: string): string[] => question.replace(/(\d)\.(?=\s+\p{Ll})/gu, "$1").split(PARTS).map((p) => p?.trim()).filter((p): p is string => !!p && /\p{L}{2}/u.test(p));

const hit = (r: RegExp, s: string) => { r.lastIndex = 0; return r.test(s); };
function whenOf(part: string): When | undefined {
  let rest = part, next: number | undefined;
  rest = rest.replace(NEXT, (_, n: string) => { next = NUMBERS[n.toLowerCase()] ?? Number(n); return " "; }).replace(WEEK, () => { next = 7; return " "; });
  const days: number[] = [];
  for (const [r, n] of [[AFTER, 2], [TODAY, 0], [TOMORROW, 1], [YESTERDAY, -1]] as const) if (hit(r, rest)) { days.push(n); rest = rest.replace(r, " "); }
  const now = hit(NOW, rest);
  return OTHER.test(rest.replace(NOW, " ")) || (next !== undefined && (next < 1 || next > 16)) ? undefined : { now, days: days.sort((a, b) => a - b), ...(next ? { next } : {}) };
}

interface Want { what: What; part: string; when: When }
/** What is asked, in which part, and for when. Nothing when a word is left that says something else. */
export function wantsOf(question: string, names: string[] = []): Want[] | undefined {
  const parts = partsOf(question), wants: Want[] = [];
  let before: When | undefined;
  for (const part of parts) {
    let rest = part;
    for (const n of names) rest = rest.split(n).join(" ");
    const when = whenOf(rest);
    if (!when) return undefined;
    const said = when.now || when.days.length > 0 || when.next !== undefined, own = said ? when : before ?? when;
    if (said) before = when;
    for (const [what, r] of WHAT) if (hit(r, rest)) { wants.push({ what, part, when: own }); rest = rest.replace(r, " "); }
    // "Which day will be the warmest", "will it be warmer than today": the temperature is meant, without being named.
    if (!wants.some((w) => w.part === part) && (MOST.some(([m]) => hit(m, rest)) || hit(re("toplij\\p{L}+|hladnij\\p{L}+|warmer|colder"), rest))) wants.push({ what: "temperature", part, when: own });
    for (const r of [NEXT, WEEK, AFTER, TODAY, TOMORROW, YESTERDAY, NOW, HIGHER, LOWER, ...MOST.map(([m]) => m)]) rest = rest.replace(r, " ");
    rest = rest.replace(/\p{Lu}\p{L}*(?:\s+\p{Lu}\p{L}*)*/gu, (w) => (countryIn(w) ? " " : w));
    if ((rest.toLowerCase().match(/[\p{L}\d]+/gu) ?? []).some((w) => !PLAIN.test(w))) return undefined;
  }
  return wants;
}

/** All that a question speaks of, also when other words of it are not understood. */
export function kindsIn(question: string): What[] {
  let rest = question;
  return WHAT.flatMap(([w, r]) => { if (!hit(r, rest)) return []; rest = rest.replace(r, " "); return [w]; });
}
/** How many different things are asked: "find …, and calculate …, which …". "Where was it" belongs to the thing before. */
export function asksIn(question: string): number {
  const parts = question.split(/[?!;]+|\.(?=\s|$)|,?\s+(?:a|i|te|and|then)\s+(?=\p{L})|,\s*/giu).map((p) => p?.trim() ?? "");
  // "Show the flight number" says how to tell it, and asks for nothing more.
  return parts.filter((p, i) => (i === 0 || !/^(?:show|list|include|prikaži|navedi|uključi)(?!\p{L})/iu.test(p)) && /^(?:then\s+|also\s+)?(?:kolik\p{L}*|koj\p{L}*|kakv\p{L}*|pronađi|nađi|izračunaj|navedi|prikaži|uporedi|poređaj|what|which|how|find|calculate|compute|compare|identify|show|list|count)(?!\p{L})/iu.test(p)).length;
}

const at = (api: Api, set: Record<string, string | undefined>): string => { const u = new URL(readyOf(api)!.url); for (const [k, v] of Object.entries(set)) if (v === undefined) u.searchParams.delete(k); else u.searchParams.set(k, v); return u.pathname + u.search; };
const num = (v: unknown): number | undefined => (typeof v === "number" ? v : undefined);

/** The countries that a question names, in their order. */
export function countriesIn(question: string): { code: string; said: string }[] {
  const found: { code: string; said: string }[] = [];
  for (const m of question.matchAll(/\p{Lu}\p{L}+(?:\s+(?:and\s+)?\p{Lu}\p{L}+){0,2}/gu)) {
    const words = m[0].split(/\s+/);
    for (let i = 0; i < words.length; ) { let n = words.length - i; for (; n > 0; n--) { const said = words.slice(i, i + n).join(" "), code = countryIn(said); if (code) { if (!found.some((f) => f.code === code)) found.push({ code, said }); break; } } i += Math.max(1, n); }
  }
  return found;
}

/** Names in the question, without the currencies and short forms that also have capitals. The longest first. */
const capitalsIn = (question: string): string[] => [...question.matchAll(/(?<=[^\s.?!:]\s)\p{Lu}[\p{L}-]*(?:\s+\p{Lu}[\p{L}-]*)*/gu)].map((m) => m[0]).filter((w) => !/^(?:BDP|GDP|PM|AQI|USD|EUR|RSD)/.test(w)).sort((a, b) => b.length - a.length);
/** Names that the model passed over. Each may be half of the question. */
export function missedIn(question: string, said: string[]): string[] {
  const first = (s: string) => s.split(",")[0].toLowerCase(), countries = new Set(countriesIn(question).map((c) => c.said.toLowerCase()));
  return capitalsIn(question).filter((c) => !countries.has(c.toLowerCase()) && !said.some((s) => first(s).includes(c.toLowerCase()) || c.toLowerCase().includes(first(s)) || first(s).slice(0, 3) === c.toLowerCase().slice(0, 3) || (ourName([s.split(",")[0]]) ?? s.split(",")[0]) === ourName(basicForms(c))));
}

/** Answers a question of several parts, or one that no single record answers. Nothing when it is not one of these. */
export async function severalFacts(question: string, h: Hands): Promise<string | undefined> {
  const me = h.lang === "me", source = (id: string) => h.apis.find((a) => readyOf(a)?.id === id), T = (en: string, ours: string) => (me ? ours : en);
  // What is asked can be told without knowing the places, as far as the other words go. Their names are only known later.
  const capital = capitalsIn(question);
  const wants = wantsOf(question, capital);
  if (!wants || wants.length === 0) return undefined;
  const kinds = new Set(wants.map((w) => w.what)), sources = new Set(wants.map((w) => SOURCE[w.what])), compares = hit(HIGHER, question) || hit(LOWER, question);
  const most = MOST.filter(([r]) => hit(r, question)), days = (w: Want) => (w.when.next ? Array.from({ length: w.when.next }, (_, i) => i) : w.when.days);
  // One thing of one day has its own way already, with a sentence by the model.
  const alone = kinds.size === 1 && !wants.some((w) => w.when.next || w.when.days.length > 1 || (w.when.now && w.when.days.length > 0)) && !(compares && sources.has("countries"));
  if (alone && !(kinds.has("seaTemperature") && compares) && !(kinds.has("weather") && wants.length > 1) && !(kinds.has("waves") && compares) && !(kinds.has("air") && wants[0].when.days.some((d) => d !== 0))) return undefined;
  // "How many of the next 5 days will be above 20" counts, and counting has its own way.
  if (testsOf(question).length > 0 || /(?<!\p{L})(?:koliko (?:je |će |ima )?dana|how many (?:of the )?(?:next )?(?:\d+ )?days|prosje\p{L}*|average|mean|ukupn\p{L}*|total)(?!\p{L})/iu.test(question)) return undefined;
  if ([...sources].some((s) => !source(s)) || (["weather", "sea", "air"].some((s) => sources.has(s)) && !source("places")) || dayIn(question, h.today)) return undefined;

  const lines: string[] = [], date = (n: number) => new Date(Date.parse(h.today) + n * 86_400_000).toISOString().slice(0, 10), called = (n: number) => `${n === 0 ? T("today", "danas") : n === 1 ? T("tomorrow", "sjutra") : n === -1 ? T("yesterday", "juče") : ""}`;
  const dayName = (n: number) => { const d = day(date(n), h.lang).replace(/\.$/, ""); return called(n) ? `${called(n)} (${d})` : d; }, N = (v: number) => number(v, h.lang);

  // --- Countries
  const bank = wants.filter((w) => BANK[w.what]);
  if (bank.length > 0) {
    const list = countriesIn(question);
    if (list.length === 0 || list.length > 4) return undefined;
    const api = source("countries")!, got = new Map<string, { v: number; year: string }>(), all = [...new Set(bank.map((w) => w.what))], names = new Map<string, string>();
    for (const c of list) for (const w of all) {
      const data = await h.read(api, at(api, {}).replace("/MNE/", `/${c.code}/`).replace("SP.POP.TOTL", BANK[w]![0])) as [unknown, { value: unknown; date: unknown; country?: { value?: unknown } }[]] | undefined;
      const row = Array.isArray(data?.[1]) ? data[1].find((r) => typeof r?.value === "number") : undefined;
      if (!row) return undefined;
      got.set(`${c.code} ${w}`, { v: row.value as number, year: String(row.date) });
      names.set(c.code, me ? new Intl.DisplayNames(["sr-Latn-ME"], { type: "region" }).of(c.code) ?? c.said : String(row.country?.value ?? c.said));
    }
    const shown = (w: What, v: number) => `${N(/%/.test(BANK[w]![3]) || w === "life" ? Math.round(v * 100) / 100 : Math.round(v))}${BANK[w]![3]}`;
    for (const c of list) lines.push(`${names.get(c.code)}: ${all.map((w) => { const g = got.get(`${c.code} ${w}`)!; return `${T(BANK[w]![1], BANK[w]![2])} ${shown(w, g.v)} (${g.year})`; }).join(", ")}.`);
    // "Which country has the lower unemployment?" To compare is to calculate.
    for (const w of bank) if (list.length > 1 && (hit(HIGHER, w.part) || hit(LOWER, w.part)) && bank.filter((x) => x.part === w.part).length === 1) {
      const up = hit(HIGHER, w.part), s = [...list].sort((a, b) => (up ? -1 : 1) * (got.get(`${a.code} ${w.what}`)!.v - got.get(`${b.code} ${w.what}`)!.v)), [a, b] = s.map((c) => got.get(`${c.code} ${w.what}`)!);
      const title = T(BANK[w.what]![1], BANK[w.what]![2]);
      lines.push(a.v === b.v ? `${title}: ${T("the same", "jednako")}.` : `${title}, ${up ? T("higher", "više") : T("lower", "manje")}: ${names.get(s[0].code)}.`);
      h.show(api, { compared: BANK[w.what]![0], first: names.get(s[0].code), values: s.map((c) => got.get(`${c.code} ${w.what}`)!.v) });
    }
  }

  // --- Places
  const local = wants.filter((w) => !BANK[w.what]);
  if (local.length > 0) {
    const said = [...await h.places()], spots: { said: string; spot: Spot }[] = [];
    const missed = missedIn(question, said);
    if (me && missed.length > 0) return undefined;
    said.push(...missed);
    if (said.length === 0 || said.length > 4) return undefined;
    for (const s of said) { const spot = await h.spot(s); if (!spot || spot.latitude === undefined) return undefined; spots.push({ said: s.split(",")[0], spot }); }
    /** The elevation of Vienna, and not also of Tivat, which only the first part names. */
    const here = (w: Want) => { const own = spots.filter((s) => w.part.includes(s.said)); return own.length > 0 ? own : spots; };
    const label = (s: Spot) => [s.name, s.country].filter(Boolean).join(", ");
    for (const w of local.filter((x) => x.what === "distance")) {
      const two = here(w);
      if (two.length !== 2) return undefined;
      const [a, b] = two.map((t) => t.spot as Spot & { latitude: number; longitude: number }), km = distance(a, b);
      h.show(source("places")!, { distance_km: km, straight_line: true, from: label(a), to: label(b) });
      lines.push(sayDistance(label(a), label(b), km, h.lang));
    }
    for (const w of local.filter((x) => x.what === "height")) for (const { spot } of here(w)) {
      if (spot.elevation === undefined) return undefined;
      lines.push(`${label(spot)}: ${T("height above the sea", "nadmorska visina")} ${N(spot.elevation)} m.`);
    }

    const seas: { name: string; v: number }[] = [];
    for (const { said: name, spot } of spots) {
      const mine = local.filter((w) => here(w).some((s) => s.said === name) && !["distance", "height"].includes(w.what));
      if (mine.length === 0) continue;
      const point = { latitude: String(spot.latitude), longitude: String(spot.longitude) }, own: string[] = [];
      // The weather
      const sky = mine.filter((w) => SOURCE[w.what] === "weather");
      if (sky.length > 0) {
        const all = [...new Set(sky.flatMap(days))], top = Math.max(0, ...all), present = sky.filter((w) => w.when.now || days(w).length === 0), api = source("weather")!;
        const daily = ["temperature_2m_max", "temperature_2m_min", "precipitation_sum", "precipitation_probability_max", ...(kinds.has("snow") ? ["snowfall_sum"] : []), ...(kinds.has("wind") || most.some(([, f]) => f === "wind_speed_10m_max") ? ["wind_speed_10m_max"] : [])];
        const data = await h.read(api, at(api, { ...point, daily: daily.join(","), current: present.length ? "temperature_2m,precipitation,wind_speed_10m" : undefined, forecast_days: String(Math.max(top + 1, 2)), past_days: all.includes(-1) ? "1" : undefined })) as { current?: Rec; daily?: Record<string, unknown[]> } | undefined;
        if (!data?.daily) return undefined;
        const value = (f: string, n: number) => num(data.daily![f]?.[data.daily!.time?.indexOf(date(n)) ?? -1]);
        const line = (w: What, n: number): string | undefined => {
          const [hi, lo, wet, odds, snow, wind] = ["temperature_2m_max", "temperature_2m_min", "precipitation_sum", "precipitation_probability_max", "snowfall_sum", "wind_speed_10m_max"].map((f) => value(f, n));
          const falls = (amount: number | undefined, unit: string, en: string, ours: string) => amount === undefined ? undefined : `${amount >= 0.1 ? (odds !== undefined && odds < 50 ? T(`${en} is possible`, `${ours === "snijeg" ? "moguć je" : "moguća je"} ${ours}`) : n < 0 ? T(`there was ${en}`, ours) : T(`${en} is expected`, `očekuje se ${ours}`)) : n < 0 ? T(`no ${en}`, `bez ${ours === "snijeg" ? "snijega" : "kiše"}`) : T(`no ${en} is expected`, `${ours} se ne očekuje`)}, ${N(amount)} ${unit}${odds !== undefined && n >= 0 ? T(`, chance of precipitation ${N(odds)}%`, `, vjerovatnoća padavina ${N(odds)}%`) : ""}`;
          if (w === "rain") return falls(wet, "mm", "rain", "kiša");
          if (w === "snow") return falls(snow, "cm", "snow", "snijeg");
          if (w === "wind") return wind === undefined ? undefined : `${T("wind up to", "vjetar do")} ${N(wind)} km/h`;
          if (hi === undefined || lo === undefined) return undefined;
          return w === "temperature" ? T(`from ${N(lo)} to ${N(hi)} °C`, `od ${N(lo)} do ${N(hi)} °C`) : wet === undefined ? undefined : T(`from ${N(lo)} to ${N(hi)} °C, precipitation ${N(wet)} mm`, `od ${N(lo)} do ${N(hi)} °C, padavine ${N(wet)} mm`) + (odds !== undefined && n >= 0 ? ` (${N(odds)}%)` : "");
        };
        if (present.length > 0) {
          const c = data.current, [t, p, v] = ["temperature_2m", "precipitation", "wind_speed_10m"].map((f) => num(c?.[f]));
          if (t === undefined || p === undefined || v === undefined) return undefined;
          const whole = present.some((w) => w.what === "weather"), part = (w: What) => whole || present.some((x) => x.what === w);
          own.push(`${T("now", "sada")} (${String(c!.time).slice(11, 16)}): ${[part("temperature") && `${N(t)} °C`, (part("rain") || part("snow")) && T(`precipitation ${N(p)} mm`, `padavine ${N(p)} mm`), part("wind") && T(`wind ${N(v)} km/h`, `vjetar ${N(v)} km/h`)].filter(Boolean).join(", ")}`);
        }
        for (const n of all.sort((a, b) => a - b)) {
          const asked = [...new Set(sky.filter((w) => days(w).includes(n)).map((w) => w.what))], list = (asked.includes("weather") ? ["weather" as What, ...asked.filter((w) => w === "snow" || w === "wind" || w === "rain")].filter((w) => w !== "rain" || sky.some((x) => x.what === "rain" && x.when.days.includes(n))) : asked).map((w) => line(w, n));
          if (list.some((l) => l === undefined)) return undefined;
          own.push(`${dayName(n)}: ${list.join(", ")}`);
        }
        // "Will it be warmer tomorrow than today?"
        const warmer = sky.find((w) => w.what === "temperature" && w.when.days.length === 2 && (hit(HIGHER, w.part) || hit(LOWER, w.part)));
        if (warmer) {
          const [a, b] = warmer.when.days.map((n) => ({ n, v: value("temperature_2m_max", n)! })), later = b.n === 0 ? [b, a] : [b, a];
          own.push(later[0].v === later[1].v ? T("so the highest temperature is the same", "dakle, najviša temperatura je ista") : T(`so it is ${later[0].v > later[1].v ? "warmer" : "colder"} ${called(later[0].n)} than ${called(later[1].n)}`, `dakle, ${called(later[0].n)} je ${later[0].v > later[1].v ? "toplije" : "hladnije"} nego ${called(later[1].n)}`) + T(" (by the highest temperature)", " (po najvišoj temperaturi)"));
        }
        for (const [, f, sign, en, ours] of most) {
          const v = all.map((n) => ({ n, v: value(f, n) }));
          if (v.length < 2 || v.some((x) => x.v === undefined)) return undefined;
          const best = Math.max(...v.map((x) => sign * x.v!)) * sign, first = v.filter((x) => x.v === best);
          h.show(api, { compared: f, days: Object.fromEntries(v.map((x) => [date(x.n), x.v])), first: first.map((x) => date(x.n)) });
          own.push(`${T(en, ours)}: ${first.map((x) => dayName(x.n)).join(T(" and ", " i "))}, ${N(best)} ${/temp/.test(f) ? "°C" : /wind/.test(f) ? "km/h" : "mm"}`);
        }
      }
      // The sea
      const water = mine.filter((w) => SOURCE[w.what] === "sea");
      if (water.length > 0) {
        const api = source("sea")!, all = [...new Set(water.filter((w) => w.what === "waves").flatMap(days))], data = await h.read(api, at(api, { ...point, forecast_days: String(Math.max(3, ...all.map((n) => n + 1))), past_days: all.includes(-1) ? "1" : undefined })) as { current?: Rec; daily?: Record<string, unknown[]> } | undefined;
        const warm = num(data?.current?.sea_surface_temperature), high = num(data?.current?.wave_height), peak = (n: number) => num(data?.daily?.wave_height_max?.[data.daily.time?.indexOf(date(n)) ?? -1]);
        for (const w of water) {
          if (w.what === "seaTemperature") { if (warm === undefined || days(w).some((n) => n !== 0)) return undefined; own.push(`${T("sea temperature", "temperatura mora")} ${N(warm)} °C`); seas.push({ name: label(spot), v: warm }); continue; }
          const at_ = days(w), rises = hit(HIGHER, w.part) || hit(LOWER, w.part);
          if (high === undefined) return undefined;
          if (at_.length === 0 || w.when.now || at_.includes(0)) own.push(`${T("waves now", "talasi sada")} ${N(high)} m`);
          const needed = rises && at_.length === 1 && at_[0] !== 0 ? [0, at_[0]] : at_;
          if (needed.some((n) => peak(n) === undefined)) return undefined;
          if (needed.length > 0) own.push(needed.map((n) => `${T("highest waves", "najviši talasi")} ${dayName(n)} ${N(peak(n)!)} m`).join(", "));
          if (rises && needed.length === 2) { const [a, b] = needed.map((n) => peak(n)!); h.show(api, { compared: "wave_height_max", [date(needed[0])]: a, [date(needed[1])]: b }); own.push(b === a ? T("so they stay the same", "dakle, ostaju isti") : b > a ? T("so they are expected to get higher", "dakle, očekuje se da budu viši") : T("so they are expected to get lower", "dakle, očekuje se da budu niži")); }
        }
      }
      // The air
      if (mine.some((w) => w.what === "air")) {
        const api = source("air")!, all = [...new Set(mine.filter((w) => w.what === "air").flatMap(days))], grade = (v: number) => (v <= 20 ? T("good", "dobar") : v <= 40 ? T("fair", "prihvatljiv") : v <= 60 ? T("moderate", "umjeren") : v <= 80 ? T("poor", "loš") : v <= 100 ? T("very poor", "veoma loš") : T("extremely poor", "izuzetno loš"));
        const past = all.includes(-1), data = await h.read(api, at(api, { ...point, ...(all.some((n) => n !== 0) ? { hourly: "european_aqi", past_days: past ? "1" : undefined, forecast_days: String(Math.max(1, ...all.map((n) => n + 1))) } : {}) })) as { current?: Rec; hourly?: { time?: unknown[]; european_aqi?: unknown[] } } | undefined;
        const v = num(data?.current?.european_aqi);
        if (v === undefined) return undefined;
        own.push(`${T("air quality now", "kvalitet vazduha sada")}: ${T("European index", "evropski indeks")} ${N(v)}, ${grade(v)}`);
        if (all.some((n) => n !== 0)) {
          // A day is told by the mean of its hours, so that one bad hour at night does not stand for the whole day.
          const mean = (n: number) => { const l = (data!.hourly?.time ?? []).flatMap((t, i) => (String(t).startsWith(date(n)) && typeof data!.hourly!.european_aqi?.[i] === "number" ? [data!.hourly!.european_aqi![i] as number] : [])); return l.length >= 12 ? Math.round((l.reduce((a, b) => a + b, 0) / l.length) * 10) / 10 : undefined; };
          const means = [...new Set([...all, 0])].sort((a, b) => a - b).map((n) => ({ n, v: mean(n) }));
          if (means.some((m) => m.v === undefined)) return undefined;
          h.show(api, { mean_of_the_hours: Object.fromEntries(means.map((m) => [date(m.n), m.v])) });
          own.push(`${T("mean of the day", "prosjek dana")}: ${means.map((m) => `${dayName(m.n)} ${N(m.v!)}`).join(", ")}`);
          const [a, b] = [means.find((m) => m.n === 0)!, means.find((m) => m.n !== 0)!];
          own.push(a.v === b.v ? T("so it is the same", "dakle, isto je") : T(`so the air is ${a.v! < b.v! ? "better" : "worse"} today than ${called(b.n) || date(b.n)}`, `dakle, vazduh je danas ${a.v! < b.v! ? "bolji" : "lošiji"} nego ${called(b.n) || date(b.n)}`) + T(" (a lower index is better)", " (manji indeks je bolji)"));
        }
      }
      lines.push(`${label(spot)} – ${own.join("; ")}.`);
    }
    if (seas.length > 1 && compares) { const up = hit(HIGHER, question), s = [...seas].sort((a, b) => (up ? b.v - a.v : a.v - b.v)); lines.push(s[0].v === s[1].v ? T("The sea is equally warm.", "More je jednako toplo.") : `${up ? T("Warmer sea", "Toplije more") : T("Colder sea", "Hladnije more")}: ${s[0].name}.`); }
  }
  return lines.length > 0 ? lines.join("\n") : undefined;
}

// --- Money ---------------------------------------------------------------------

const MONEY: [string, string][] = [["EUR", "eur(?:o|a|e|i|ima|os)?"], ["USD", "(?:američk\\p{L}*|us|u\\.s\\.|american)\\s+dol(?:ar|lar)\\p{L}*"], ["CAD", "(?:kanadsk\\p{L}*|canadian)\\s+dol(?:ar|lar)\\p{L}*"], ["AUD", "(?:australijsk\\p{L}*|australian)\\s+dol(?:ar|lar)\\p{L}*"], ["USD", "dol(?:ar|lar)\\p{L}*"], ["GBP", "(?:britansk\\p{L}* |british )?(?:funt\\p{L}*|pounds?(?: sterling)?)"], ["CHF", "(?:švajcarsk\\p{L}*|švicarsk\\p{L}*|swiss)\\s+fran\\p{L}*|fran(?:ak|ka|aka|cima|cs?)"], ["RSD", "(?:srpsk\\p{L}*|serbian)?\\s*dinar\\p{L}*"], ["JPY", "(?:japansk\\p{L}* |japanese )?(?:jen[aiu]?|yen)"], ["TRY", "(?:tursk\\p{L}* lir\\p{L}*|turkish lira)"], ["BAM", "(?:konvertibiln\\p{L}* )?mar(?:aka|ke|ku|ka)|convertible marks?"], ["CNY", "(?:kinesk\\p{L}* |chinese )?(?:juan\\p{L}*|yuan)"], ["HUF", "forint\\p{L}*"], ["PLN", "zlot\\p{L}*"], ["ALL", "(?:albansk\\p{L}* lek\\p{L}*|albanian lek)"], ["MKD", "denar\\p{L}*"]];
/** Amounts and currencies, in the order in which they stand there. */
export function moneyIn(question: string): { code: string; amount?: number; at: number }[] {
  let rest = question;
  const found: { code: string; amount?: number; at: number }[] = [];
  const A = "(?:(?<![\\p{L}\\d])(\\d[\\d.,]*\\d|\\d)\\s*)?";
  for (const [code, words] of [...MONEY, ...MONEY.map(([c]) => [c, c] as [string, string]), ["EUR", "€"] as [string, string]]) rest = rest.replace(new RegExp(`${A}(?<!\\p{L})(?:${words})(?!\\p{L})`, "giu"), (m: string, n: string | undefined, i: number) => {
    const amount = n === undefined ? undefined : /^\d{1,3}([.,]\d{3})+$/.test(n) ? Number(n.replace(/[.,]/g, "")) : Number(n.replace(",", "."));
    found.push({ code, ...(amount !== undefined ? { amount } : {}), at: i }); return "\u0000".repeat(m.length);
  });
  return found.sort((a, b) => a.at - b.at);
}
/** "How much is 250 USD in dinars?" Nothing when it is about another day, or about anything more than money. */
export async function exchanged(question: string, h: Hands): Promise<string | undefined> {
  const api = h.apis.find((a) => readyOf(a)?.id === "currency"), found = moneyIn(question), codes = [...new Set(found.map((f) => f.code))], amounts = found.filter((f) => f.amount !== undefined);
  if (!api || codes.length !== 2 || new Set(amounts.map((a) => `${a.amount} ${a.code}`)).size > 1 || OTHER.test(question) || hit(TOMORROW, question) || hit(YESTERDAY, question)) return undefined;
  if (!/(?<!\p{L})(?:koliko|kolik[aoi]|kurs\p{L}*|vrijed\p{L}*|preračun\p{L}*|pretvori|how much|how many|what is|what's|convert|exchange|rates?|worth)(?!\p{L})/iu.test(question)) return undefined;
  const from = amounts[0]?.code ?? codes[0], to = codes.find((c) => c !== from)!, amount = amounts[0]?.amount;
  // One euro in another currency has its own way, with a sentence by the model.
  if (from === "EUR" && (amount === undefined || amount === 1)) return undefined;
  const got = await h.read(api, at(api, { base: from, quotes: to })) as { quote?: unknown; rate?: unknown; date?: unknown }[] | undefined, row = Array.isArray(got) ? got.find((r) => r?.quote === to) : undefined, rate = num(row?.rate);
  if (rate === undefined) return undefined;
  const when = day(String(row!.date), h.lang).replace(/\.$/, ""), line = `1 ${from} = ${number(rate, h.lang)} ${to} (${when})`;
  if (amount === undefined || amount === 1) return `${line}.`;
  const sum = Math.round(amount * rate * 100) / 100;
  h.show(api, { multiplied: `${amount} × ${rate}`, result: sum });
  return `${number(amount, h.lang)} ${from} = ${number(sum, h.lang)} ${to}. ${h.lang === "me" ? "Kurs" : "Rate"}: ${line}.`;
}

// --- Earthquakes -----------------------------------------------------------------

/** The archive of the USGS, also when somebody has connected it on his own. */
const isArchive = (a: Api) => /^https:\/\/earthquake\.usgs\.gov\/fdsnws\/event\/1\/query/.test(a.url);
/** How many, or the strongest, from any magnitude on and in any country. The feed that is connected begins at 4.5; others of the same kind begin lower. */
export async function quakes(question: string, h: Hands): Promise<string | undefined> {
  const archive = h.apis.find(isArchive), feed = h.apis.find((a) => readyOf(a)?.id === "earthquakes"), api = feed ?? archive, me = h.lang === "me";
  if (!api || !/(?<!\p{L})(?:zemljotres|potres|earthquake|quake)/iu.test(question)) return undefined;
  const tests = testsOf(question), least = tests.length === 1 && tests[0].tests.length === 1 && /^>/.test(tests[0].tests[0].op) ? tests[0].tests[0] : undefined, country = countriesIn(question);
  const word = (w: string) => NUMBERS[w.toLowerCase()] ?? Number(w), span = /(?:last|past|previous|posljednj\p{L}*|protekl\p{L}*|prethodn\p{L}*|zadnj\p{L}*)\s+(\d{1,2}|\p{L}+)\s+(?:dan\p{L}*|days?)/iu.exec(question), days = span ? word(span[1]) : /(?:posljednj\p{L}*|protekl\p{L}*|last|past|ove|this)\s+(?:sedmic\p{L}*|nedjelj\p{L}*|week)/iu.test(question) ? 7 : undefined;
  if (tests.length > 1 || (tests.length === 1 && !least) || country.length > 1 || !days || ![1, 7, 30].includes(days)) return undefined;
  const counts = /(?<!\p{L})(?:koliko|how many|broj|number of)(?!\p{L})/iu.test(question), top = /(?<!\p{L})(?:najjač\p{L}*|strongest|largest|biggest)(?!\p{L})/iu.test(question);
  // What the older way does well, it goes on doing.
  if (counts === top || (feed && counts && country.length === 0 && (least?.n ?? 4.5) >= 4.5) || country[0]?.code === "US" || (least && least.n < 1)) return undefined;
  let rest = question;
  for (const c of country) rest = rest.split(c.said).join(" ");
  rest = rest.replace(/(?:zemljotres|potres|earthquake|quake)\p{L}*|magnitud\p{L}*|jačin\p{L}*|(?:last|past|previous|posljednj|protekl|prethodn|zadnj|ove|this)\p{L}*\s+(?:\d{1,2}\s+|\p{L}+\s+)?(?:dan\p{L}*|days?|sedmic\p{L}*|nedjelj\p{L}*|week)|\d+(?:[.,]\d+)?|najjač\p{L}*|strongest|largest|biggest|broj|number/giu, " ");
  if ((rest.toLowerCase().match(/\p{L}+/gu) ?? []).some((w) => !/^(?:kolik\p{L}*|koj\p{L}*|gdje|mjest\p{L}*|where|it|take|took|place|hit|je|bio|bilo|se|dogodi\p{L}*|desi\p{L}*|zabiljež\p{L}*|registr\p{L}*|u|na|od|sa|i|ili|više|veće|jač\p{L}*|preko|iznad|najmanje|svijet\p{L}*|cijelom|how|many|what|was|were|there|recorded|registered|happened|occurred|have|been|in|the|of|or|and|with|a|an|at|least|more|greater|higher|stronger|than|above|over|worldwide|world|globally|around|whole|entire|on|earth)$/iu.test(w))) return undefined;
  const low = least?.n ?? (api === feed ? 4.5 : 4.5), from = new Date(Date.parse(/^\d{4}/.test(h.now) ? h.now : new Date(h.now).toString() === "Invalid Date" ? `${h.today}T12:00:00Z` : new Date(h.now).toISOString()) - days * 86_400_000).toISOString().slice(0, 19);
  const path = api === feed ? new URL(readyOf(api)!.url).pathname.replace("4.5_week", `${low >= 4.5 ? "4.5" : low >= 2.5 ? "2.5" : "1.0"}_${days === 1 ? "day" : days === 7 ? "week" : "month"}`) : `/fdsnws/event/1/query?format=geojson&starttime=${from}&minmagnitude=${low}&eventtype=earthquake`;
  const data = await h.read(api, path) as { features?: { properties?: Rec }[] } | undefined;
  if (!Array.isArray(data?.features)) return undefined;
  const name = country[0] && new Intl.DisplayNames(["en"], { type: "region" }).of(country[0].code)!, list = data.features.map((f) => f.properties ?? {}).filter((p) => typeof p.mag === "number" && (p.type === undefined || p.type === "earthquake") && (least?.op === ">" ? p.mag > low : p.mag >= low) && (!name || String(p.place ?? "").toLowerCase().includes(name.toLowerCase())));
  h.show(api, { op: counts ? "count" : "max", magnitude: `${least?.op ?? ">="} ${low}`, ...(name ? { place: name } : {}), records: data.features.length, result: counts ? list.length : Math.max(...list.map((p) => p.mag as number)) });
  const where = name ? (me ? `, ${new Intl.DisplayNames(["sr-Latn-ME"], { type: "region" }).of(country[0].code)}` : `, ${name}`) : me ? ", cijeli svijet" : ", worldwide", since = me ? `posljednjih ${days} dana` : `past ${days} days`, mag = `${least?.op === ">" ? ">" : "≥"} ${number(low, h.lang)}`;
  const limits = low < 4.5 ? (me ? " Po spisku USGS-a; slabije potrese van SAD on ne bilježi sve." : " By the list of the USGS, which does not hold all of the weaker ones outside the United States.") : "";
  if (counts) return me ? `Zemljotresa magnitude ${mag} (${since}${where}): ${list.length === 0 ? "nijedan (0)" : list.length}.${limits}` : `Earthquakes of magnitude ${mag} (${since}${where}): ${list.length === 0 ? "none (0)" : list.length}.${limits}`;
  const best = list.sort((a, b) => (b.mag as number) - (a.mag as number))[0];
  return best ? `${me ? "Najjači" : "Strongest"} (${since}${where}): ${number(best.mag as number, h.lang)}, ${String(best.place)}, ${day(String(best.time), h.lang)}.${limits}` : me ? `Takvog zemljotresa nije bilo (${since}${where}, magnituda ${mag}).${limits}` : `There was no such earthquake (${since}${where}, magnitude ${mag}).${limits}`;
}
