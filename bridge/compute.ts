/** Counting, sums and extremes over a whole answer. Models see long lists shortened, and are bad at sums. */
import { readNumber } from "../data/tidy.js";

export const OPS = ["count", "sum", "average", "max", "min"] as const;
export type Op = (typeof OPS)[number];
export interface Question { op: Op; /** E.g. "properties.mag". Not needed for count. */ field?: string | null; /** E.g. "status = paid and seats > 2" */ where?: string | null }
export interface Computed { op: Op; field?: string; where?: string; records: number; /** Records that have a number in the field. */ counted: number; result: number | null; /** For max and min: the records that have it. */ found?: unknown[] }

type Rec = Record<string, unknown>;
const isObject = (v: unknown): v is Rec => v !== null && typeof v === "object" && !Array.isArray(v);

/** The longest list of records in an answer. Lists side by side, such as `{ time: [], temp: [] }`, are one table. */
export function recordsIn(data: unknown): Rec[] {
  let best: Rec[] = [];
  const take = (list: Rec[]) => { if (list.length > best.length) best = list; };
  const visit = (v: unknown, depth: number): void => {
    if (depth > 5) return;
    if (Array.isArray(v)) {
      if (v.some(isObject)) take(v.filter(isObject));
      if (v.length <= 50) for (const x of v) if (Array.isArray(x)) visit(x, depth + 1);
      return;
    }
    if (!isObject(v)) return;
    const lists = Object.entries(v).filter((e): e is [string, unknown[]] => Array.isArray(e[1]) && e[1].length > 0 && !e[1].some((x) => x !== null && typeof x === "object"));
    const length = lists[0]?.[1].length;
    if (lists.length >= 2 && lists.every(([, l]) => l.length === length)) take(lists[0][1].map((_, i) => Object.fromEntries(lists.map(([k, l]) => [k, l[i]]))));
    for (const x of Object.values(v)) visit(x, depth + 1);
  };
  visit(data, 0);
  return best.length > 0 ? best : isObject(data) ? [data] : [];
}

/** Finds "properties.mag", and also "mag" when only one field has that name. */
function finder(records: Rec[], field: string): (r: Rec) => unknown {
  const paths = new Map<string, string[]>();
  const walk = (v: Rec, path: string[]) => { for (const [k, x] of Object.entries(v)) { const p = [...path, k]; paths.set(p.join(".").toLowerCase(), p); if (isObject(x) && p.length < 5) walk(x, p); } };
  for (const r of records.slice(0, 200)) walk(r, []);
  const wanted = field.trim().toLowerCase().replace(/^\$?\.|\[\]/g, "");
  let path = paths.get(wanted);
  if (!path) {
    // The model may have written the way to the list as well: "features.properties.mag".
    const ends = [...paths].filter(([k]) => k.endsWith(`.${wanted}`) || wanted.endsWith(`.${k}`)).sort((a, b) => b[0].length - a[0].length);
    if (ends.length === 1 || (ends.length > 1 && wanted.endsWith(`.${ends[0][0]}`))) path = ends[0][1];
  }
  if (!path) throw new Error(`there is no field ${JSON.stringify(field)}. There are: ${[...paths].filter(([k]) => ![...paths.keys()].some((o) => o.startsWith(`${k}.`))).map(([, p]) => p.join(".")).slice(0, 60).join(", ")}`);
  return (r) => path.reduce<unknown>((v, k) => (isObject(v) ? v[k] : undefined), r);
}

const toNumber = (v: unknown): number | undefined => (typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? readNumber(v, ".") : undefined);

function filter(records: Rec[], where: string): Rec[] {
  const tests = where.split(/\s+and\s+|\s*&&\s*/i).map((part) => {
    const m = /^\s*(.+?)\s*(>=|<=|!=|==?|>|<|\bcontains\b)\s*(.*?)\s*$/i.exec(part);
    if (!m) throw new Error(`cannot read the condition ${JSON.stringify(part)}. Write it like: status = paid and seats > 2`);
    const get = finder(records, m[1]);
    const text = m[3].replace(/^(["'])(.*)\1$/, "$2");
    const n = toNumber(text);
    const op = m[2].toLowerCase();
    return (r: Rec): boolean => {
      const v = get(r);
      const plain = v === null || v === undefined ? "null" : typeof v === "object" ? JSON.stringify(v) : String(v);
      if (op === "contains") return plain.toLowerCase().includes(text.toLowerCase());
      const x = toNumber(v);
      const [a, b] = x !== undefined && n !== undefined ? [x, n] : [plain.toLowerCase(), text.toLowerCase()];
      if (op === "=" || op === "==") return a === b;
      if (op === "!=") return a !== b;
      if (v === null || v === undefined) return false;
      return op === ">" ? a > b : op === "<" ? a < b : op === ">=" ? a >= b : a <= b;
    };
  });
  return records.filter((r) => tests.every((t) => t(r)));
}

export function compute(data: unknown, { op, field, where }: Question): Computed {
  if (!OPS.includes(op)) throw new Error(`op must be one of ${OPS.join(", ")}`);
  const all = recordsIn(data);
  if (all.length === 0) throw new Error("there is no list in this data");
  const records = where?.trim() ? filter(all, where) : all;
  const base = { op, ...(field ? { field } : {}), ...(where?.trim() ? { where } : {}), records: all.length };
  if (op === "count") return { ...base, counted: records.length, result: records.length };
  if (!field) throw new Error(`${op} needs a field`);
  const get = finder(all, field);
  const pairs = records.map((r) => [toNumber(get(r)), r] as const).filter((p): p is readonly [number, Rec] => p[0] !== undefined);
  if (pairs.length === 0) return { ...base, counted: 0, result: null };
  const values = pairs.map(([n]) => n);
  // Without this, 0.1 + 0.2 would be told as 0.30000000000000004.
  const tidy = (n: number) => Number(n.toPrecision(12));
  if (op === "sum" || op === "average") { const sum = values.reduce((a, b) => a + b, 0); return { ...base, counted: pairs.length, result: tidy(op === "sum" ? sum : sum / pairs.length) }; }
  const result = values.reduce((a, b) => (op === "max" ? Math.max(a, b) : Math.min(a, b)));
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
