/** Remembers how an answer looks, and says what is different later. Made to be quiet: other values are not a change, other rules are. */
import { isMissing } from "./tidy.js";

type Type = "number" | "text" | "yes/no" | "object" | "list";
type Form = "date" | "date and time" | "number in text";
interface Part {
  /** Objects that could have had it. */
  of: number;
  /** How many had it with a value. */
  filled: number;
  /** How many had it at all, also as null. */
  present: number;
  types: Partial<Record<Type, number>>;
  /** All texts look like this. */
  form?: Form;
  /** The few texts that keep repeating, such as statuses. */
  choices?: string[];
}
export interface Seen { version: 1; when: string; parts: Record<string, Part> }

export type Kind = "gone" | "new" | "type" | "form" | "empty" | "emptier" | "fuller" | "value";
export interface Change { path: string; kind: Kind; /** A program that reads this API may stop working. */ breaking: boolean; before?: string; now?: string; /** Share of the records, 0 to 1. */ share?: number; /** For a field that is gone: a new one that looks the same. */ maybe?: string }

const MAX_CHOICES = 12;
const FORMS: [Form, RegExp][] = [["date", /^\d{4}-\d\d-\d\d$/], ["date and time", /^\d{4}-\d\d-\d\d[T ]\d\d:\d\d/], ["number in text", /^-?\d+(?:[.,]\d+)?$/]];
const typeOf = (v: unknown): Type => (Array.isArray(v) ? "list" : typeof v === "object" ? "object" : typeof v === "number" ? "number" : typeof v === "boolean" ? "yes/no" : "text");

/** Names such as "2026-12-28", "EUR" next to 150 others, or ids are data, not fields. */
function namesAreData(objects: object[]): boolean {
  const all = objects.flatMap((o) => Object.keys(o));
  const names = [...new Set(all)];
  if (names.length >= 2 && names.every((n) => /^\d[\w.:+-]*$/.test(n))) return true;
  if (names.length >= 10 && all.length < names.length * objects.length * 0.25) return true;
  return names.length >= 10 && names.every((n) => /^[A-Z]{3}$/.test(n));
}

export function remember(data: unknown, now = new Date()): Seen {
  const parts: Record<string, Part> = {};
  const visit = (path: string, values: unknown[], of: number, present: number, depth: number): void => {
    const filled = values.filter((v) => !isMissing(v));
    const part: Part = { of, present, filled: filled.length, types: {} };
    for (const v of filled) { const t = typeOf(v); part.types[t] = (part.types[t] ?? 0) + 1; }
    const texts = filled.filter((v): v is string => typeof v === "string");
    if (texts.length > 0) {
      const form = FORMS.find(([, re]) => texts.every((s) => re.test(s)))?.[0];
      if (form) part.form = form;
      else {
        const counts = new Map<string, number>();
        for (const s of texts) { counts.set(s, (counts.get(s) ?? 0) + 1); if (counts.size > MAX_CHOICES) break; }
        // Each has to repeat: names and addresses of people must not end up in the file.
        if (texts.length >= 20 && counts.size <= MAX_CHOICES && [...counts].every(([s, n]) => n >= 3 && s.length <= 40 && !s.includes("@"))) part.choices = [...counts.keys()].sort();
      }
    }
    parts[path] = part;
    if (depth > 8) return;
    const lists = filled.filter(Array.isArray) as unknown[][];
    if (lists.length > 0) { const inside = lists.flat(); if (inside.length > 0) visit(`${path}[]`, inside, inside.length, inside.length, depth + 1); }
    const objects = filled.filter((v) => typeOf(v) === "object") as Record<string, unknown>[];
    if (objects.length === 0) return;
    const names = [...new Set(objects.flatMap((o) => Object.keys(o)))];
    if (namesAreData(objects)) { const inside = objects.flatMap((o) => Object.values(o)); visit(`${path}.*`, inside, inside.length, inside.length, depth + 1); return; }
    for (const n of names) {
      const having = objects.filter((o) => Object.hasOwn(o, n));
      visit(`${path}.${n}`, having.map((o) => o[n]), objects.length, having.length, depth + 1);
    }
  };
  visit("", [data], 1, 1, 0);
  return { version: 1, when: now.toISOString(), parts };
}

const parentOf = (path: string): string => path.replace(/(?:\[\]|\.[^.[\]]*)$/, "");
const main = (p: Part): Type | undefined => (Object.entries(p.types) as [Type, number][]).sort((a, b) => b[1] - a[1])[0]?.[0];

export function compare(before: Seen, now: Seen): Change[] {
  const changes: Change[] = [];
  const told = new Set<string>();
  const above = (path: string): boolean => { for (let p = parentOf(path); p !== path; path = p, p = parentOf(p)) if (told.has(p)) return true; return false; };
  for (const [path, was] of Object.entries(before.parts)) {
    const is = now.parts[path];
    if (above(path)) continue;
    if (!is) {
      if (path.endsWith("[]")) { if (now.parts[parentOf(path)]?.types.list) { told.add(path); changes.push({ path: parentOf(path), kind: "empty", breaking: false, now: "list" }); } continue; }
      const parent = now.parts[parentOf(path)];
      const chances = parent?.types.object ?? 0;
      if (chances === 0) continue;
      // A field that was in one record of ten may be missing from the next five by chance.
      if ((1 - was.present / was.of) ** chances > 0.01) continue;
      told.add(path);
      changes.push({ path, kind: "gone", breaking: true });
      continue;
    }
    const was1 = main(was), added = (Object.keys(is.types) as Type[]).filter((t) => !was.types[t]);
    if (was1 && added.length > 0) {
      told.add(path);
      changes.push({ path, kind: "type", breaking: true, before: Object.keys(was.types).join(" or "), now: added.join(" or "), share: added.reduce((n, t) => n + is.types[t]!, 0) / is.filled });
      continue;
    }
    // Twenty numbers in text may be codes, of which the next one has a letter. Dates are clear sooner.
    if (was.form && is.filled > 0 && is.form !== was.form && was.filled >= (was.form === "number in text" ? 50 : 5)) changes.push({ path, kind: "form", breaking: true, before: was.form, now: is.form ?? "other text" });
    if (was.choices && is.types.text) {
      const fresh = is.choices?.filter((c) => !was.choices!.includes(c));
      if (fresh?.length) changes.push({ path, kind: "value", breaking: false, now: fresh.map((s) => JSON.stringify(s)).join(", ") });
    }
    const rate = (p: Part) => 1 - p.filled / p.of;
    if (rate(was) === 0 && rate(is) > 0) { if (was.of >= 10) changes.push({ path, kind: "empty", breaking: true, share: rate(is) }); }
    else if (was.of >= 20 && is.of >= 20 && Math.abs(rate(is) - rate(was)) >= 0.25) changes.push({ path, kind: rate(is) > rate(was) ? "emptier" : "fuller", breaking: false, share: rate(is), before: String(rate(was)) });
  }
  for (const [path, is] of Object.entries(now.parts)) {
    if (before.parts[path] || path.endsWith("[]") || above(path)) continue;
    const parent = before.parts[parentOf(path)];
    if (!parent?.types.object) continue;
    // Rare fields come and go, so a new one in few records says little when few were seen before.
    if ((1 - is.present / is.of) ** parent.types.object > 0.01) continue;
    told.add(path);
    changes.push({ path, kind: "new", breaking: false, share: is.present / is.of });
  }
  const gone = changes.filter((c) => c.kind === "gone"), fresh = changes.filter((c) => c.kind === "new");
  for (const g of gone) {
    const same = fresh.filter((f) => parentOf(f.path) === parentOf(g.path) && main(now.parts[f.path]) === main(before.parts[g.path]));
    if (same.length === 1 && gone.filter((x) => parentOf(x.path) === parentOf(g.path) && main(before.parts[x.path]) === main(before.parts[g.path])).length === 1) g.maybe = same[0].path;
  }
  return changes.sort((a, b) => Number(b.breaking) - Number(a.breaking));
}

const WORDS = {
  en: { gone: "gone", maybe: "maybe renamed to {0}", new: "new field", in: "in {0} of the records", type: "was {0}, now {1}", also: "was {0}, now also {1}", form: "was a {0}, now {1}", empty: "was always filled, now empty", list: "the list is empty now", emptier: "was empty {0}, now {1}", value: "new value: {0}", all: "the answer", words: {} as Record<string, string> },
  me: { gone: "nema ga više", maybe: "možda je sada {0}", new: "novo polje", in: "u {0} zapisa", type: "ranije {0}, sada {1}", also: "ranije {0}, sada i {1}", form: "ranije {0}, sada {1}", empty: "ranije uvijek popunjeno, sada prazno", list: "lista je sada prazna", emptier: "ranije prazno {0}, sada {1}", value: "nova vrijednost: {0}", all: "odgovor",
    words: { number: "broj", text: "tekst", "yes/no": "da/ne", object: "objekat", list: "lista", or: "ili", date: "datum", "date and time": "datum i vrijeme", "number in text": "broj u tekstu", "other text": "drugačiji tekst" } as Record<string, string> },
};

/** One line for each change, without the way there that every line would repeat. */
export function describe(changes: Change[], lang: "en" | "me" = "en"): string[] {
  const w = WORDS[lang];
  const percent = (n: number) => (n > 0 && n < 0.01 ? "<1%" : n < 1 && n > 0.99 ? ">99%" : `${Math.round(n * 100)}%`);
  const word = (s = "") => (w.words[s] ?? s.split(" or ").map((x) => w.words[x] ?? x).join(` ${w.words.or ?? "or"} `));
  const fill = (s: string, ...a: string[]) => a.reduce((t, x, i) => t.replace(`{${i}}`, () => x), s);
  const name = (p: string) => p.replace(/^\[\]\.?|^\./, "") || w.all;
  const names = changes.map((c) => name(c.path));
  const width = Math.min(40, Math.max(0, ...names.map((n) => n.length)));
  return changes.map((c, i) => {
    const some = c.share !== undefined && c.share < 1 ? `, ${fill(w.in, percent(c.share))}` : "";
    const text = c.kind === "gone" ? w.gone + (c.maybe ? `, ${fill(w.maybe, name(c.maybe))}` : "")
      : c.kind === "new" ? w.new + some
      : c.kind === "type" ? fill(some ? w.also : w.type, word(c.before), word(c.now)) + some
      : c.kind === "form" ? fill(w.form, word(c.before), word(c.now))
      : c.kind === "empty" ? (c.now === "list" ? w.list : w.empty + some)
      : c.kind === "value" ? fill(w.value, c.now!)
      : fill(w.emptier, percent(Number(c.before)), percent(c.share!));
    return `${c.breaking ? "!" : " "} ${names[i].padEnd(width)}  ${text}`;
  });
}
