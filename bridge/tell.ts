/** Says a result without a model: plain, and only what Verge knows. */
import type { Lang } from "../messages.js";
import { readyOf } from "./catalog.js";
import { dayField, type Done, type Reading, type Worked, rounded, rowsOf, unitsOf, withList } from "./settle.js";

const NAMES: Record<string, [string, string]> = {
  temperature_2m_max: ["highest temperature", "najviša temperatura"], temperature_2m_min: ["lowest temperature", "najniža temperatura"], temperature_2m_mean: ["average temperature", "prosječna temperatura"], temperature_2m: ["temperature", "temperatura"],
  precipitation_sum: ["precipitation", "padavine"], precipitation: ["precipitation", "padavine"], precipitation_probability_max: ["chance of precipitation", "vjerovatnoća padavina"], wind_speed_10m_max: ["strongest wind", "najjači vjetar"], wind_speed_10m: ["wind", "vjetar"], snowfall_sum: ["snow", "snijeg"], sunrise: ["sunrise", "izlazak sunca"], sunset: ["sunset", "zalazak sunca"],
  sea_surface_temperature: ["sea temperature", "temperatura mora"], wave_height: ["waves", "talasi"], wave_height_max: ["highest waves", "najviši talasi"], european_aqi: ["air quality index", "indeks kvaliteta vazduha"], pm10: ["PM10", "PM10"], pm2_5: ["PM2.5", "PM2.5"], elevation: ["height above the sea", "nadmorska visina"], population: ["population", "broj stanovnika"], mag: ["magnitude", "jačina"],
  amount: ["amount", "iznos"], country: ["country", "država"], currency: ["currency", "valuta"], status: ["status", "status"], created_at: ["created", "datum nastanka"], delivered_at: ["delivered", "datum isporuke"], airline: ["airline", "avio-kompanija"], origin: ["from", "polazi iz"], destination: ["to", "ide za"], scheduled_departure: ["planned departure", "planirani polazak"], actual_departure: ["actual departure", "stvarni polazak"], scheduled_arrival: ["planned arrival", "planirani dolazak"], actual_arrival: ["actual arrival", "stvarni dolazak"], customer_id: ["customer", "kupac"],
  "SP.POP.TOTL": ["population", "broj stanovnika"], "NY.GDP.PCAP.CD": ["GDP per person, US dollars", "BDP po stanovniku, u dolarima"], "NY.GDP.MKTP.CD": ["GDP, US dollars", "BDP, u dolarima"], "FP.CPI.TOTL.ZG": ["inflation, %", "inflacija, %"], "SP.DYN.LE00.IN": ["life expectancy, years", "životni vijek, godina"], "SL.UEM.TOTL.ZS": ["unemployment, %", "nezaposlenost, %"],
};
const last = (f: string) => f.split(".").at(-1)!;
const delayOf = (f: string, lang: Lang): string | undefined => (/actual_?dep.* - .*dep/i.test(f) ? (lang === "me" ? "kašnjenje u polasku" : "departure delay") : /actual_?arr.* - .*arr/i.test(f) ? (lang === "me" ? "kašnjenje u dolasku" : "arrival delay") : undefined);
const nameOf = (f: string, lang: Lang): string => (f.includes(" - ") ? (delayOf(f, lang) ?? f.split(" - ").map((x) => last(x).replace(/_/g, " ")).join(" − ")) : NAMES[last(f)]?.[lang === "me" ? 1 : 0] ?? last(f).replace(/_/g, " "));
export const number = (n: number, lang: Lang): string => { const r = rounded(n); return Math.abs(r) >= 10_000 || !Number.isInteger(r) ? r.toLocaleString(lang === "me" ? "de-DE" : "en-US", { maximumFractionDigits: Math.abs(r) < 10 ? 4 : 2 }) : String(r); };
/** 2027-01-02 as people write it. A moment keeps its time and its zone. */
export function day(s: string, lang: Lang): string {
  const m = /^(\d{4})-(\d\d)-(\d\d)(?:[T ](\d\d:\d\d)(?::\d\d(?:\.\d+)?)?(Z|[+-]\d\d:?\d\d)?)?$/.exec(s);
  if (!m) return s;
  const date = lang === "me" ? `${Number(m[3])}. ${Number(m[2])}. ${m[1]}.` : `${Number(m[3])} ${["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"][Number(m[2]) - 1]} ${m[1]}`;
  return m[4] ? `${date} ${m[4]}${m[5] === "Z" ? " UTC" : m[5] ?? ""}` : date;
}
const value = (v: unknown, lang: Lang): string => (typeof v === "number" ? number(v, lang) : typeof v === "string" ? day(v, lang) : String(v));

type Rec = Record<string, unknown>;
/** The single values of a record, with the way to each. Of a list, only the first few entries. */
export function leavesOf(v: unknown, path: string[] = []): [string, unknown][] {
  if (v === null || typeof v !== "object" || path.length > 5) return [];
  return Object.entries(v).filter(([k]) => !Array.isArray(v) || Number(k) < 3).flatMap(([k, x]): [string, unknown][] => (x && typeof x === "object" ? leavesOf(x, [...path, k]) : [[[...path, k].join("."), x]]));
}

/** The record that an answer can be told from again: a single one. In a whole list "the second" is another day tomorrow, and of five records three would be told. */
export function onlyRecord(question: string, r: Reading, today: string): unknown {
  const own = r.one ?? rowsOf(question, r, today);
  if (own) return own.found?.length === 1 && (own.op !== "list" || own.counted === 1) ? own.found[0] : undefined;
  return readyOf(r.api)?.id === "places" || !hasList(r.data) ? r.data : undefined;
}
const hasList = (v: unknown): boolean => Array.isArray(v) || (!!v && typeof v === "object" && Object.values(v).some(hasList));
/** Which figures of a record an answer named. Only where each was plain: two fields with the same figure are both kept. */
export function namedIn(text: string, record: unknown): string[] {
  const clean = text.replace(/\d{4}-\d\d-\d\d(?:T[\d:]+)?/g, " "), said = [...clean.matchAll(/(?<![\p{L}\d])[-−]?\d(?:[\d.,]*\d)?/gu)].map((m) => m[0].replace("−", "-"));
  const reads = said.flatMap((t) => [Number(t.replace(/,/g, "")), Number(t.replace(/\./g, "").replace(",", "."))]).filter((n) => !Number.isNaN(n));
  return leavesOf(record).filter(([path, v]) => typeof v === "number" && !/(^|\.)(latitude|longitude|utc_offset_seconds|generationtime_ms|id|decimal|interval|elevation_)$/i.test(path) && reads.some((n) => Math.abs(n - v) < 1e-9 || (Math.abs(v) >= 1000 && Math.round(v) === n))).map(([p]) => p);
}

/** Which of two places has more of something: the words, the field, and whether the larger one is meant. */
const MORE: [RegExp, RegExp, 1 | -1, string, string][] = [
  [/(?<!\p{L})(?:toplij|warmer|hotter)/iu, /^(?:temperature_2m_max|temperature_2m|temperature_2m_mean|sea_surface_temperature)$/, 1, "Warmer", "Toplije"], [/(?<!\p{L})(?:hladnij|colder|cooler)/iu, /^(?:temperature_2m_max|temperature_2m|temperature_2m_mean|sea_surface_temperature)$/, -1, "Colder", "Hladnije"],
  [/(?<!\p{L})(?:više (?:kiše|padavina)|more rain)/iu, /^precipitation(?:_sum)?$/, 1, "More precipitation", "Više padavina"], [/(?<!\p{L})(?:jači vjetar|vjetrovitij|windier|more wind|stronger wind)/iu, /^wind_speed_10m(?:_max)?$/, 1, "Stronger wind", "Jači vjetar"],
];
/** "Where will it be warmer, in Herceg Novi or in Vienna?" LFM3 1.7B gave both figures, and did not say where. To compare is to calculate. */
export function compared(question: string, readings: Reading[], today: string, lang: Lang): string | undefined {
  const asked = MORE.filter(([w]) => w.test(question));
  if (asked.length !== 1 || readings.length < 2 || readings.some((r) => !r.label || r.late || r.note)) return undefined;
  const [[, field, sign, en, me]] = asked, maps = readings.map((r) => new Map(leavesOf(onlyRecord(question, r, today)).map(([p, v]) => [last(p), v])));
  const f = [...maps[0].keys()].find((k) => field.test(k)), got = f ? maps.map((m) => m.get(f)) : [];
  if (!f || got.some((v) => typeof v !== "number")) return undefined;
  const all = readings.map((r, i) => ({ name: r.label!, n: got[i] as number })).sort((a, b) => sign * (b.n - a.n)), units = (unitsOf(readings[0].data) as { units?: Rec }).units ?? {}, current = (readings[0].data as { current_units?: Rec } | null)?.current_units ?? {}, unit = units[f] ?? current[f] ?? "";
  const when = maps[0].get("time"), day_ = typeof when === "string" ? day(when.slice(0, 10), lang) : "", show = (x: { n: number }) => `${number(x.n, lang)}${unit ? ` ${String(unit)}` : ""}`;
  const head = all[0].n === all[1].n ? `${lang === "me" ? "Jednako" : "The same"}: ${all.filter((x) => x.n === all[0].n).map((x) => x.name).join(lang === "me" ? " i " : " and ")}` : `${lang === "me" ? me : en}: ${all[0].name}`, rest = all.filter((x) => x.n !== all[0].n);
  return `${head}, ${show(all[0])}.${rest.length ? ` ${rest.map((x) => `${x.name}: ${show(x)}`).join(", ")}.` : ""} (${nameOf(f, lang)}${day_ ? `, ${day_.replace(/\.$/, "")}` : ""})`;
}

/** There is none, and that is an answer too: with what was looked for, so that a wrong condition can be seen. */
export function nothingFound(work: Worked, lang: Lang): string | undefined {
  if (!work.done || work.done.length !== 1 && !work.parts) return undefined;
  const [d] = work.done;
  if (d.group || d.got.counted > 0 || !d.asked.where || (typeof d.got.result === "number" && d.got.result !== 0)) return undefined;
  return lang === "me" ? `Takvih nema: od ${d.got.records} zapisa nijedan ne ispunjava uslove (${conditionsOf(d.asked.where, lang)}).` : `There is none: of ${d.got.records} records, not one fits (${conditionsOf(d.asked.where, lang)}).`;
}
/** Several things about the same records, one after the other. */
export function toldTogether(work: Worked & { done: Done[] }, lang: Lang): string {
  const me = lang === "me", lines = work.done.map((d) => calculated({ read: false, done: [d] }, lang)), b = work.beside;
  return [...lines, ...(b ? [me ? `U drugim valutama, i zato nijesu uračunate: ${Object.entries(b.counts).map(([v, n]) => `${v} ${n}`).join(", ")}.` : `In other currencies, and so not counted in: ${Object.entries(b.counts).map(([v, n]) => `${v} ${n}`).join(", ")}.`] : [])].join("\n");
}
const conditionsOf = (where: string, lang: Lang): string => {
  const all = where.split(" and ").filter(Boolean), me = lang === "me";
  return all.map((c, i) => {
    const m = /^(.+?) (!=|>=|<=|=|>|<|contains) (.+)$/.exec(c), next = /^(.+?) <= (.+)$/.exec(all[i + 1] ?? ""), before = /^(.+?) >= /.exec(all[i - 1] ?? "");
    if (!m) return c;
    if (m[2] === "<=" && before?.[1] === m[1]) return "";
    if (m[2] === ">=" && next?.[1] === m[1]) return `${nameOf(m[1], lang)} ${day(m[3], lang).replace(/\.$/, "")} – ${day(next[2], lang).replace(/\.$/, "")}`;
    if (m[3] === "null") return m[2] === "!=" ? (me ? `ima ${nameOf(m[1], lang)}` : `has ${nameOf(m[1], lang)}`) : c;
    return `${nameOf(m[1], lang)}${m[2] === "contains" ? "" : " "}${{ ">=": "≥", "<=": "≤", contains: ":", "!=": "≠" }[m[2]] ?? m[2]} ${/^[a-z]{3}$/.test(m[3]) && /curr|valut/i.test(m[1]) ? m[3].toUpperCase() : day(m[3], lang)}`;
  }).filter(Boolean).join(", ");
};
/** What the question asks for is not among the fields. */
export const notThere = (api: string, what: string[], fields: string[], lang: Lang): string => (lang === "me" ? `To se iz ovih podataka ne može znati. ${api} ne sadrži: ${what.join(", ")}. Sadrži samo: ${fields.slice(0, 30).join(", ")}.` : `That cannot be known from this data. ${api} does not hold: ${what.join(", ")}. It holds only: ${fields.slice(0, 30).join(", ")}.`);

/** The records have several dates, and the count depends on which one is meant. That has to be seen. */
export const byDate = (work: Worked, text: string, lang: Lang): string => (!work.by || text.includes(work.by) || text.includes(nameOf(work.by, lang)) ? text : `${text}${/[.!?]$/.test(text) ? "" : "."} ${lang === "me" ? `(Po datumu: ${nameOf(work.by, lang)}.)` : `(By the date: ${nameOf(work.by, lang)}.)`}`);

/** As the crow flies, in kilometres. Within half a percent: the earth is not quite a ball. */
export function distance(a: { latitude: number; longitude: number }, b: { latitude: number; longitude: number }): number {
  const rad = Math.PI / 180, h = Math.sin(((b.latitude - a.latitude) * rad) / 2) ** 2 + Math.cos(a.latitude * rad) * Math.cos(b.latitude * rad) * Math.sin(((b.longitude - a.longitude) * rad) / 2) ** 2, km = 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
  return km < 100 ? Math.round(km * 10) / 10 : Math.round(km);
}
export const sayDistance = (a: string, b: string, km: number, lang: Lang): string => (lang === "me" ? `${a} – ${b}: ${number(km, lang)} km vazdušnom linijom. Putem je dalje, a koliko, to ovaj izvor ne zna.` : `${a} to ${b}: ${number(km, lang)} km in a straight line. By road it is farther; how far, this source does not know.`);

/** What a question asks for, and what such a field is called. */
const TOPICS: [RegExp, RegExp][] = ([
  ["rain|precipit|kiš|padavin|padati", "precip|rain"], ["snow|snijeg|snijež", "snow|precip"], ["wind|vjetar|vjetr", "wind"], ["wave|talas|val(?:ovi|ova)", "wave"], ["sunrise|sunset|izlaz|zalaz", "sunrise|sunset"],
  ["humid|vlažn|vlag", "humid|vla"], ["temperat|warm|cold|hot(?:ter)?(?!\\p{L})|topl|hladn|stepen|degree", "temp"], ["elevation|above the sea|above sea|nadmorsk", "elevation"], ["pollut|air quality|kvalitet|zagađ", "aqi|pm"],
] as const).map(([a, b]) => [new RegExp(`(?<!\\p{L})(?:${a})`, "iu"), new RegExp(b, "i")]);
const LOW = /(?<!\p{L})(?:lowest|coldest|minim|najniž|najhladn)/iu, HIGH = /(?<!\p{L})(?:highest|warmest|hottest|maxim|najviš\p{L}{1,2}(?!\p{L})|najtopl)/iu;
/** A model can also be wrong, and what is wrong must not be kept: each thing that is asked for has to be among the figures told, and the lowest is not the highest. */
export function fits(question: string, fields: string[]): boolean {
  const names = fields.map(last), temp = names.filter((f) => /temp/i.test(f));
  if (TOPICS.some(([asked, field]) => asked.test(question) && !names.some((f) => field.test(f)))) return false;
  if (LOW.test(question) && temp.length > 0 && !temp.some((f) => /min/i.test(f))) return false;
  if (HIGH.test(question) && temp.length > 0 && !temp.some((f) => /max/i.test(f))) return false;
  // Where no known word says what is asked for, one of the figures at least has to be called so in the question, or there is only one.
  return TOPICS.some(([asked]) => asked.test(question)) || names.length === 1;
}

/** The figures of a record that the question is about, by its own words. What a model says wrongly, Verge can then say itself. */
export function askedFields(question: string, record: unknown): string[] {
  const all = leavesOf(record).filter(([, v]) => typeof v === "number").map(([p]) => p), low = LOW.test(question), high = HIGH.test(question);
  const found = TOPICS.filter(([asked]) => asked.test(question)).flatMap(([, field]) => all.filter((p) => field.test(last(p))));
  const fit = [...new Set(found)].filter((p) => !/temp/i.test(p) || (!low && !high) || (low && /min/i.test(p)) || (high && /max/i.test(p)));
  return fit.length > 0 && fit.length <= 6 && fits(question, fit) ? fit : [];
}

/** A sentence for what was worked out. */
function calculated(work: Worked & { done: Done[] }, lang: Lang): string {
  const me = lang === "me", { done, of } = work, [d] = done, { op, field, where } = d.asked;
  const show = (x: Done) => (typeof x.got.result === "number" ? `${number(x.got.result, lang)}${field?.includes(" - ") ? " min" : ""}` : me ? "nema" : "none");
  const who = (x: Done) => x.group ?? x.reading.label;
  // The condition of a group is its name, so it is not said twice.
  const condition = conditionsOf((where ?? "").split(" and ").filter((c) => !done.some((x) => x.group && c.endsWith(` = ${x.group}`))).join(" and "), lang);
  const days = ["weather", "sea", "air"].includes(readyOf(d.reading.api)?.id ?? "") && !!dayField(d.reading.data);
  const head = { count: days ? (me ? "Broj dana" : "Number of days") : me ? "Broj zapisa" : "Number of records", list: me ? "Broj zapisa" : "Number of records", sum: me ? "Zbir" : "Sum", average: me ? "Prosjek" : "Average", max: me ? "Najveća vrijednost" : "Largest value", min: me ? "Najmanja vrijednost" : "Smallest value" }[op];
  const what = `${head}${field && op !== "count" && op !== "list" ? `, ${nameOf(field, lang)}` : ""}`, rest = condition ? ` (${condition})` : "";
  if (done.length > 1 || who(d)) {
    const first = of ? done.filter((x) => x.got.result === d.got.result) : [], others = of ? done.filter((x) => !first.includes(x)) : done;
    // One place with one count: "Number of days (…): Tivat 4" reads badly.
    if (done.length === 1 && !of) return `${who(d)}: ${what.charAt(0).toLowerCase()}${what.slice(1)}${rest}: ${show(d)}.`;
    return of ? `${first.map(who).join(me ? " i " : " and ")}: ${show(d)} (${what.charAt(0).toLowerCase()}${what.slice(1)}${condition ? `, ${condition}` : ""}).${others.length ? ` ${me ? "Zatim" : "Then"}: ${others.map((x) => `${who(x)} ${show(x)}`).join(", ")}.` : ""}` : `${what}${rest}: ${done.map((x) => (who(x) ? `${who(x)} ${show(x)}` : show(x))).join(", ")}.`;
  }
  // The name, the place and the time of the largest.
  const tells = (d.got.found ?? []).slice(0, 3).map((r) => leavesOf(r).filter(([p, v]) => typeof v === "string" && /(^|\.)(name|title|place|city|country|customer\w*|item|time|date|naziv|ime|mjesto|datum|\w+_id)$/i.test(p) && v.length <= 120).slice(0, 3).map(([, v]) => value(v, lang)).join(", ")).filter(Boolean);
  const text = `${what}${rest}: ${show(d)}${(op === "max" || op === "min") && !d.asked.top && tells.length ? ` – ${tells.join("; ")}` : ""}${op === "count" ? ` ${me ? `(od ukupno ${d.got.records} zapisa)` : `(of ${d.got.records} records in all)`}` : op === "sum" || op === "average" ? ` ${d.got.counted < d.got.records ? (me ? `(iz ${d.got.counted} od ${d.got.records} zapisa)` : `(from ${d.got.counted} of ${d.got.records} records)`) : me ? `(iz svih ${d.got.records} zapisa)` : `(from all ${d.got.records} records)`}` : ""}.`;
  return withList(text, done);
}

/** The same answer as last time, with the figures of now. Nothing when something that was told then is not there any more. */
export function sayPlainly(question: string, readings: Reading[], work: Worked, today: string, lang: Lang, fields: string[][]): string | undefined {
  const me = lang === "me", note = readings.map((r) => r.note).filter(Boolean).join(" ");
  const add = (s: string) => (note ? `${s} ${note}` : s);
  const late = readings.find((r) => r.late);
  if (late) { const [asked, end] = [...late.late!.matchAll(/\d{4}-\d\d-\d\d/g)].map((m) => day(m[0], lang)); return me ? `To se ne može znati: pitanje je o ${asked} a podaci idu do ${end}` : `That cannot be known: the question is about ${asked}, and the data goes up to ${end}.`; }
  if (work.done) return add(calculated({ ...work, done: work.done }, lang));
  const lines = readings.map((r, i) => {
    const record = onlyRecord(question, r, today), all = new Map(leavesOf(record)), id = readyOf(r.api)?.id;
    if (!fields[i]?.length || fields[i].some((f) => typeof all.get(f) !== "number")) return undefined;
    const units = (unitsOf(r.data) as { units?: Rec }).units ?? {}, current = (r.data as { current_units?: Rec } | null)?.current_units ?? {};
    if (id === "currency" && all.has("rate")) return `1 ${String(all.get("base"))} = ${number(all.get("rate") as number, lang)} ${String(all.get("quote"))} (${day(String(all.get("date")), lang)})`;
    if (id === "countries") return `${String(all.get("country.value"))}: ${NAMES[String(all.get("indicator.id"))]?.[me ? 1 : 0] ?? String(all.get("indicator.value"))} ${number(all.get("value") as number, lang)} (${String(all.get("date"))})`;
    const place = r.label ?? (id === "places" ? [all.get("results.0.name"), all.get("results.0.country")].filter(Boolean).join(", ") : ""), when = all.get("time") ?? all.get("date") ?? all.get("current.time");
    return `${[place, typeof when === "string" ? day(when, lang) : ""].filter(Boolean).join(", ").replace(/\.$/, "")}${place || when ? ": " : ""}${fields[i].map((f) => { const u = units[last(f)] ?? current[last(f)] ?? (id === "places" && last(f) === "elevation" ? "m" : ""); return `${nameOf(f, lang)} ${number(all.get(f) as number, lang)}${u === "%" || u === "" ? u : ` ${String(u)}`}`; }).join(", ")}`;
  });
  return lines.every((l): l is string => l !== undefined) ? add(`${lines.join("; ")}.`) : undefined;
}
