/** Says in plain words what a column holds and what is wrong with it. */
import type { Lang } from "../messages.js";
import type { Checked } from "./check.js";
import type { Rule } from "./rules.js";
import type { Table } from "./table.js";
import { Formats, isMissing, readDate, readNumber } from "./tidy.js";

export interface Note {
  text: string;
  /** The usual smallest and largest value, if a limit would make sense. */
  range?: { min: string; max: string };
}

const TEXT = {
  en: {
    kinds: { string: "Text", int: "Whole number", float: "Number", bool: "Yes or no", Date: "Date", DateTime: "Date and time", email: "Email address", nested: "Nested data" },
    range: "from {0} to {1}", only: "always {0}", choices: "one of {0}", different: "{0} different values", unique: "every value is different", none: "The column is empty",
    missing: "Missing in {0}", allowed: "Empty in {0}, which is allowed", misfit: "Does not fit: {0}", odd: "Far from the others: {0}", more: "{0} more",
    rows: ["row", "rows", "rows"],
  },
  me: {
    kinds: { string: "Tekst", int: "Cijeli broj", float: "Broj", bool: "Da ili ne", Date: "Datum", DateTime: "Datum i vrijeme", email: "E-mail adresa", nested: "Ugniježđeni podaci" },
    range: "od {0} do {1}", only: "uvijek {0}", choices: "jedno od: {0}", different: "broj različitih vrijednosti: {0}", unique: "sve vrijednosti su različite", none: "Kolona je prazna",
    missing: "Nedostaje u {0}", allowed: "Prazno u {0}, što je dozvoljeno", misfit: "Ne odgovara: {0}", odd: "Daleko od ostalih: {0}", more: "još {0}",
    rows: ["redu", "reda", "redova"],
  },
} as const;
const plural = { en: new Intl.PluralRules("en"), me: new Intl.PluralRules("hr") };
const fill = (s: string, ...a: string[]): string => s.replace(/\{(\d)\}/g, (_, i) => a[Number(i)]);

export function explain(table: Table, rules: Rule[], checked: Checked[], formats: Formats, lang: Lang): Map<string, Note> {
  const misfits = new Map<number, Set<number>>();
  checked.forEach((c, row) => { for (const p of c.problems) if (p.reason !== "missing" && p.column !== -1) misfits.set(p.column, (misfits.get(p.column) ?? new Set()).add(row)); });
  return new Map(rules.map((rule) => {
    const column = table.columns.findIndex((c) => c.field === rule.field);
    return [rule.field, explainColumn(table.rows, column, rule, misfits.get(column) ?? new Set(), formats, lang)];
  }));
}

function explainColumn(rows: unknown[][], column: number, rule: Rule, misfits: Set<number>, formats: Formats, lang: Lang): Note {
  const t = TEXT[lang];
  const number = (n: number) => n.toLocaleString(lang === "me" ? "sr-Latn-ME" : "en", { maximumFractionDigits: 10, useGrouping: Math.abs(n) >= 10_000 });
  const inRows = (n: number) => { const form = plural[lang].select(n); return `${number(n)} ${t.rows[form === "one" ? 0 : form === "few" ? 1 : 2]}`; };

  const bad: unknown[] = [];
  const good: unknown[] = [];
  let missing = 0;
  rows.forEach((r, i) => { const v = r[column]; if (isMissing(v)) missing++; else (misfits.has(i) ? bad : good).push(v); });
  if (good.length + bad.length === 0) return { text: `${t.none}.` };

  const parts: string[] = [];
  let range: Note["range"];
  let odd: number[] = [];
  if (rule.kind === "int" || rule.kind === "float") {
    const values = good.map((v) => (typeof v === "number" ? v : typeof v === "string" ? readNumber(v, formats.decimal) : undefined)).filter((n) => n !== undefined).sort((a, b) => a - b);
    if (values.length > 0) {
      const usual = usualRange(values);
      odd = usual ? values.filter((n) => n < usual[0] || n > usual[1]) : [];
      const [min, max] = usual ?? [values[0], values[values.length - 1]];
      parts.push(min === max ? fill(t.only, number(min)) : fill(t.range, number(min), number(max)));
      range = { min: String(min), max: String(max) };
    }
  } else if (rule.kind === "Date" || rule.kind === "DateTime") {
    let min: string | undefined, max: string | undefined;
    for (const v of good) {
      const d = readDate(v, formats.dates)?.text;
      if (d === undefined) continue;
      if (min === undefined || d < min) min = d;
      if (max === undefined || d > max) max = d;
    }
    const say = (d: string) => d.slice(0, 16).replace("T", " ");
    if (min !== undefined && max !== undefined) {
      parts.push(min === max ? fill(t.only, say(min)) : fill(t.range, say(min), say(max)));
      range = { min: min.slice(0, 10), max: max.slice(0, 10) };
    }
  } else if (rule.kind === "string" || rule.kind === "email") {
    if (rule.choices.length > 0) parts.push(fill(t.choices, rule.choices.slice(0, 8).join(", ")));
    else {
      const different = new Set(good.map(String)).size;
      if (different === 1) parts.push(fill(t.only, quote(good[0])));
      else if (different === good.length) parts.push(t.unique);
      else if (different > 0) parts.push(fill(t.different, number(different)));
    }
  }
  const sentences = [[t.kinds[rule.kind], ...parts].join(", ")];
  if (missing > 0) sentences.push(fill(rule.required ? t.missing : t.allowed, inRows(missing)));
  if (bad.length > 0) sentences.push(fill(t.misfit, examples(bad)));
  if (odd.length > 0) sentences.push(fill(t.odd, examples(odd.map(number))));
  return { text: `${sentences.join(". ")}.`, range };

  function examples(values: unknown[]): string {
    const all = [...new Set(values.map(quote))];
    return all.slice(0, 3).join(", ") + (all.length > 3 ? `, ${fill(t.more, number(all.length - 3))}` : "");
  }
}

const quote = (v: unknown): string => {
  const s = v instanceof Date ? v.toISOString().slice(0, 10) : typeof v === "object" ? JSON.stringify(v) : String(v).trim();
  return `“${s.length > 40 ? `${s.slice(0, 40)}…` : s}”`;
};

/** The range without a few extreme values, or undefined if nothing stands out. Takes sorted numbers. */
function usualRange(sorted: number[]): [number, number] | undefined {
  if (sorted.length < 20) return undefined;
  const at = (share: number) => sorted[Math.floor((sorted.length - 1) * share)];
  const spread = at(0.75) - at(0.25);
  if (spread === 0) return undefined;
  // A long tail is natural: prices, populations, runway lengths. Only a few values beyond a clear gap stand out.
  const inside = sorted.filter((n) => n >= at(0.25) - 3 * spread && n <= at(0.75) + 3 * spread);
  const outside = sorted.length - inside.length;
  if (outside === 0 || outside > 3) return undefined;
  const [low, high] = [inside[0], inside[inside.length - 1]];
  return sorted.every((n) => (n >= low && n <= high) || n <= low - spread || n >= high + spread) ? [low, high] : undefined;
}
