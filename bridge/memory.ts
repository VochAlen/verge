/**
 * "The same question is paid for once." (Alen Vočanec)
 *
 * What is remembered is what a model decided, and never a result: which place a question is about, which field is meant, and
 * which figures of a record were told. Everything else is worked out anew each time from the words of the question, and the API
 * is read anew. So a remembered way cannot bring an old figure, and when the data has other fields or other values than before,
 * the decision no longer fits its key, and the model is asked again.
 *
 * Two questions are the same when they are, word for word. They may differ only in what Verge itself reads out of the words
 * every time: numbers, days and months, and a place or a value that it has met before in exactly that form.
 */
import { basicForms, ourName } from "./names.js";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

interface Entry { value: unknown; at: string; last: string; used: number }
interface File { version: 1; ways: Record<string, Entry>; /** "Tivtu" is Tivat. Each was confirmed by a source that knows the place. */ forms: Record<string, string> }

const DAYS = 90, MOST = 1000;
const MONTHS = "januar|februar|mart|april|maj|jun|jul|avgust|septemb|oktob|novemb|decemb|january|february|march|may|june|july|august|october";

/** The question without what Verge reads anew each time. */
export function templateOf(question: string): string {
  return question.trim().replace(/\s+/g, " ").replace(/[?.!\s]+$/, "")
    .replace(/(?<!\p{L})(?:danas|sjutra|sutra|prekosjutra|juče|jučer|prekjuče|today|tomorrow|yesterday)(?!\p{L})/giu, "{day}")
    .replace(new RegExp(`(?<!\\p{L})(?:${MONTHS})\\p{L}*(?=\\s+(?:19|20)\\d\\d(?!\\d))`, "giu"), "{month}")
    .replace(/\d+(?:[.,]\d+)*/g, "#").toLowerCase();
}

export class Memory {
  private data: File = { version: 1, ways: {}, forms: {} };
  private waiting: [string, unknown][] = [];
  private newForms: [string, string][] = [];

  /** `by` is the model. What a small one decided does not bind a better one. Without a file, it lasts as long as the program. */
  constructor(private readonly file?: string, private by = "", private readonly now: () => Date = () => new Date()) {
    if (!file || !existsSync(file)) return;
    try { const d = JSON.parse(readFileSync(file, "utf8")) as File; if (d.version === 1 && d.ways && d.forms) this.data = d; } catch { /* a damaged file is begun anew: everything in it can be asked again */ }
  }
  use(model: string): this { this.by = model; return this; }
  get size(): number { return Object.keys(this.data.ways).length; }

  private key(kind: string, parts: unknown[]): string { return `${kind} ${createHash("sha256").update(JSON.stringify([this.by, ...parts])).digest("hex").slice(0, 24)}`; }

  recall<T>(kind: string, ...parts: unknown[]): T | undefined {
    const k = this.key(kind, parts), e = this.data.ways[k];
    if (!e) return undefined;
    if (this.now().getTime() - Date.parse(e.last) > DAYS * 86_400_000) { delete this.data.ways[k]; return undefined; }
    e.last = this.now().toISOString(); e.used++;
    return e.value as T;
  }
  /** Kept only when the whole question was answered. Until then it waits. */
  propose(kind: string, value: unknown, ...parts: unknown[]): void { this.waiting.push([this.key(kind, parts), value]); }
  proposeForm(form: string, place: string): void { this.newForms.push([form, place]); }
  get forms(): Record<string, string> { return this.data.forms; }

  keep(): void {
    const at = this.now().toISOString();
    for (const [k, value] of this.waiting) this.data.ways[k] = { value, at, last: at, used: 0 };
    for (const [form, place] of this.newForms) this.data.forms[form] = place;
    this.drop();
    const all = Object.entries(this.data.ways);
    // The ones that were not used for the longest time make room.
    if (all.length > MOST) for (const [k] of all.sort(([, a], [, b]) => a.last.localeCompare(b.last)).slice(0, all.length - MOST)) delete this.data.ways[k];
    this.write();
  }
  drop(): void { this.waiting = []; this.newForms = []; }
  forget(): void { this.data = { version: 1, ways: {}, forms: {} }; this.drop(); this.write(); }
  private write(): void {
    if (!this.file) return;
    // To remember is a help and not a duty: when it cannot be written, the answer is there all the same.
    try { mkdirSync(dirname(this.file), { recursive: true, mode: 0o700 }); writeFileSync(this.file, JSON.stringify(this.data), { mode: 0o600 }); } catch { /* see above */ }
  }
}

const stem = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/gi, "dj").toLowerCase();
/** The word of a question that stands for a place: "Tivtu" for Tivat. Nothing where it is not plain which one it is. */
export function formOf(question: string, place: string): string | undefined {
  const name = place.split(",")[0].trim(), n = name.split(/\s+/).length, found = new Set<string>();
  for (const m of question.matchAll(new RegExp(`(?<![\\p{L}\\d])\\p{Lu}\\p{L}*${"\\s+\\p{Lu}\\p{L}*".repeat(n - 1)}(?![\\p{L}\\d])`, "gu"))) {
    const a = stem(m[0]).split(/\s+/), b = stem(name).split(/\s+/);
    if (a.every((w, i) => w.slice(0, 3) === b[i].slice(0, 3) && Math.abs(w.length - b[i].length) <= 4)) found.add(m[0]);
  }
  // Called quite differently here: "Beograd" and Belgrade, "Beč" and Vienna.
  if (found.size === 0) for (const m of question.matchAll(/(?<![\p{L}\d])\p{Lu}\p{L}+(?![\p{L}\d])/gu)) if (ourName(basicForms(m[0])) === name) found.add(m[0]);
  return found.size === 1 ? [...found][0] : undefined;
}
/** Puts {place} where a known form stands, and says which places they were, in their order. */
export function withSlots(question: string, forms: Record<string, string>): { text: string; places: string[] } {
  const places: string[] = [], known = Object.keys(forms).sort((a, b) => b.length - a.length);
  if (known.length === 0) return { text: question, places };
  const text = question.replace(new RegExp(`(?<![\\p{L}\\d])(?:${known.map((f) => f.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})(?![\\p{L}\\d])`, "gu"), (f) => { places.push(forms[f]); return "{place}"; });
  return { text, places };
}
