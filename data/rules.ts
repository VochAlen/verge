/** Proposes rules from the data and writes them as a Verge contract. */
import type { Lang } from "../messages.js";
import type { Table } from "./table.js";
import { Formats, isMissing, readBool, readDate, readNumber } from "./tidy.js";

export const KINDS = ["string", "int", "float", "bool", "Date", "DateTime", "email"] as const;
export type Kind = (typeof KINDS)[number] | "nested";

export interface Rule {
  field: string;
  /** Leave the column out of the result. */
  skip: boolean;
  kind: Kind;
  required: boolean;
  /** Smallest and largest number, or the first and last date as 2026-12-28. */
  min: string;
  max: string;
  /** The only allowed texts. Empty means any. */
  choices: string[];
  /** Shown instead of the automatic message. */
  message: string;
  /** For `nested`. */
  shape?: Shape;
}

/** What a share of the values must agree on. The rest are likely mistakes, which is the point. */
const MOST = 0.8;
const SAMPLE = 20_000;
/** A slip happens once or twice. What keeps coming back is real, however rare: airports below sea level exist. */
const SLIPS = 3;

export function proposeRules(table: Table, formats: Formats): Rule[] {
  // Rows spread over a large table say as much as all of them, many times faster.
  const step = Math.max(1, Math.floor(table.rows.length / SAMPLE));
  const rows = step === 1 ? table.rows : table.rows.filter((_, i) => i % step === 0);
  return table.columns.map(({ field }, c) => proposeRule(field, rows.map((r) => r[c]), formats));
}

export function proposeRule(field: string, cells: unknown[], formats: Formats): Rule {
  const values = cells.filter((v) => !isMissing(v));
  const missing = cells.length - values.length;
  // A few gaps in a long column are mistakes. Many gaps mean the value is optional.
  const required = missing === 0 || (cells.length >= 10 && missing / cells.length <= (missing <= SLIPS ? 0.1 : 0.01));
  const rule: Rule = { field, skip: false, kind: "string", required, min: "", max: "", choices: [], message: "" };
  if (values.length === 0) return { ...rule, required: false };

  if (values.some((v) => typeof v === "object" && !(v instanceof Date))) return { ...rule, kind: "nested", shape: shapeOf(values) };
  /** A short column must agree fully, because one odd value in three says nothing. */
  const most = (n: number) => n > 0 && n / values.length >= (values.length >= 5 ? MOST : 1);

  const dates = values.map((v) => readDate(v, formats.dates));
  if (most(count(dates))) return { ...rule, kind: dates.filter((d) => d?.time).length > count(dates) / 2 ? "DateTime" : "Date" };

  const texts = values.filter((v): v is string => typeof v === "string").map((v) => v.trim());
  // "007" and "+382 67" are codes, and version "1.10" is not 1.1: reading them as numbers would destroy them.
  const code = (texts.length > 0 && /version/i.test(field)) || texts.some((s) => /^0\d/.test(s) || /^\+\d/.test(s) || /^\d{16,}$/.test(s));
  if (!code) {
    const numbers = values.map((v) => (typeof v === "number" ? v : typeof v === "string" ? readNumber(v, formats.decimal) : undefined)).filter((n) => n !== undefined);
    if (most(numbers.length)) {
      // "25,00" is an amount, even when every amount is round.
      const amounts = texts.some((s) => /\d[.,]\d{2}\D*$/.test(s) && readNumber(s, formats.decimal) !== undefined);
      const fractions = amounts ? numbers.length : numbers.filter((n) => !Number.isInteger(n)).length;
      const int = fractions === 0 || (numbers.length >= 20 && fractions <= SLIPS && fractions / numbers.length <= 0.05);
      const negative = numbers.filter((n) => n < 0).length;
      const min = negative === 0 || (numbers.length >= 10 && negative <= SLIPS && negative / numbers.length <= 0.1) ? "0" : "";
      return { ...rule, kind: int ? "int" : "float", min };
    }
  }
  if (most(values.filter((v) => typeof v === "boolean" || (typeof v === "string" && readBool(v) !== undefined)).length)) return { ...rule, kind: "bool" };
  if (most(texts.filter((s) => /^[^\s@]+@[^\s@]+\.\p{L}{2,}$/u.test(s)).length)) return { ...rule, kind: "email" };
  return { ...rule, choices: /version/i.test(field) ? [] : proposeChoices(texts) };
}

const count = (list: unknown[]): number => list.filter((x) => x !== undefined).length;

/** A few texts that repeat all the time are a list of choices; a rare one is likely a typo. */
function proposeChoices(texts: string[]): string[] {
  if (texts.length < 12) return [];
  const counts = new Map<string, number>();
  for (const s of texts) counts.set(s, (counts.get(s) ?? 0) + 1);
  const common = [...counts].filter(([s, n]) => s.length <= 40 && (n >= Math.max(2, texts.length * 0.03) || n > SLIPS)).sort((a, b) => b[1] - a[1]);
  // The same slip can happen twice: "confimed" next to many "confirmed" is not a choice.
  const slip = ([s, n]: [string, number]) => common.some(([other, m]) => m >= 3 * n && similar(s.toLowerCase(), other.toLowerCase()));
  const choices = common.filter((c) => !slip(c));
  const known = new Set(common.map(([s]) => s));
  const others = [...counts].filter((c) => !known.has(c[0]) && !slip(c));
  if (others.length > SLIPS) return [];
  const covered = choices.reduce((sum, [, n]) => sum + n, 0);
  return choices.length >= 2 && choices.length <= 12 && covered / texts.length >= 0.85 ? choices.map(([s]) => s) : [];
}

/** At most one edit apart for every four letters, so that short codes such as "A1" and "A2" stay apart. */
function similar(a: string, b: string): boolean {
  // "2 km" is not a slip for "5 km".
  if (a.replace(/\D/g, "") !== b.replace(/\D/g, "")) return false;
  const allowed = Math.min(2, Math.floor(Math.min(a.length, b.length) / 4));
  if (Math.abs(a.length - b.length) > allowed) return false;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length] <= allowed;
}

/** What nested JSON values have in common. */
export type Shape =
  | { is: "any" | "string" | "bool" | "int" | "float" }
  | { is: "option" | "array"; of: Shape }
  /** An object whose names are data, such as `{ "EUR": …, "USD": … }`. */
  | { is: "record"; of: Shape }
  /** The place of the records inside the whole answer. */
  | { is: "rows" }
  | { is: "object"; fields: [string, Shape][] };

/** The shape of a whole answer, without looking into its records. */
export function shapeAround(data: unknown, path: string[]): Shape {
  if (path.length === 0) return { is: "rows" };
  return { is: "object", fields: Object.entries(data as Record<string, unknown>).map(([n, v]) => [n, n === path[0] ? shapeAround(v, path.slice(1)) : shapeOf([v])]) };
}

export function shapeOf(values: unknown[]): Shape {
  const present = values.filter((v) => v !== null && v !== undefined);
  const option = (s: Shape): Shape => (present.length === values.length || s.is === "any" ? s : { is: "option", of: s });
  if (present.length === 0) return { is: "any" };
  if (present.every(Array.isArray)) return option({ is: "array", of: shapeOf((present as unknown[][]).flat()) });
  if (present.every((v) => typeof v === "object" && !Array.isArray(v))) {
    const objects = present as Record<string, unknown>[];
    const all = objects.flatMap((o) => Object.keys(o));
    const names = [...new Set(all)];
    // Names such as "2026-12-28" or "1.4.0", or many names of which each object has a few, are data.
    if ((names.length >= 2 && names.every((n) => /^\d[\w.:+-]*$/.test(n))) || (names.length >= 10 && all.length < names.length * objects.length * 0.25)) {
      const of = shapeOf(objects.flatMap((o) => Object.values(o)));
      if (of.is !== "any") return option({ is: "record", of });
    }
    return option({ is: "object", fields: names.map((n) => [n, shapeOf(objects.map((o) => (Object.hasOwn(o, n) ? o[n] : null)))]) });
  }
  if (present.every((v) => typeof v === "string")) return option({ is: "string" });
  if (present.every((v) => typeof v === "boolean")) return option({ is: "bool" });
  if (present.every((v) => typeof v === "number")) return option({ is: present.every(Number.isInteger) ? "int" : "float" });
  return { is: "any" };
}

function vergeShape(s: Shape): string {
  switch (s.is) {
    case "option": { const of = vergeShape(s.of); return of === "any" ? of : `Option<${of}>`; }
    case "array": return `Array<${vergeShape(s.of)}>`;
    case "object": return s.fields.length === 0 || s.fields.some(([n]) => !/^[A-Za-z_]\w*$/.test(n)) ? "any" : `{ ${s.fields.map(([n, f]) => `${n}: ${vergeShape(f)}`).join(", ")} }`;
    case "record": case "rows": return "any";
    default: return s.is;
  }
}

// --- Writing the contract ---------------------------------------------------

const TEXT = {
  en: { atLeast: "{0} or more", atMost: "{0} or less", between: "from {0} to {1}", from: "{0} or later", until: "{0} or earlier", oneOf: "one of: {0}", email: "an email address", date: "a real date", int: "a whole number", float: "a number", must: "Must be {0}" },
  me: { atLeast: "{0} ili više", atMost: "{0} ili manje", between: "od {0} do {1}", from: "{0} ili kasnije", until: "{0} ili ranije", oneOf: "jedno od: {0}", email: "e-mail adresa", date: "stvaran datum", int: "cijeli broj", float: "broj", must: "Mora biti {0}" },
} as const;

/** `notes` become comments above the fields. */
export function writeContract(rules: Rule[], lang: Lang, notes?: Map<string, string>): string {
  const used = rules.filter((r) => !r.skip);
  const tags = (["Date", "DateTime"] as const).filter((k) => used.some((r) => r.kind === k));
  const fieldLine = (r: Rule): string => {
    const base = r.kind === "email" ? "string" : r.kind === "nested" ? (r.shape ? vergeShape(r.shape) : "any") : r.kind;
    const type = r.required || base === "any" || base.startsWith("Option<") ? base : `Option<${base}>`;
    const test = condition(r, r.required ? "self" : "x");
    if (!test) return `  ${r.field}: ${type}`;
    const where = r.required ? test : `self.map(x => ${test}).unwrapOr(true)`;
    return `  ${r.field}: ${type} where ${where} else ${quote(r.message.trim() || describe(r, lang))}`;
  };
  const lines = used.flatMap((r) => {
    const note = notes?.get(r.field);
    const field = fieldLine(r);
    return note ? [`  // ${note.replace(/\s+/g, " ")}`, field] : [field];
  });
  return [...tags.map((t) => `tag ${t} = string`), ...(tags.length > 0 ? [""] : []), "schema type Row {", ...lines, "}", ""].join("\n");
}

/** Limits that do not fit the type are ignored, e.g. a letter typed as the smallest number. */
function limits(r: Rule): { min?: string; max?: string } {
  const read = (s: string): string | undefined => {
    const t = s.trim();
    if (t === "") return undefined;
    if (r.kind === "Date" || r.kind === "DateTime") { const d = readDate(t, "dmy"); return d && quote(d.text); }
    if (r.kind !== "int" && r.kind !== "float") return undefined;
    const n = readNumber(t, t.includes(",") ? "," : ".");
    return n === undefined || !Number.isFinite(n) || (Number.isInteger(n) && !Number.isSafeInteger(n)) ? undefined : plainNumber(n);
  };
  return { min: read(r.min), max: read(r.max) };
}

const plainNumber = (n: number): string => (/e/.test(String(n)) ? n.toFixed(20).replace(/\.?0+$/, "") : String(n));

function condition(r: Rule, self: string): string {
  if (r.kind === "email") return `${self}.includes("@") && ${self}.includes(".") && !${self}.includes(" ")`;
  if (r.kind === "string") return r.choices.map((c) => `${self} == ${quote(c)}`).join(" || ");
  const { min, max } = limits(r);
  const date = r.kind === "Date" || r.kind === "DateTime";
  const value = date ? `${self}.value` : self;
  const tests = [...(min ? [`${value} >= ${min}`] : []), ...(max ? [`${value} <= ${max}${r.kind === "DateTime" && max.length === 12 ? ' + "T99"' : ""}`] : [])];
  // tidy() marks an unreadable date in a way no text matches; the rule is there to carry the message.
  return tests.length > 0 ? tests.join(" && ") : date ? `${value}.length >= 10` : "";
}

function describe(r: Rule, lang: Lang): string {
  const t = TEXT[lang];
  const fill = (s: string, ...a: string[]) => s.replace(/\{(\d)\}/g, (_, i) => a[Number(i)]);
  const { min, max } = limits(r);
  const bare = (s: string) => s.replace(/"/g, "");
  let what: string;
  if (r.kind === "email") what = t.email;
  else if (r.kind === "string") what = fill(t.oneOf, r.choices.join(", "));
  else if (min && max) what = `${r.kind === "int" || r.kind === "float" ? `${t[r.kind]} ` : ""}${fill(t.between, bare(min), bare(max))}`;
  else if (r.kind === "Date" || r.kind === "DateTime") what = min ? fill(t.from, bare(min)) : max ? fill(t.until, bare(max)) : t.date;
  else what = `${t[r.kind === "int" ? "int" : "float"]}, ${fill(min ? t.atLeast : t.atMost, bare(min ?? max!))}`;
  return fill(t.must, what);
}

const quote = (s: string): string => `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n").replace(/\r/g, "\\r").replace(/\t/g, "\\t")}"`;
