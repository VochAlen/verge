/** Counting, sums and extremes over a whole answer. Models see long lists shortened, and are bad at sums. */
import { isMissing, readNumber } from "../data/tidy.js";

export const OPS = ["count", "list", "sum", "average", "max", "min"] as const;
export type Op = (typeof OPS)[number];
export interface Question { op: Op; /** E.g. "properties.mag". Not needed for count. For list, the fields to show: "id, item". */ field?: string | null; /** E.g. "status = paid and seats > 2" */ where?: string | null; /** With max and min: so many of the first, not only the one. */ top?: number }
export interface Computed { op: Op; field?: string; where?: string; records: number; /** Records that fit the condition, and have a number in the field where one is needed. */ counted: number; /** For list, how many fit. */ result: number | null; /** So many records had a number as text, and it was read as a number. */ converted?: number; /** For max and min: the records that have it. For list: those that fit, up to 50. */ found?: unknown[] }

export type Rec = Record<string, unknown>;
const isObject = (v: unknown): v is Rec => v !== null && typeof v === "object" && !Array.isArray(v);
/** The way to a list, e.g. "daily" or "[1]". `$` is the whole answer as one record. */
interface Table { path: string; records: Rec[] }

/** All lists of records in an answer, the longest first. Lists side by side, such as `{ time: [], temp: [] }`, are one table. */
export function tablesIn(data: unknown): Table[] {
  const tables: Table[] = [];
  const visit = (v: unknown, path: string, depth: number): void => {
    if (depth > 5) return;
    if (Array.isArray(v)) {
      if (v.length === 0 || v.some(isObject)) tables.push({ path, records: v.filter(isObject) });
      if (v.length <= 50) v.forEach((x, i) => { if (Array.isArray(x)) visit(x, `${path}[${i}]`, depth + 1); });
      return;
    }
    if (!isObject(v)) return;
    const lists = Object.entries(v).filter((e): e is [string, unknown[]] => Array.isArray(e[1]) && e[1].length > 0 && !e[1].some((x) => x !== null && typeof x === "object"));
    const length = lists[0]?.[1].length;
    if (lists.length >= 2 && lists.every(([, l]) => l.length === length)) tables.push({ path, records: lists[0][1].map((_, i) => Object.fromEntries(lists.map(([k, l]) => [k, l[i]]))) });
    for (const [k, x] of Object.entries(v)) visit(x, path ? `${path}.${k}` : k, depth + 1);
  };
  visit(data, "", 0);
  tables.sort((a, b) => b.records.length - a.records.length);
  if (isObject(data)) tables.push({ path: "$", records: [data] });
  return tables;
}

const plainName = (field: string): string => field.trim().toLowerCase().replace(/^\$?\.|\[\d*\]/g, "");

/** Finds "properties.mag", and also "mag" when only one field has that name. */
function pathOf(records: Rec[], field: string): string[] | undefined {
  const paths = pathsOf(records);
  const wanted = plainName(field);
  const exact = paths.get(wanted);
  if (exact) return exact;
  // The model may have written the way to the list as well: "features.properties.mag".
  const ends = [...paths].filter(([k]) => k.endsWith(`.${wanted}`) || wanted.endsWith(`.${k}`)).sort((a, b) => b[0].length - a[0].length);
  return ends.length === 1 || (ends.length > 1 && wanted.endsWith(`.${ends[0][0]}`)) ? ends[0][1] : undefined;
}
function pathsOf(records: Rec[]): Map<string, string[]> {
  const paths = new Map<string, string[]>();
  const walk = (v: Rec, path: string[]) => { for (const [k, x] of Object.entries(v)) { const p = [...path, k]; paths.set(p.join(".").toLowerCase(), p); if (isObject(x) && p.length < 5) walk(x, p); } };
  // All of them: a field that only the last record has is a field too.
  for (const r of records) walk(r, []);
  return paths;
}
const names = (records: Rec[]): string[] => { const paths = pathsOf(records); return [...paths].filter(([k]) => ![...paths.keys()].some((o) => o.startsWith(`${k}.`))).map(([, p]) => p.join(".")); };
/** The fields of the longest list that hold numbers. */
export const numbersIn = (data: unknown): string[] => {
  const [t] = tablesIn(data);
  if (!t) return [];
  const some = t.records.slice(0, 200);
  return names(t.records).filter((f) => some.some((r) => typeof read(r, f.split(".")) === "number") && !/(^|[._])(id|lat|lng|lon|latitude|longitude|code|status|tsunami)$/i.test(f)).slice(0, 40);
};
/** The fields of the longest list. */
export const fieldsOf = (data: unknown): string[] => { const [t] = tablesIn(data); return t ? names(t.records).slice(0, 40) : []; };
/** What stands in a field, in every record of the longest list. Without a field, the records. */
export function valuesOf(data: unknown, field: string | undefined): unknown[] { const [t] = tablesIn(data); return !t ? [] : field === undefined ? t.records : t.records.map((r) => read(r, field.split("."))); }
/** The fields of the longest list that hold words, by which records can be told apart: no addresses, no days, no numbers. */
export const textsIn = (data: unknown): string[] => fieldsOf(data).filter((f) => {
  const v = valuesOf(data, f).filter((x) => x !== null && x !== undefined && x !== "");
  return v.length > 0 && v.every((x) => typeof x === "string" && x.length <= 200 && !/^https?:|^\d{4}-\d\d-\d\d/.test(x)) && v.some((x) => toNumber(x) === undefined) && new Set(v).size > 1 && !/(^|[._])(id|ids|code|net|url|hash|uuid)$/i.test(f);
}).slice(0, 12);
const read = (r: Rec, path: string[]): unknown => path.reduce<unknown>((v, k) => (isObject(v) ? v[k] : undefined), r);

const toNumber = (v: unknown): number | undefined => (typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? readNumber(v, ".") : undefined);

/** "15.20", which many APIs send for 15.2. */
const isTextNumber = (v: unknown): boolean => typeof v === "string" && toNumber(v) !== undefined;

export interface Test { field: string; op: string; text: string; n?: number }
export function testsIn(where: string): Test[] {
  return where.split(/\s+and\s+|\s*&&\s*/i).map((part) => {
    const m = /^\s*(.+?)\s*(>=|<=|!=|==?|>|<|\bcontains\b)\s*(.*?)\s*$/i.exec(part);
    if (!m || /\s+or\s+|\|\|/i.test(part)) throw new Error(`cannot read the condition ${JSON.stringify(part)}. Write it like: status = paid and seats > 2`);
    const text = m[3].replace(/^(["'])(.*)\1$/, "$2");
    return { field: m[1], op: m[2].toLowerCase(), text, n: toNumber(text) };
  });
}

function fits(v: unknown, { op, text, n }: Test): boolean {
  let plain = v === null || v === undefined || (v === "" && text === "null") ? "null" : typeof v === "object" ? JSON.stringify(v) : String(v);
  if (op === "contains") return plain.toLowerCase().includes(text.toLowerCase());
  // A day is compared with the day of a moment, so that "<= 2026-12-29" takes in that whole day.
  if (/^\d{4}-\d\d-\d\d$/.test(text) && /^\d{4}-\d\d-\d\d[T ]/.test(plain)) plain = plain.slice(0, 10);
  const x = toNumber(v);
  const [a, b] = x !== undefined && n !== undefined ? [x, n] : [plain.toLowerCase(), text.toLowerCase()];
  if (op === "=" || op === "==") return a === b;
  if (op === "!=") return a !== b;
  if (v === null || v === undefined || v === "") return false;
  // "N/A" is not more than 5.
  if (n !== undefined && x === undefined) return false;
  return op === ">" ? a > b : op === "<" ? a < b : op === ">=" ? a >= b : a <= b;
}

export interface Work {
  /** Where the records are, to find the same place next time, also when it is empty then. */
  table: string;
  /** The fields that the result rests on, with their full names. */
  fields: string[];
  records: number;
  matching: Rec[];
  all: Rec[];
  /** Records whose number in the condition came as text. */
  texts: Set<Rec>;
  read(r: Rec, field: string): unknown;
}
/** Finds the list that has the fields, and the records in it that fit. `table` and `known` come from an earlier time. */
export function find(data: unknown, fields: string[], where?: string | null, { table: wanted, known = [] }: { table?: string; known?: string[] } = {}): Work {
  const tests = where?.trim() ? testsIn(where) : [];
  const all = [...fields, ...tests.map((t) => t.field)];
  let tables = tablesIn(data);
  if (wanted !== undefined) { tables = tables.filter((t) => t.path === wanted); if (tables.length === 0) throw new Error(`there is no ${wanted === "" ? "list" : wanted} any more`); }
  if (tables.length === 0) throw new Error("there is no list in this data");
  // "daily.time" means the time in daily, also when hourly is longer and has a time as well.
  const near = (t: Table) => t.path !== "$" && t.path !== "" && all.some((f) => plainName(f).startsWith(`${plainName(t.path)}.`));
  tables = [...tables.filter(near), ...tables.filter((t) => !near(t))];
  const optional = new Set(known.map(plainName));
  const resolve = (t: Table) => {
    const found = new Map<string, string[] | [string[], string[]]>();
    for (const f of all) {
      // "actual_departure - scheduled_departure": what lies between two moments, in minutes, or the difference of two numbers.
      const two = /^(.+?)\s+-\s+(.+)$/.exec(f), a = two && pathOf(t.records, two[1]), b = two && pathOf(t.records, two[2]);
      if (a && b) { found.set(f, [a, b]); continue; }
      const path = pathOf(t.records, f) ?? (t.records.length === 0 || optional.has(plainName(f)) ? f.split(".") : undefined);
      if (!path) return undefined;
      found.set(f, path);
    }
    return found;
  };
  // An empty list has no fields to look at. It is only meant when nothing else has them.
  const order = [...tables.filter((t) => t.records.length > 0 && (t.path !== "$" || all.length > 0)), ...tables.filter((t) => t.records.length === 0), ...tables.filter((t) => t.path === "$" && all.length === 0)];
  for (const t of order) {
    const found = resolve(t);
    if (!found) continue;
    const get = (r: Rec, f: string) => { const p = found.get(f)!; return Array.isArray(p[0]) ? between(read(r, p[0]), read(r, p[1] as string[])) : read(r, p as string[]); };
    const texts = new Set(t.records.filter((r) => tests.some((x) => x.n !== undefined && x.op !== "contains" && isTextNumber(get(r, x.field)))));
    return { table: t.path, fields: [...new Set([...found.values()].flatMap((p) => (Array.isArray(p[0]) ? (p as [string[], string[]]).map((x) => x.join(".")) : [(p as string[]).join(".")])))], records: t.records.length, matching: t.records.filter((r) => tests.every((x) => fits(get(r, x.field), x))), texts, all: t.records, read: get };
  }
  const bad = all.find((f) => !order.some((t) => pathOf(t.records, f))) ?? all[0];
  throw new Error(`there is no field ${JSON.stringify(bad)}${order.some((t) => pathOf(t.records, bad)) ? " together with the others" : ""}. There are: ${[...new Set(order.flatMap((t) => names(t.records)))].slice(0, 60).join(", ")}`);
}

const MOMENT = /^\d{4}-\d\d-\d\d[T ]\d\d:\d\d/;
/** Minutes between two moments, or the difference of two numbers. Empty when one of them is missing. */
function between(a: unknown, b: unknown): number | null {
  if (typeof a === "string" && typeof b === "string" && MOMENT.test(a) && MOMENT.test(b)) { const n = (Date.parse(a) - Date.parse(b)) / 60_000; return Number.isNaN(n) ? null : n; }
  const x = toNumber(a), y = toNumber(b);
  return x === undefined || y === undefined ? null : x - y;
}
const split = (fields?: string | null): string[] => (fields ?? "").split(",").map((f) => f.trim()).filter(Boolean);
/** Only the named fields of a record. */
export const only = (w: Work, r: Rec, fields: string[]): Rec => (fields.length === 0 ? r : Object.fromEntries(fields.map((f) => [f, w.read(r, f) ?? null])));

export function compute(data: unknown, { op, field, where, top }: Question, again: { table?: string; known?: string[] } = {}): Computed {
  if (!OPS.includes(op)) throw new Error(`op must be one of ${OPS.join(", ")}`);
  const asked = { op, ...(field ? { field } : {}), ...(where?.trim() ? { where } : {}), ...(top && (op === "max" || op === "min") ? { top } : {}) };
  if (op === "count" || op === "list") {
    const show = op === "list" ? split(field) : [];
    const w = find(data, show, where, again);
    return { ...asked, records: w.records, counted: w.matching.length, result: w.matching.length, ...(w.texts.size ? { converted: w.texts.size } : {}), ...(op === "list" ? { found: w.matching.slice(0, 50).map((r) => only(w, r, show)) } : {}) };
  }
  if (!field) throw new Error(`${op} needs a field`);
  const w = find(data, [field], where, again);
  const texts = new Set([...w.texts, ...w.matching.filter((r) => isTextNumber(w.read(r, field)))]);
  const base = { ...asked, records: w.records, ...(texts.size ? { converted: texts.size } : {}) };
  const pairs = w.matching.map((r) => [toNumber(w.read(r, field)), r] as const).filter((p): p is readonly [number, Rec] => p[0] !== undefined);
  if (pairs.length === 0) {
    if (w.matching.some((r) => !isMissing(w.read(r, field)))) throw new Error(`${field} has no numbers`);
    // Nothing adds up to 0, but nothing has no average and no largest.
    return { ...base, counted: 0, result: op === "sum" ? 0 : null };
  }
  const values = pairs.map(([n]) => n);
  // Without this, 0.1 + 0.2 would be told as 0.30000000000000004.
  const tidy = (n: number) => Number(n.toPrecision(12));
  if (op === "sum" || op === "average") { const sum = values.reduce((a, b) => a + b, 0); return { ...base, counted: pairs.length, result: tidy(op === "sum" ? sum : sum / pairs.length) }; }
  const result = values.reduce((a, b) => (op === "max" ? Math.max(a, b) : Math.min(a, b)));
  if (top) return { ...base, counted: pairs.length, result, found: [...pairs].sort(([a], [b]) => (op === "max" ? b - a : a - b)).slice(0, top).map(([n, r]) => (field.includes(" - ") ? { [field]: tidy(n), ...r } : r)) };
  return { ...base, counted: pairs.length, result, found: pairs.filter(([n]) => n === result).slice(0, 3).map(([, r]) => r) };
}

/** 1798474915000 says nothing to a model. Fields that are clearly moments become dates it can read. */
export function readable(data: unknown): unknown {
  const visit = (v: unknown, key: string): unknown => {
    if (Array.isArray(v)) return v.map((x) => visit(x, key));
    if (isObject(v)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, visit(x, k)]));
    if (typeof v !== "number" || !Number.isInteger(v) || !/(time|date|stamp|_at|At|updated|created|expires|sunrise|sunset)(_i)?$|^dt$/.test(key) || /offset|zone|_ms$/i.test(key)) return v;
    const ms = v > 1e11 && v < 5e12 ? v : v > 5e8 && v < 5e9 ? v * 1000 : undefined;
    return ms === undefined ? v : `${new Date(ms).toISOString().slice(0, 16)}Z`;
  };
  return visit(data, "");
}
