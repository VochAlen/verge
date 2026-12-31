/** Runs a recipe. No AI, no files and no keys in here, so that a browser can do it too. */
import { type Change, type Seen, compare, remember } from "../data/changed.js";
import { isMissing, readNumber } from "../data/tidy.js";
import type { Lang } from "../messages.js";
import { type Api, resolvePath } from "./api.js";
import { OPS, type Op, type Rec, compute, find, only, testsIn } from "./compute.js";
import { type Notice, tell } from "./notice.js";
import { type Completeness, completeness } from "./whole.js";

export const RECIPE_OPS = [...OPS, "value"] as const;
export type RecipeOp = Op | "value";
export interface Part {
  label: string;
  /** The name under which a key for this API is looked up. The key itself is never in here. */
  api: string;
  base: string;
  /** May hold days that move, such as {today+1}. */
  path: string;
  op: RecipeOp;
  field?: string;
  where?: string;
  show?: string[];
  /** Where the records were, which fields are used, and how they looked. */
  table: string;
  fields: string[];
  /** How many records there were, and how many of them fitted, when it was saved. */
  had?: { records: number; fitted: number };
  seen: Seen;
}
export interface Recipe { version: 1; question: string; saved: string; /** "Today" is the day in this time zone. */ zone: string; parts: Part[] }
/** A recipe as TypeScript sees it in an imported JSON file, where 1 is only a number. */
export interface RecipeFile { version: number; question: string; zone: string; parts: readonly { api: string; base: string; path: string; op: string }[] }
export interface PartResult { label: string; op: RecipeOp; value: unknown; /** The records behind it: for list, and for max and min. */ records?: Rec[]; /** Whether the API sent all its records. Not there when the answer was a single record. */ completeness?: Completeness }
export interface RunResult { question: string; /** Of the first part; for a list, how many. */ value: unknown; parts: PartResult[]; /** Something about the API is new. The result still holds, but look at it. The same stands in `notices`. */ warnings: Change[]; /** Everything there is to know about the result besides the result. */ notices: Notice[] }
/** Reads an address. The answer must have gone through `readable`. */
export type Load = (address: string, part: { api: string; base: string }) => Promise<unknown>;

/** The API no longer has what the recipe rests on. There is deliberately no result. */
export class RecipeError extends Error { constructor(message: string, readonly changes: Change[] = [], /** The reason in a form for programs, where it is not a change. */ readonly notice?: Notice) { super(message); } }
const none = (notice: Notice) => new RecipeError(tell(notice), [], notice);

// --- Days that move ---------------------------------------------------------

const DAY = 86_400_000;
const HOLDER = /\{(today|week_start|week_end|month_start|month_end|year_start|year_end|year|month)(?:([+-]\d{1,4}))?\}/g;
const iso = (t: number): string => new Date(t).toISOString().slice(0, 10);

export function expand(text: string, now: Date, zone: string): string {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: zone, year: "numeric", month: "numeric", day: "numeric" }).formatToParts(now).map((p) => [p.type, Number(p.value)]));
  const { year, month, day } = parts;
  const today = Date.UTC(year, month - 1, day);
  const done = text.replace(HOLDER, (_, name: string, by = "0") => {
    const n = Number(by);
    if (name === "year") return String(year + n);
    if (name === "month") return iso(Date.UTC(year, month - 1 + n, 1)).slice(0, 7);
    // The week starts on Monday.
    const at = name === "today" ? today : name === "week_start" ? today - ((new Date(today).getUTCDay() + 6) % 7) * DAY : name === "week_end" ? today + ((7 - new Date(today).getUTCDay()) % 7) * DAY
      : name === "month_start" ? Date.UTC(year, month - 1, 1) : name === "month_end" ? Date.UTC(year, month, 0) : name === "year_start" ? Date.UTC(year, 0, 1) : Date.UTC(year, 11, 31);
    return iso(at + n * DAY);
  });
  const left = /\{[^{}]*\}/.exec(done);
  if (left) throw new Error(`${left[0]} is not known. There are {today}, {week_start}, {week_end}, {month_start}, {month_end}, {year_start}, {year_end}, each also with days, as in {today-7}, and {month} and {year}`);
  return done;
}

// --- Running ----------------------------------------------------------------

/** Runs without AI. Throws `RecipeError` when the API has changed in a way that could make the result wrong. */
export async function play(from: Recipe | RecipeFile, load: Load, now = new Date()): Promise<RunResult> {
  const recipe = from as Recipe;
  if (recipe?.version !== 1 || !Array.isArray(recipe.parts) || recipe.parts.length === 0) throw new RecipeError("this is not a recipe that this version of Verge can read");
  const warnings: Change[] = [], notices: Notice[] = [], parts: PartResult[] = [];
  for (const part of recipe.parts) {
    const where = part.where && expand(part.where, now, recipe.zone);
    const address = resolvePath({ base: part.base } as Api, expand(part.path, now, recipe.zone));
    const data = await load(address, part);
    const changes = compare(part.seen, remember(data)).filter((c) => part.fields.some((f) => isAt(c.path, f)));
    const inWhere = (c: Change) => !!part.where && part.fields.some((f) => isAt(c.path, f) && mentions(part.where!, f));
    // A number that is added up may also come as text, if every text is a number. In a condition nothing may change: "unpaid" is never equal to 0.
    const harmless = (c: Change) => c.kind === "type" && !inWhere(c) && c.before === "number" && c.now === "text" && part.op !== "value" && readsAsNumbers(data, part, c);
    const bad = changes.filter((c) => c.kind === "gone" || (c.kind === "type" && !harmless(c)) || (c.kind === "form" && inWhere(c)));
    if (bad.length > 0) throw new RecipeError("the API has changed", bad.map(({ maybe: _, ...c }) => c));
    warnings.push(...changes.filter((c) => c.kind === "type" || c.kind === "empty" || (c.kind === "value" && inWhere(c))));
    const known = part.fields.filter((f) => Object.entries(part.seen.parts).some(([p, x]) => isAt(p, f) && x.present < x.of));
    let done: Worked;
    try { done = work({ ...part, where }, data, { table: part.table, known }, address); }
    catch (e) { throw new RecipeError((e as Error).message); }
    const label = recipe.parts.length > 1 ? { part: part.label } : {}, { result, fitting, records } = done, all = result.completeness;
    if (part.op === "value" && fitting > 1) throw none({ code: "VERGE-SEVERAL-FIT", level: "error", ...label, fitted: fitting });
    if (fitting === 0 && all?.status === "partial") throw none({ code: "VERGE-NONE-IN-PART", level: "error", ...label, records, ...(all.total ? { total: all.total } : {}) });
    if (records === 0 && (part.had?.records ?? 0) > 0) notices.push({ code: "VERGE-DATA-EMPTY", level: "warning", ...label });
    else if (fitting === 0) {
      const gone = where ? goneValue(done, where, part) : undefined;
      if (gone) notices.push({ code: "VERGE-VALUE-GONE", level: "warning", ...label, ...gone });
      else if (all?.status === "unknown") notices.push({ code: "VERGE-NONE-UNCONFIRMED", level: "note", ...label, records });
    }
    parts.push(result);
    notices.push(...noticesOf(done, part.field).map((n) => ({ ...n, ...label })));
  }
  // What was said with more detail above is not said again.
  const said = (c: Change) => (c.kind === "empty" && c.now === "list") || (c.kind === "value" && notices.some((n) => n.code === "VERGE-VALUE-GONE" && isAt(c.path, n.field!)));
  notices.push(...warnings.filter((change) => !said(change)).map((change): Notice => ({ code: "VERGE-API-CHANGED", level: "warning", change })));
  return { question: recipe.question, value: parts[0].value, parts, warnings, notices };
}

/** What a result says about itself, without looking at an earlier time. */
export function noticesOf({ result, fitting, converted }: Worked, field?: string): Notice[] {
  const all = result.completeness, notices: Notice[] = [];
  if (all?.status === "partial") notices.push({ code: "VERGE-DATA-PARTIAL", level: "warning", records: all.records, ...(all.total ? { total: all.total } : {}) });
  else if (all?.suspected) notices.push({ code: "VERGE-DATA-SUSPECTED-PAGE", level: "warning", records: all.records });
  if (result.op === "value" && fitting === 1 && result.value === null) notices.push({ code: "VERGE-FIELD-EMPTY", level: "warning", field });
  if (converted) notices.push({ code: "VERGE-TYPE-CONVERTED", level: "info", converted });
  return notices;
}

/** Something was always there that fitted "status = unpaid", and now no record at all has that value. Everything may be paid, or it is called "open" now. */
function goneValue({ all, read }: Worked, where: string, part: Part): Pick<Notice, "field" | "value" | "values"> | undefined {
  if (part.had?.fitted === 0) return undefined;
  for (const { field, op, text, n } of testsIn(where)) {
    if (!/^==?$/.test(op) || n !== undefined || text === "null" || /^\d{4}-\d\d/.test(text)) continue;
    const now = new Set(all.map((r) => read(r, field)).filter((v): v is string => typeof v === "string"));
    if ([...now].some((v) => v.toLowerCase() === text.toLowerCase())) continue;
    const before = Object.entries(part.seen.parts).find(([p]) => isAt(p, field) || isAt(p, part.fields.find((f) => f.toLowerCase().endsWith(field.toLowerCase())) ?? field))?.[1].choices;
    // All the values that are left were known before, so nothing was renamed: there is simply none.
    if (before && [...now].every((v) => before.includes(v))) continue;
    return { field, value: text, values: now.size <= 8 ? [...now].filter((v) => v.length <= 40).sort() : undefined };
  }
  return undefined;
}

function readsAsNumbers(data: unknown, part: Part, change: Change): boolean {
  if (!part.field || !isAt(change.path, part.field)) return true;
  try { const w = find(data, [part.field], null, { table: part.table }); return w.matching.every((r) => { const v = w.read(r, part.field!); return isMissing(v) || typeof v === "number" || (typeof v === "string" && readNumber(v, ".") !== undefined); }); } catch { return false; }
}

export const isAt = (path: string, field: string): boolean => path.replace(/\[\]$/, "").endsWith(`.${field}`);
const mentions = (where: string, field: string): boolean => where.toLowerCase().includes(field.split(".").at(-1)!.toLowerCase());

export interface Worked { result: PartResult; table: string; fields: string[]; records: number; fitting: number; converted: number; /** All records of the list. */ all: Rec[]; read(r: Rec, field: string): unknown }
export function work({ label, op, field, where, show = [] }: Pick<Part, "label" | "op" | "field" | "where" | "show">, data: unknown, again: { table?: string; known?: string[] } = {}, address?: string): Worked {
  const used = [...(field && op !== "count" && op !== "list" ? [field] : []), ...show];
  const w = find(data, used, where, again);
  const state = completeness(data, w.table, w.records, address), sent = state ? { completeness: state } : {};
  const about = { table: w.table, fields: w.fields, records: w.records, fitting: w.matching.length, converted: 0, all: w.all, read: w.read };
  if (op === "value") {
    if (!field) throw new Error("value needs a field");
    const values = w.matching.map((r) => w.read(r, field)).filter((v) => !isMissing(v));
    if (values.some((v) => typeof v === "object")) throw new Error(`${field} is not a single value`);
    return { result: { label, op, value: values[0] ?? null, ...sent }, ...about };
  }
  // The same place for all of it, or the largest price could come from one list and its name from another.
  const c = compute(data, { op, field: op === "list" ? show.join(",") : op === "count" ? null : field, where }, { ...again, table: w.table });
  const found = op === "max" || op === "min" ? (c.found as Rec[]).map((r) => only(w, r, show)) : (c.found as Rec[] | undefined);
  return { result: { label, op, value: c.result, ...(found && (op === "list" || show.length > 0) ? { records: found } : {}), ...sent }, ...about, converted: c.converted ?? 0 };
}

// --- Showing ----------------------------------------------------------------

const cell = (v: unknown): string => (v === null || v === undefined ? "-" : typeof v === "object" ? JSON.stringify(v) : String(v)).replace(new RegExp(CONTROL, "g"), " ");
/** "place" for "properties.place", unless two of them end the same. */
export const shortName = (name: string, all: string[]): string => { const last = (s: string) => s.split(".").at(-1)!; return all.filter((x) => last(x) === last(name)).length === 1 ? last(name) : name; };
/** For a single figure only the figure, so that other programs can read it. */
export function show(result: RunResult, lang: Lang = "en"): string {
  const none = lang === "me" ? "nema" : "none";
  const several = result.parts.length > 1;
  return result.parts.flatMap((p) => {
    const rows = (p.records ?? []).map((r) => `  ${Object.entries(r).map(([k, v]) => `${shortName(k, Object.keys(r))}: ${cell(v)}`).join(", ")}`);
    if (p.op === "list" && typeof p.value === "number" && p.value > rows.length) rows.push(`  ... ${p.value - rows.length}`);
    return [`${several ? `${p.label}: ` : ""}${p.value === null ? none : cell(p.value)}`, ...rows];
  }).join("\n");
}

/** Such characters can rewrite what a terminal has already shown. */
const CONTROL = /[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/;

// --- A recipe from somebody else ---------------------------------------------

/** Checks a recipe that came in a link. It is data from a stranger: every part must be what it should be. */
export function parseRecipe(json: string): Recipe {
  const bad = (): never => { throw new RecipeError("there is no recipe in this link that this version of Verge can read"); };
  const short = (v: unknown, most: number): v is string => typeof v === "string" && v.length <= most && !CONTROL.test(v);
  const maybe = (v: unknown, most: number) => v === undefined || short(v, most);
  let r: Recipe;
  try { r = JSON.parse(json) as Recipe; } catch { return bad(); }
  if (r?.version !== 1 || !short(r.question, 1000) || !short(r.zone, 60) || !short(r.saved, 40) || !Array.isArray(r.parts) || r.parts.length < 1 || r.parts.length > 4) bad();
  for (const p of r.parts) {
    if (!p || !short(p.label, 200) || !short(p.api, 100) || !short(p.base, 500) || !short(p.path, 3000) || !RECIPE_OPS.includes(p.op) || !maybe(p.field, 200) || !maybe(p.where, 500) || !short(p.table, 300)) bad();
    if (p.had !== undefined && !(p.had && [p.had.records, p.had.fitted].every((n) => Number.isInteger(n) && n >= 0))) bad();
    for (const list of [p.fields, p.show ?? []]) if (!Array.isArray(list) || list.length > 30 || !list.every((f) => short(f, 200))) bad();
    if (p.seen?.version !== 1 || !p.seen.parts || typeof p.seen.parts !== "object" || !Object.values(p.seen.parts).every((x) => x && typeof x === "object" && x.types && typeof x.types === "object" && (x.choices === undefined || Array.isArray(x.choices)))) bad();
    let base: URL | undefined;
    try { base = new URL(p.base); } catch { /* told below */ }
    if (!base || !/^https?:$/.test(base.protocol) || base.username || base.password) bad();
  }
  return r;
}
/** The recipe in a link, still packed. */
export const packedIn = (link: string): string | undefined => /[#&]r=([A-Za-z0-9_-]+)/.exec(link)?.[1];
/** The addresses that a recipe reads, for a person to see. */
export const hostsOf = (recipe: Recipe): string[] => [...new Set(recipe.parts.map((p) => new URL(p.base).host))];
