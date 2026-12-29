/** Reads CSV, JSON and spreadsheet data into one simple shape. */

export interface Column {
  /** The name in the source. */
  name: string;
  /** The same name as a Verge field. */
  field: string;
}

export interface Table {
  columns: Column[];
  /** One cell per column. A missing cell is "" or null. */
  rows: unknown[][];
  /** The row number a person sees in a spreadsheet or text editor. */
  numbers: number[];
  kind: "csv" | "json" | "sheet";
  delimiter?: string;
  /** For JSON: the whole answer, and the names that lead to its records. */
  whole?: { data: unknown; path: string[] };
  /** The records are bare values such as `["a", "b"]`, not objects. */
  bare?: boolean;
}

/** A problem that stops the whole file from being read. */
export class ReadError extends Error {
  constructor(readonly reason: "empty" | "json" | "noRecords") { super(reason); }
}

/** UTF-8 or UTF-16, and otherwise Windows-1250, which older programs here still write. */
export function decode(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes);
  try { return new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch { return new TextDecoder("windows-1250").decode(bytes); }
}

export function readText(text: string, header = true): Table {
  text = text.replace(/^\uFEFF/, "");
  if (text.trim() === "") throw new ReadError("empty");
  return /^\s*[[{]/.test(text) ? readJson(text) : readCsv(text, header);
}

// --- CSV --------------------------------------------------------------------

export function readCsv(text: string, header = true): Table {
  const hint = /^sep=(.)\r?\n/i.exec(text); // written by Excel
  const delimiter = hint?.[1] ?? detectDelimiter(text);
  const { rows, lines } = splitCsv(hint ? text.slice(hint[0].length) : text, delimiter);
  const table = readMatrix(rows, header, lines.map((n) => n + (hint ? 1 : 0)));
  return { ...table, kind: "csv", delimiter };
}

/** The delimiter that splits the first lines into the most even, wide rows. */
function detectDelimiter(text: string): string {
  const sample = text.slice(0, 20_000);
  let best = { delimiter: ",", score: 0 };
  for (const delimiter of [";", ",", "\t", "|"]) {
    const all = splitCsv(sample, delimiter).rows;
    const widths = (sample.length < text.length ? all.slice(0, -1) : all).filter((r) => r.some((c) => c !== "")).slice(0, 50).map((r) => r.length);
    const width = widths[0] ?? 0;
    if (width < 2) continue;
    const even = widths.filter((w) => w === width).length / widths.length;
    const score = even * 100 + Math.min(width, 50);
    if (score > best.score) best = { delimiter, score };
  }
  return best.delimiter;
}

function splitCsv(text: string, delimiter: string): { rows: string[][]; lines: number[] } {
  const rows: string[][] = [];
  const lines: number[] = [];
  let row: string[] = [];
  let line = 1;
  let start = 1;
  let i = 0;
  const endRow = () => { rows.push(row); lines.push(start); row = []; start = line; };
  while (i <= text.length) {
    let cell = "";
    if (text[i] === '"') {
      i++;
      while (i < text.length) {
        const q = text.indexOf('"', i);
        const end = q === -1 ? text.length : q;
        cell += text.slice(i, end);
        i = end + 1;
        if (text[i] !== '"') break;
        cell += '"'; // "" inside quotes is one quote
        i++;
      }
      line += cell.split("\n").length - 1;
    }
    // The rest up to the delimiter: a plain cell, or stray text after the closing quote.
    const from = i;
    while (i < text.length && text[i] !== delimiter && text[i] !== "\n" && text[i] !== "\r") i++;
    row.push(cell + text.slice(from, i));
    if (i >= text.length) break;
    if (text[i] === delimiter) { i++; continue; }
    i += text[i] === "\r" && text[i + 1] === "\n" ? 2 : 1;
    line++;
    endRow();
  }
  if (row.length > 1 || row[0] !== "") endRow();
  return { rows, lines };
}

// --- Rows of cells ----------------------------------------------------------

/** Turns rows of cells, e.g. from a spreadsheet, into a table. */
export function readMatrix(matrix: unknown[][], header = true, lines = matrix.map((_, i) => i + 1)): Table {
  const filled = matrix.map((cells, i) => ({ cells, line: lines[i] })).filter((r) => r.cells.some((c) => !isBlank(c)));
  if (filled.length === 0) throw new ReadError("empty");
  let width = 0;
  for (const { cells } of filled) for (let c = cells.length; c > width; c--) if (!isBlank(cells[c - 1])) { width = c; break; }
  const first = header ? filled.shift()!.cells : [];
  const names = Array.from({ length: width }, (_, i) => (isBlank(first[i]) ? `Column ${i + 1}` : String(first[i]).trim()));
  return {
    columns: toColumns(names),
    rows: filled.map((r) => Array.from({ length: width }, (_, i) => r.cells[i] ?? "")),
    numbers: filled.map((r) => r.line),
    kind: "sheet",
  };
}

const isBlank = (v: unknown): boolean => v === null || v === undefined || (typeof v === "string" && v.trim() === "");

// --- JSON -------------------------------------------------------------------

export function readJson(text: string): Table {
  let data: unknown;
  let lines = false;
  try { data = JSON.parse(text); } catch {
    // One JSON value per line, as in logs and training data.
    try { data = text.split("\n").filter((l) => l.trim() !== "").map((l) => JSON.parse(l) as unknown); lines = true; } catch { throw new ReadError("json"); }
  }
  const { records, path } = findRecords(data);
  if (records.length === 0) throw new ReadError("noRecords");
  if (records.every(Array.isArray)) return { ...readMatrix(records as unknown[][]), kind: "json" };
  const names = new Set<string>();
  for (const r of records) for (const k of isObject(r) ? Object.keys(r) : ["value"]) names.add(k);
  const columns = toColumns([...names]);
  return {
    columns,
    rows: records.map((r) => columns.map(({ name }) => (isObject(r) ? (Object.hasOwn(r, name) ? r[name] : null) : name === "value" ? r : null))),
    numbers: records.map((_, i) => i + 1),
    kind: "json",
    ...(path && !lines ? { whole: { data, path } } : {}),
    ...(records.some(isObject) ? {} : { bare: true }),
  };
}

const isObject = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v);

/** Names under which APIs send their list, whatever the list is about. */
const LISTS = /^(data|results?|records|rows|features|items|entries|hits|docs|documents|objects|nodes|edges|list|content|value|values|elements|collection)$/i;
/** With these, even an "id" beside the list belongs to the answer and not to a thing. */
const SURE = /^(data|results?|records|rows|features)$/i;
/** What an object that is itself a thing has, and a wrapper does not. */
const THING = /^(_?id|uuid|guid|name|title|slug|email)$/i;

/**
 * APIs wrap their list in other data, up to four levels deep. But one thing with a small list
 * inside, such as an order and its lines, is a single record. Then there is no `path`.
 */
function findRecords(data: unknown): { records: unknown[]; path?: string[] } {
  if (Array.isArray(data)) return { records: data, path: [] };
  if (!isObject(data)) return { records: [] };
  let best: { records: unknown[]; path: string[]; known: boolean } | undefined;
  const visit = (v: Record<string, unknown>, path: string[]) => {
    const keys = Object.keys(v);
    for (const [k, x] of Object.entries(v)) {
      if (!SURE.test(k) && (keys.length > 10 || keys.some((n) => THING.test(n)))) continue;
      if (Array.isArray(x) && x.some(isObject)) {
        const known = LISTS.test(k);
        if (!best || (known && !best.known) || (known === best.known && x.length > best.records.length)) best = { records: x, path: [...path, k], known };
      } else if (isObject(x) && path.length < 3) visit(x, [...path, k]);
    }
  };
  visit(data, []);
  return best ? { records: best.records, path: best.path } : { records: [data] };
}

// --- Names ------------------------------------------------------------------

function toColumns(names: string[]): Column[] {
  const used = new Set<string>();
  return names.map((name) => {
    const base = toField(name);
    let field = base;
    for (let i = 2; used.has(field); i++) field = `${base}_${i}`;
    used.add(field);
    return { name, field };
  });
}

/** "Datum rođenja" -> "datum_rodjenja". A name that already is an identifier stays as it is. */
export function toField(name: string): string {
  if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) return name;
  const plain = name.replace(/đ/g, "dj").replace(/Đ/g, "Dj").replace(/ß/g, "ss").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const field = plain.replace(/[^A-Za-z0-9]+/g, "_").replace(/^_+|_+$/g, "").toLowerCase();
  return field === "" ? "column" : /^[0-9]/.test(field) ? `_${field}` : field;
}
