/**
 * Whether a figure in an answer belongs to what the answer says.
 *
 * That a number stands somewhere in the data is not enough: LFM3 1.7B said that the sea at Tivat had 26 °C, and that the chance of
 * rain was 0%, and both numbers stood there, as something else. So a figure with a unit has to be a figure of that unit, and it
 * has to stand in the records that the answer was made from. And what a model multiplied, Verge multiplies again.
 */
type Rec = Record<string, unknown>;
const UNITS: [RegExp, string][] = [[/^\s*(?:°\s*C?|stepen\p{L}*|degrees?|celzijus\p{L}*)/iu, "C"], [/^\s*(?:%|posto|procenat\p{L}*|percent|per cent)/iu, "%"], [/^\s*(?:km\/h|kilometara na sat|kilometres per hour)/iu, "kmh"], [/^\s*(?:mm|milimet\p{L}*|millimet\p{L}*)(?!\p{L})/iu, "mm"], [/^\s*(?:cm|centimet\p{L}*)(?!\p{L})/iu, "cm"], [/^\s*(?:km|kilomet\p{L}*)(?!\p{L})/iu, "km"], [/^\s*(?:m|metara|metra|metar|metres?|meters?)(?!\p{L})/iu, "m"], [/^\s*(?:µg|μg)/iu, "ug"]];
const unitOf = (text: string): string | undefined => UNITS.find(([r]) => r.test(text))?.[1];

/** Every number of the data with the unit that its field has, where the data says it: `daily_units` next to `daily`. */
export function valuesWithUnits(all: unknown, shown: unknown): { v: number; unit?: string; field: string }[] {
  const units = new Map<string, string>(), learn = (v: unknown): void => { if (Array.isArray(v)) v.slice(0, 50).forEach(learn); else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) { if (/_units$/.test(k) && x && typeof x === "object") for (const [f, u] of Object.entries(x)) { const known = typeof u === "string" ? unitOf(` ${u}`) : undefined; if (known) units.set(f, known); } learn(x); } };
  learn(all);
  const list: { v: number; unit?: string; field: string }[] = [];
  const walk = (v: unknown, field: string): void => { if (typeof v === "number") list.push({ v, field, ...(units.has(field) ? { unit: units.get(field) } : {}) }); else if (Array.isArray(v)) v.forEach((x) => walk(x, field)); else if (v && typeof v === "object") for (const [k, x] of Object.entries(v as Rec)) if (!/_units$/.test(k)) walk(x, k); };
  walk(shown, "");
  return list;
}
const readingsOf = (t: string): number[] => [Number(t.replace(/,/g, "")), Number(t.replace(/\./g, "").replace(",", "."))].filter((n) => !Number.isNaN(n));
const placesOf = (t: string): number => { const m = /[.,](\d+)$/.exec(t); return m && m[1].length !== 3 ? m[1].length : 0; };
/** Figures that are said with a unit, while nothing of that unit has this value. */
export function wrongUnits(text: string, values: { v: number; unit?: string }[], question = ""): string[] {
  const asked = new Set((question.match(/\d(?:[\d.,]*\d)?/g) ?? []).flatMap(readingsOf)), wrong: string[] = [];
  for (const m of text.matchAll(/(?<![\p{L}\d.,])[-−]?\d(?:[\d.,]*\d)?/gu)) {
    const unit = unitOf(text.slice(m.index + m[0].length, m.index + m[0].length + 24)), said = readingsOf(m[0].replace("−", "-"));
    if (!unit || said.some((n) => asked.has(n))) continue;
    const same = values.filter((x) => x.unit === unit), free = values.filter((x) => x.unit === undefined);
    // Where the data names no such unit, its fields without one may be meant: metres of elevation have none there.
    const among = same.length > 0 ? same : free, near = 0.5 * 10 ** -placesOf(m[0]) + 1e-9;
    if (!among.some((x) => said.some((n) => Math.abs(Math.abs(n) - Math.abs(x.v)) <= near && (n >= 0 || x.v <= 0)))) wrong.push(m[0]);
  }
  return [...new Set(wrong)];
}

/** A number that comes out of a number of the question and one that was read: 250 × 110.87. Verge works it out again. */
export function workedOut(token: string, question: string, read: number[]): boolean {
  const asked = [...new Set((question.replace(/(?<!\d)(?:19|20)\d\d(?!\d)/g, " ").match(/\d(?:[\d.,]*\d)?/g) ?? []).flatMap(readingsOf))].filter((n) => n > 1), near = (n: number) => 0.5 * 10 ** -placesOf(token) + Math.abs(n) * 1e-6;
  // Out of very many numbers, some product would always fit.
  if (read.length > 12 || asked.length === 0) return false;
  return readingsOf(token).some((n) => asked.some((a) => read.some((b) => [a * b, b !== 0 ? a / b : NaN, b / a].some((x) => Math.abs(x - n) <= near(x)))));
}
