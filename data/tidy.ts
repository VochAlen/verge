/**
 * Fixes what is only a matter of writing: spaces, "1.250,00 €", "5.11.2026", "da".
 * A value that cannot be read stays as it is, so that the contract rejects it.
 */
import type { Type } from "../types.js";
import type { Table } from "./table.js";

export interface Formats {
  decimal: "." | ",";
  /** Order in dates with slashes. Dates with dots are always day first. */
  dates: "dmy" | "mdy";
}
export interface Detected extends Formats {
  /** The data does not show which reading is right, e.g. every price looks like "1.250". */
  unsure: { decimal: boolean; dates: boolean };
}

const MISSING = new Set(["", "-", "–", "—", "n/a", "null", "none", "nema"]);
export function isMissing(v: unknown): boolean {
  if (v === null || v === undefined) return true;
  if (typeof v !== "string") return false;
  // Most cells are longer than any of the words, and this runs for every cell.
  if (v.length > 4 && v.charCodeAt(0) > 32 && v.charCodeAt(0) < 128 && v.charCodeAt(v.length - 1) > 32) return false;
  return MISSING.has(v.trim().toLowerCase());
}

/** 1 for a string of digits only, 0 if it may be a number or date, -1 if it starts like neither. */
function shape(s: string): 1 | 0 | -1 {
  const first = s.charCodeAt(0);
  if (first >= 65 && first <= 122) return -1; // a letter
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); if (c < 48 || c > 57) return 0; }
  return s.length > 0 ? 1 : 0;
}

const NUMBER = /^[+-]?\d+(?:[.,]\d+)*$/;
const DATE = /^(\d{1,2})([./-])\s*(\d{1,2})\2\s*(\d{4})\.?(?:[ ,T]+(.*))?$/;
const ISO_DATE = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ]+(.*))?$/;
const TIME = /^(\d{1,2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?\s*(Z|[+-]\d{2}:?\d{2})?$/;

/** Removes currency signs and the spaces that some countries write between thousands. */
function bareNumber(s: string): string {
  return s.trim().replace(/^[€$£]\s*|\s*(?:[€$£]|EUR|USD|GBP|KM|RSD)$/gi, "").replace(/(\d)[\s\u00a0\u202f'](?=\d{3}(?:\D|$))/g, "$1");
}

export function readNumber(text: string, decimal: "." | ","): number | undefined {
  const kind = shape(text);
  if (kind === 1) return Number(text);
  if (kind === -1) return undefined;
  const s = bareNumber(text);
  if (!NUMBER.test(s)) return undefined;
  const marks = s.match(/[.,]/g) ?? [];
  let point = -1; // position of the decimal mark
  if (new Set(marks).size === 2) point = Math.max(s.lastIndexOf("."), s.lastIndexOf(","));
  else if (marks.length === 1) {
    const at = s.search(/[.,]/);
    // Only three digits after the mark can also mean thousands: "1.250". "0.125" cannot.
    const couldBeThousands = s.length - at === 4 && /^[+-]?[1-9]\d{0,2}[.,]/.test(s);
    if (!couldBeThousands || s[at] === decimal) point = at;
  }
  const whole = point === -1 ? s : s.slice(0, point);
  if (/[.,]/.test(whole) && !/^[+-]?\d{1,3}([.,])\d{3}(?:\1\d{3})*$/.test(whole)) return undefined;
  if (point !== -1 && whole.includes(s[point])) return undefined;
  return Number(whole.replace(/[.,]/g, "") + (point === -1 ? "" : `.${s.slice(point + 1)}`));
}

export function readDate(value: unknown, order: "dmy" | "mdy"): { text: string; time: boolean } | undefined {
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return undefined;
    const iso = value.toISOString(); // spreadsheets give the local time as UTC
    return iso.endsWith("T00:00:00.000Z") ? { text: iso.slice(0, 10), time: false } : { text: iso.slice(0, 19), time: true };
  }
  if (typeof value !== "string") return undefined;
  if (value.length < 8 || shape(value) !== 0) return undefined; // the shortest date is 1.1.2026
  const s = value.trim();
  const iso = ISO_DATE.exec(s);
  const local = iso ? null : DATE.exec(s);
  if (!iso && !local) return undefined;
  let [y, m, d, rest] = iso ? [iso[1], iso[2], iso[3], iso[4]] : [local![4], local![3], local![1], local![5]];
  if (local && local[2] !== "." && order === "mdy") [m, d] = [d, m];
  const [year, month, day] = [Number(y), Number(m), Number(d)];
  if (month < 1 || month > 12 || day < 1 || day > new Date(Date.UTC(year, month, 0)).getUTCDate()) return undefined;
  const pad = (n: string | number) => String(n).padStart(2, "0");
  const date = `${y}-${pad(m)}-${pad(d)}`;
  if (!rest) return { text: date, time: false };
  const t = TIME.exec(rest.trim());
  if (!t || Number(t[1]) > 23 || Number(t[2]) > 59 || Number(t[3] ?? 0) > 59) return undefined;
  return { text: `${date}T${pad(t[1])}:${t[2]}:${t[3] ?? "00"}${t[4] ?? ""}`, time: true };
}

const YES = new Set(["true", "yes", "da"]);
const NO = new Set(["false", "no", "ne"]);
export function readBool(text: string): boolean | undefined {
  const s = text.trim().toLowerCase();
  return YES.has(s) ? true : NO.has(s) ? false : undefined;
}

/** Finds how the file writes numbers and dates. */
export function detectFormats(table: Table): Detected {
  let comma = 0, dot = 0, eitherNumber = 0, dmy = 0, mdy = 0, eitherDate = 0;
  for (const row of table.rows) {
    for (const cell of row) {
      if (typeof cell !== "string" || cell.length > 40 || shape(cell) !== 0) continue;
      const s = bareNumber(cell);
      if (NUMBER.test(s)) {
        const both = s.includes(".") && s.includes(",");
        const at = both ? Math.max(s.lastIndexOf("."), s.lastIndexOf(",")) : s.search(/[.,]/);
        if (at === -1) continue;
        if (both || (s.length - at !== 4 && s.indexOf(s[at], at + 1) === -1)) { if (s[at] === ",") comma++; else dot++; }
        else if (s.length - at === 4) eitherNumber++;
        continue;
      }
      const d = DATE.exec(cell.trim());
      if (!d || d[2] === ".") continue;
      if (Number(d[1]) > 12) dmy++;
      else if (Number(d[3]) > 12) mdy++;
      else if (d[1] !== d[3]) eitherDate++;
    }
  }
  return {
    decimal: comma > dot ? "," : ".",
    dates: mdy > dmy ? "mdy" : "dmy",
    unsure: { decimal: eitherNumber > 0 && comma === 0 && dot === 0, dates: eitherDate > 0 && dmy === 0 && mdy === 0 },
  };
}

/** Fits no text, so the contract rejects it. */
export const UNREADABLE = false;

/** Fits a value to a type of the contract. Tags named Date and DateTime mean ISO dates. */
export function tidy(value: unknown, type: Type, formats: Formats): unknown {
  if (isMissing(value)) return null;
  switch (type.kind) {
    case "generic":
      if (type.name === "Option") return tidy(value, type.args[0], formats);
      if ((type.name === "Array" || type.name === "NonEmpty") && Array.isArray(value)) return value.map((v) => tidy(v, type.args[0], formats));
      return value;
    case "object": case "schema":
      if (typeof value !== "object" || Array.isArray(value)) return value;
      return Object.fromEntries(Object.entries(value as object).map(([k, v]) => {
        const field = type.fields.get(k);
        return [k, field ? tidy(v, field, formats) : v];
      }));
    case "tag": {
      if (type.name !== "Date" && type.name !== "DateTime") return tidy(value, type.base, formats);
      const date = readDate(value, formats.dates);
      // Not null, which an optional field would accept: the unreadable date would be lost.
      if (!date) return UNREADABLE;
      if (type.name === "Date") return date.text.slice(0, 10);
      return date.time ? date.text : `${date.text}T00:00:00`;
    }
    case "primitive":
      if (value instanceof Date) return readDate(value, formats.dates)?.text ?? UNREADABLE;
      if (type.name === "string") return typeof value === "string" ? value.trim() : typeof value === "number" || typeof value === "boolean" ? String(value) : value;
      if (typeof value !== "string") return value;
      if (type.name === "int" || type.name === "float") return readNumber(value, formats.decimal) ?? value;
      if (type.name === "bool") return readBool(value) ?? value;
      return value;
    default: return value;
  }
}
