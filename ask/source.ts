/** Finds where in a text a value stands. This is how an answer is held against its source. */
import { readDate, readNumber } from "../data/tidy.js";

export interface Place {
  /** Line in the source, from 1. */
  line: number;
  /** The whole line, so that a person can see the value in its surroundings. */
  text: string;
}

export type Grounded = "text" | "number" | "date";

export function findInSource(value: unknown, kind: Grounded, source: string): Place | undefined {
  const at = kind === "text" ? findText(String(value), source) : kind === "number" ? findNumber(Number(value), source) : findDate(String(value), source);
  if (at === undefined) return undefined;
  const line = source.slice(0, at).split(/\r?\n/).length;
  return { line, text: source.split(/\r?\n/)[line - 1].trim().slice(0, 300) };
}

/** Letter case, kinds of quotation marks and dashes, and the amount of white space do not matter. */
function plain(text: string): { text: string; at: number[] } {
  const out: string[] = [];
  const at: number[] = [];
  // A letter and its separate accent count as one.
  for (const { 0: raw, index: i } of text.matchAll(/\P{M}\p{M}*|\p{M}+/gu)) {
    const ch = raw.normalize("NFC");
    let c = /\s/.test(ch) ? " " : /[„“”«»]/.test(ch) ? '"' : /[‘’]/.test(ch) ? "'" : /[‐‑–—]/.test(ch) ? "-" : ch;
    if (c.toLowerCase().length === c.length) c = c.toLowerCase();
    if (c !== " " || out.at(-1) !== " ") {
      out.push(c);
      for (let k = 0; k < c.length; k++) at.push(i);
    }
  }
  return { text: out.join(""), at };
}

function findText(value: string, source: string): number | undefined {
  const wanted = plain(value.trim()).text;
  const { text, at } = plain(source);
  if (wanted === "") return undefined;
  const word = (c: string | undefined) => c !== undefined && /[\p{L}\p{N}]/u.test(c);
  // "Ana" must not be found inside "Anastasija".
  for (let i = text.indexOf(wanted); i !== -1; i = text.indexOf(wanted, i + 1)) {
    if (!(word(wanted[0]) && word(text[i - 1])) && !(word(wanted.at(-1)) && word(text[i + wanted.length]))) return at[i];
  }
  return undefined;
}

/** "1.250,00", "1,250.00", "1 250,00" and "1250" are the same number. */
function findNumber(value: number, source: string): number | undefined {
  for (const m of source.matchAll(/(?<![\p{L}\d.,])(?:\d{1,3}(?:[ \u00a0\u202f]\d{3})+(?:[.,]\d+)?(?!\d)|\d(?:[\d.,]*\d)?)/gu)) {
    const before = source.slice(Math.max(0, m.index - 2), m.index);
    const negative = /(?:^|[^\p{L}\p{N}])[-−–]$/u.test(before);
    const parts = /[ \u00a0\u202f]/.test(m[0]) ? [m[0].replace(/[ \u00a0\u202f]/g, ""), ...m[0].split(/[ \u00a0\u202f]/)] : [m[0]];
    for (const part of parts) {
      for (const decimal of [".", ","] as const) {
        const n = readNumber(part, decimal);
        if (n !== undefined && (negative ? -n : n) === value) return m.index;
      }
    }
  }
  return undefined;
}

const MONTHS = ["jan", "feb", "mar", "apr", "maj|may", "jun", "jul", "avg|aug", "sep", "okt|oct", "nov", "dec"].map((s) => new RegExp(`^(?:${s})`, "i"));

function findDate(value: string, source: string): number | undefined {
  const [year, month, day] = value.slice(0, 10).split("-").map(Number);
  for (const m of source.matchAll(/(?<!\d)(?:\d{4}-\d{1,2}-\d{1,2}|\d{1,2}([./-]) ?\d{1,2}\1 ?\d{4})(?!\d)/g)) {
    const text = m[0].replace(/ /g, "");
    if (readDate(text, "dmy")?.text === value || readDate(text, "mdy")?.text === value) return m.index;
  }
  // "3. novembar 2026", "3 November 2026", "November 3, 2026"
  for (const m of source.matchAll(/(?<!\d)(?:(\d{1,2})(?:\.|st|nd|rd|th)? +(\p{L}{3,10})\.?,?|(\p{L}{3,10})\.? +(\d{1,2})(?:st|nd|rd|th)?,?) +(\d{4})(?!\d)/gu)) {
    if (Number(m[5]) === year && Number(m[1] ?? m[4]) === day && MONTHS[month - 1]?.test(m[2] ?? m[3])) return m.index;
  }
  return undefined;
}
