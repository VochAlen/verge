/**
 * Names of places as people say them: "u Tivtu", "iz Podgorice", "u Herceg Novom", "u Beču".
 *
 * A map knows only the basic form. Which one that is, a small model does not know: LFM3 1.7B makes "Tivt" of "Tivtu". So Verge
 * writes down every form that it can come from, and the map decides which of them is a place.
 */
const PAIR = /(?:lj|nj|dž)$/i;
/** Tivt > Tivat, Zadr > Zadar, Petrovc > Petrovac. */
const filled = (s: string): string[] => (/[^aeiou]{2}$/i.test(s) && !PAIR.test(s) ? [`${s.slice(0, -1)}a${s.slice(-1)}`] : []);
/** Luci > Luka: before -i, some letters had changed. */
const back = (s: string): string[] => { const k = { c: "k", z: "g", s: "h" }[s.slice(-1)]; return k ? [`${s.slice(0, -1)}${k}a`] : []; };

function formsOfWord(w: string): string[] {
  const cut = (n: number) => w.slice(0, -n), out = [w];
  if (w.length < 4) return out;
  if (/(?:ama|ima)$/i.test(w) && w.length > 5) out.push(`${cut(3)}e`, `${cut(3)}i`, `${cut(3)}a`);
  else if (/(?:om|og)$/i.test(w)) { const s = cut(2); out.push(...filled(s), s, `${s}a`, `${s}o`, `${s}i`); }
  else if (/oj$/i.test(w)) out.push(`${cut(2)}a`);
  else if (/em$/i.test(w)) { const s = cut(2); out.push(...filled(s), s, `${s}e`); }
  else if (/[ua]$/i.test(w)) { const s = cut(1); out.push(...filled(s), s, ...(/u$/i.test(w) ? [`${s}a`] : []), `${s}o`, `${s}e`); }
  else if (/i$/i.test(w)) { const s = cut(1); out.push(`${s}a`, ...back(s)); }
  else if (/e$/i.test(w)) out.push(`${cut(1)}a`);
  return [...new Set(out)].filter((x) => x.length >= 2);
}
/** What a name can be in its basic form. The word itself comes first. */
export function basicForms(name: string): string[] {
  const words = name.trim().split(/\s+/);
  if (words.length > 3) return [name];
  // "Herceg Novom", "Bijelom Polju", "Banjoj Luci": each word has its own ending.
  const all = words.map((w, i) => (i === words.length - 1 ? formsOfWord(w) : /(?:om|og)$/i.test(w) ? [`${w.slice(0, -2)}i`, `${w.slice(0, -2)}o`] : /oj$/i.test(w) ? [`${w.slice(0, -2)}a`] : [w])).reduce<string[]>((left, right) => (left.length ? left.flatMap((l) => right.map((r) => `${l} ${r}`)) : right), []);
  return [...new Set([name, ...all])].slice(0, 16);
}

/** Towns that are called quite differently here. The map would find a hamlet of eleven people called Beč. */
const OURS: Record<string, string> = {
  beč: "Vienna", rim: "Rome", pariz: "Paris", atina: "Athens", solun: "Thessaloniki", carigrad: "Istanbul", istanbul: "Istanbul", minhen: "Munich", keln: "Cologne", venecija: "Venice", firenca: "Florence", napulj: "Naples", milano: "Milan", torino: "Turin", đenova: "Genoa", trst: "Trieste", budimpešta: "Budapest", bukurešt: "Bucharest", prag: "Prague", varšava: "Warsaw", krakov: "Krakow", moskva: "Moscow", kijev: "Kyiv", brisel: "Brussels", ženeva: "Geneva", cirih: "Zurich", bern: "Bern", nica: "Nice", lion: "Lyon", marsej: "Marseille", lisabon: "Lisbon", barselona: "Barcelona", sevilja: "Sevilla", valensija: "Valencia", kopenhagen: "Copenhagen", stokholm: "Stockholm", frankfurt: "Frankfurt am Main", hamburg: "Hamburg", peking: "Beijing", šangaj: "Shanghai", tokio: "Tokyo", njujork: "New York", "nju jork": "New York", vašington: "Washington", čikago: "Chicago", "los anđeles": "Los Angeles", kairo: "Cairo", jerusalim: "Jerusalem", drač: "Durrës", skadar: "Shkodër", skoplje: "Skopje", sofija: "Sofia", beograd: "Belgrade", priština: "Pristina", nikozija: "Nicosia", dablin: "Dublin", edinburg: "Edinburgh", mančester: "Manchester", liverpul: "Liverpool", kembridž: "Cambridge", majami: "Miami", sidnej: "Sydney", dubai: "Dubai", singapur: "Singapore",
};
export const ourName = (forms: string[]): string | undefined => forms.map((f) => OURS[f.toLowerCase()] ?? (/ij$/i.test(f) ? OURS[`${f.slice(0, -1).toLowerCase()}o`] : undefined)).find(Boolean);

/** The names after "u", "iz", "za" … with a capital letter, as they stand in a question in our language. */
export const namesIn = (question: string): string[] => [...new Set([...question.matchAll(/(?<![\p{L}\d])(?:[uU]|[iI]z|[zZ]a|kod|do|od|blizu|oko|na|ili|i|između)\s+(\p{Lu}\p{Ll}+(?:\s+\p{Lu}\p{Ll}+){0,2})/gu)].map((m) => m[1]))];

interface Town { name?: unknown; country_code?: unknown; population?: unknown; latitude?: unknown; longitude?: unknown; feature_code?: unknown }
const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/gi, "dj").toLowerCase().trim();
/** Exactly this name: a search for Bar begins with Bari and Barcelona. But "Beograd" brings Belgrade, and that is right. */
export function townsFor<T extends Town>(list: T[], name: string): T[] {
  const good = list.filter((r) => typeof r?.latitude === "number" && typeof r.longitude === "number"), same = good.filter((r) => plain(String(r.name)) === plain(name));
  return same.length > 0 ? same : good.slice(0, 1).filter((r) => !plain(String(r.name)).startsWith(plain(name)));
}
const NEAR = new Set(["RS", "BA", "HR", "SI", "MK", "XK", "AL"]);
/** Whoever asks in our language about Bar or Tuzla means the one that is near. */
export const weightOf = (r: Town, ours: boolean): number => (typeof r.population === "number" ? r.population : 1) * (!ours ? 1 : r.country_code === "ME" ? 200 : NEAR.has(String(r.country_code)) ? 20 : 1);
