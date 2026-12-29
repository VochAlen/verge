/**
 * Writes proposed rules as Zod, TypeScript or JSON Schema.
 *
 * A contract describes values after tidying. These describe the data as it arrives, because
 * that is what a program using them will be given: text stays text, and names are the original ones.
 */
import { type Rule, type Shape, shapeAround } from "./rules.js";
import type { Table } from "./table.js";
import { Formats, isMissing, readBool, readNumber } from "./tidy.js";

export const TARGETS = ["zod", "ts", "json-schema"] as const;
export type Target = (typeof TARGETS)[number];

/** How the values of a column are written in the source. */
type Written =
  | { as: "native" }
  /** Text that `Number()` reads correctly, such as "12.50". */
  | { as: "plain text" }
  | { as: "yes or no"; yes: string[]; no: string[] }
  /** Something only `verge clean` reads, such as "1.250,00 €". */
  | { as: "own way"; example: string };

interface Field { name: string; rule: Rule; written: Written; note?: string;
  /** Values of the other type, which the result refuses: 3 where the rest say "3". */
  strays: unknown[];
  /** JSON that says "" where it could say null. */
  blank: boolean }

const PLAIN_NUMBER = /^-?\d+(?:\.\d+)?$/;
const PLAIN_DATE = /^\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])$/;
const PLAIN_TIME = /^\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})?$/;

/** `fits` says which rows have no problems; the others must not shape the result. */
export function writeTarget(target: Target, table: Table, rules: Rule[], fits: boolean[], formats: Formats, notes?: Map<string, string>): string {
  const fields = rules.flatMap((rule): Field[] => {
    const c = table.columns.findIndex((x) => x.field === rule.field);
    if (rule.skip || c === -1) return [];
    const values: unknown[] = [];
    table.rows.forEach((r, i) => { if (fits[i] && !isMissing(r[c])) values.push(r[c]); });
    const written = howWritten(values, rule, formats);
    return [{ name: table.columns[c].name, rule, written, strays: [...new Set(values.filter((v) => isStray(v, rule, written)))], note: notes?.get(rule.field), blank: table.kind === "json" && !rule.required && table.rows.some((r) => typeof r[c] === "string" && isMissing(r[c])) }];
  });
  const text = table.kind !== "json"; // a missing cell of a CSV file is "", not null
  const around = table.whole && shapeAround(table.whole.data, table.whole.path);
  const bare = table.bare === true;
  if (target === "json-schema") return JSON.stringify(jsonSchema(fields, text, bare, around), null, 2) + "\n";
  return target === "zod" ? zod(fields, text, bare, around) : typescript(fields, text, bare, around);
}

function howWritten(values: unknown[], rule: Rule, formats: Formats): Written {
  const texts = values.filter((v) => typeof v === "string");
  const usesText = rule.kind !== "string" && rule.kind !== "email" && rule.kind !== "nested";
  // Fewer texts than real numbers are a mistake of the source, not its way of writing.
  if (usesText && texts.length > 0 && texts.length * 2 <= values.length) return { as: "native" };
  if (texts.length === 0 || rule.kind === "string" || rule.kind === "email" || rule.kind === "nested") return { as: "native" };
  if (rule.kind === "bool") {
    const seen = [...new Set(texts)];
    return { as: "yes or no", yes: seen.filter((s) => readBool(s) === true), no: seen.filter((s) => readBool(s) === false) };
  }
  const plain = rule.kind === "Date" ? (s: string) => PLAIN_DATE.test(s) : rule.kind === "DateTime" ? (s: string) => PLAIN_TIME.test(s)
    // "1.250" may be a plain number to JavaScript and 1250 to the person who wrote it.
    : (s: string) => PLAIN_NUMBER.test(s) && Number(s) === readNumber(s, formats.decimal);
  const odd = texts.find((s) => !plain(s));
  return odd !== undefined ? { as: "own way", example: odd } : { as: "plain text" };
}

/** Whether a value has another type than the written result asks for. */
function isStray(v: unknown, rule: Rule, w: Written): boolean {
  if (rule.kind === "nested") return false;
  const text = rule.kind === "string" || rule.kind === "email" || isDate(rule) || w.as !== "native";
  return text !== (typeof v === "string");
}

/** For each row: does the written result accept the types it came with? `fits` as in `writeTarget`. */
export function acceptsAsIs(table: Table, rules: Rule[], fits: boolean[], formats: Formats): boolean[] {
  const result = [...fits];
  for (const rule of rules) {
    const c = table.columns.findIndex((x) => x.field === rule.field);
    if (rule.skip || c === -1) continue;
    const written = howWritten(table.rows.flatMap((r, i) => (fits[i] && !isMissing(r[c]) ? [r[c]] : [])), rule, formats);
    table.rows.forEach((r, i) => { if (!isMissing(r[c]) && isStray(r[c], rule, written)) result[i] = false; });
  }
  return result;
}

const str = (s: string): string => JSON.stringify(s);
const key = (s: string): string => (/^[A-Za-z_$][\w$]*$/.test(s) && s !== "__proto__" ? s : s === "__proto__" ? '["__proto__"]' : str(s));
const comment = (s: string): string => `  // ${s.replace(/\s+/g, " ")}`;
const stray = (list: unknown[]): string[] => (list.length > 0 ? [comment(`Sometimes arrives as ${typeof list[0] === "string" ? "text" : `a ${typeof list[0]}`}: ${list.slice(0, 3).map((v) => JSON.stringify(v)).join(", ")}. This refuses it.`)] : []);
const hint = (example: string): string => comment(`Written as ${str(example)}, so it stays text here. \`verge clean\` turns it into a plain value.`);

const isNumber = (r: Rule): boolean => r.kind === "int" || r.kind === "float";
const isDate = (r: Rule): boolean => r.kind === "Date" || r.kind === "DateTime";
const limit = (s: string): number | undefined => (s.trim() === "" ? undefined : readNumber(s, s.includes(",") ? "," : "."));

// --- Zod --------------------------------------------------------------------

/** Short lists stay on one line; long ones get a line for each part. */
function layout(open: string, parts: string[], close: string, indent: string, separator: string): string {
  const line = `${open} ${parts.join(`${separator} `)} ${close}`;
  if (parts.length === 0) return open + close;
  return line.length <= 90 && !line.includes("\n") ? line : `${open}\n${parts.map((p) => `${indent}  ${p}${separator}`).join("\n")}\n${indent}${close}`;
}

function zod(fields: Field[], text: boolean, bare: boolean, around?: Shape): string {
  const lines = fields.flatMap(({ name, rule, written, strays, note, blank }) => {
    let type = zodValue(rule, written);
    if (!rule.required) type = text ? (rule.kind === "string" && rule.choices.length === 0 ? "z.string()" : `z.preprocess((v) => (v === "" ? null : v), ${type}.nullish())`) : blank ? (rule.kind === "string" && rule.choices.length === 0 ? "z.string().nullish()" : `z.union([z.literal(""), ${type}]).nullish()`) : `${type}.nullish()`;
    return [...(note ? [comment(note)] : []), ...stray(strays), ...(written.as === "own way" ? [hint(written.example)] : []), `  ${key(name)}: ${type},`];
  });
  const row = bare && fields.length > 0 ? [...lines.slice(0, -1).map((l) => l.trim()), `export const Row = ${lines[lines.length - 1].trim().replace(/^value: /, "").replace(/,$/, "")};`] : ["export const Row = z.object({", ...lines, "});"];
  const body = around ? ["", "// The whole answer. One wrong row refuses all of it.", `export const Body = ${zodShape(around, "")};`, "export type Body = z.infer<typeof Body>;"] : [];
  return ["// Proposed by Verge from sample data. Review it: the sample may not show everything.", 'import * as z from "zod"; // version 4', "", ...row, "export type Row = z.infer<typeof Row>;", ...body, ""].join("\n");
}

function zodValue(r: Rule, w: Written): string {
  const error = r.message.trim() ? `{ error: ${str(r.message.trim())} }` : "";
  const also = error && `, ${error}`;
  if (r.kind === "nested") return r.shape ? zodShape(r.shape, "  ") : "z.any()";
  if (r.kind === "email") return `z.email(${error})`;
  if (r.kind === "string") return r.choices.length > 0 ? `z.enum([${r.choices.map(str).join(", ")}]${also})` : `z.string(${error}).min(1${also})`;
  if (w.as === "yes or no") return `z.enum([${[...w.yes, ...w.no].map(str).join(", ")}]${also}).transform((v) => ${w.yes.length > 0 ? w.yes.map((s) => `v === ${str(s)}`).join(" || ") : "false"})`;
  if (r.kind === "bool") return `z.boolean(${error})`;
  if (w.as === "own way") return `z.string(${error}).min(1${also})`;
  if (isDate(r)) {
    const base = r.kind === "Date" ? `z.iso.date(${error})` : `z.iso.datetime({ offset: true, local: true${error && `, ${error.slice(2, -2)}`} })`;
    return base + (r.min ? `.refine((d) => d >= ${str(r.min)}${also})` : "") + (r.max ? `.refine((d) => d.slice(0, 10) <= ${str(r.max)}${also})` : "");
  }
  const [min, max] = [limit(r.min), limit(r.max)];
  const number = `z.${r.kind === "int" ? "int" : "number"}(${error})${min === undefined ? "" : `.min(${min}${also})`}${max === undefined ? "" : `.max(${max}${also})`}`;
  return w.as === "plain text" ? `z.string(${error}).regex(${PLAIN_NUMBER}${also}).transform(Number).pipe(${number})` : number;
}

function zodShape(s: Shape, indent: string): string {
  switch (s.is) {
    case "option": return `${zodShape(s.of, indent)}.nullish()`;
    case "array": return `z.array(${zodShape(s.of, indent)})`;
    case "record": return `z.record(z.string(), ${zodShape(s.of, indent)})`;
    case "rows": return "z.array(Row)";
    case "object": return layout("z.object({", s.fields.map(([n, f]) => `${key(n)}: ${zodShape(f, `${indent}  `)}`), "})", indent, ",");
    case "any": return "z.any()";
    case "bool": return "z.boolean()";
    case "float": return "z.number()";
    default: return `z.${s.is}()`;
  }
}

// --- TypeScript -------------------------------------------------------------

function typescript(fields: Field[], text: boolean, bare: boolean, around?: Shape): string {
  const lines = fields.flatMap(({ name, rule, written, strays, note, blank }) => {
    const choices = rule.kind === "string" && rule.choices.length > 0;
    const type = rule.kind === "nested" ? (rule.shape ? tsShape(rule.shape, "  ") : "unknown")
      : choices ? rule.choices.map(str).join(" | ")
      : written.as === "yes or no" ? [...written.yes, ...written.no].map(str).join(" | ")
      : written.as !== "native" || !(isNumber(rule) || rule.kind === "bool") ? "string" : rule.kind === "bool" ? "boolean" : "number";
    const empty = rule.required ? "" : text ? (type === "string" ? "" : ' | ""') : `${blank && type !== "string" ? ' | ""' : ""} | null`;
    return [...(note ? [comment(note)] : []), ...stray(strays), `  ${key(name)}${rule.required || text ? "" : "?"}: ${type}${empty};`];
  });
  const row = bare && fields.length > 0 ? [...lines.slice(0, -1).map((l) => l.trim()), `export type Row = ${lines[lines.length - 1].trim().replace(/^value\??: /, "")}`] : ["export interface Row {", ...lines, "}"];
  return ["// Proposed by Verge from sample data. Review it: the sample may not show everything.", ...row, ...(around ? ["", "/** The whole answer. */", `export type Body = ${tsShape(around, "")};`] : []), ""].join("\n");
}

export function tsShape(s: Shape, indent: string): string {
  switch (s.is) {
    case "option": return `${tsShape(s.of, indent)} | null`;
    case "array": return `Array<${tsShape(s.of, indent)}>`;
    case "record": return `Record<string, ${tsShape(s.of, indent)}>`;
    case "rows": return "Row[]";
    case "object": return s.fields.length === 0 ? "object" : layout("{", s.fields.map(([n, f]) => `${key(n)}${f.is === "option" ? "?" : ""}: ${tsShape(f, `${indent}  `)}`), "}", indent, ";");
    case "any": return "unknown";
    case "bool": return "boolean";
    case "string": return "string";
    default: return "number";
  }
}

// --- JSON Schema ------------------------------------------------------------

type Json = Record<string, unknown>;

function jsonSchema(fields: Field[], text: boolean, bare: boolean, around?: Shape): Json {
  const orNull = (s: Json, blank: boolean): Json => ({ anyOf: [s, ...(text || blank ? [{ const: "" }] : []), ...(text ? [] : [{ type: "null" }])] });
  const $schema = "https://json-schema.org/draft/2020-12/schema";
  const row: Json = {
    type: "object",
    properties: Object.fromEntries(fields.map(({ name, rule, written, note, blank }) => {
      const value = jsonValue(rule, written);
      return [name, { ...(note ? { description: note } : {}), ...(rule.required ? value : orNull(value, blank)) }];
    })),
    required: fields.filter((f) => f.rule.required).map((f) => f.name),
  };
  const one = bare && fields.length > 0 ? (row.properties as Record<string, Json>)[fields[0].name] : row;
  return around ? { $schema, ...jsonShape(around), $defs: { Row: one } } : { $schema, ...one };
}

function jsonValue(r: Rule, w: Written): Json {
  if (r.kind === "nested") return r.shape ? jsonShape(r.shape) : {};
  if (r.kind === "string" && r.choices.length > 0) return { enum: r.choices };
  if (w.as === "yes or no") return { enum: [...w.yes, ...w.no] };
  if (r.kind === "bool") return { type: "boolean" };
  if (r.kind === "email") return { type: "string", format: "email" };
  if (r.kind === "string" || w.as === "own way") return { type: "string", minLength: 1 };
  if (isDate(r)) return { type: "string", format: r.kind === "Date" ? "date" : "date-time" };
  if (w.as === "plain text") return { type: "string", pattern: PLAIN_NUMBER.source };
  const [minimum, maximum] = [limit(r.min), limit(r.max)];
  return { type: r.kind === "int" ? "integer" : "number", ...(minimum === undefined ? {} : { minimum }), ...(maximum === undefined ? {} : { maximum }) };
}

function jsonShape(s: Shape): Json {
  switch (s.is) {
    case "option": return { anyOf: [jsonShape(s.of), { type: "null" }] };
    case "array": return { type: "array", items: jsonShape(s.of) };
    case "object": return { type: "object", properties: Object.fromEntries(s.fields.map(([n, f]) => [n, jsonShape(f)])), required: s.fields.filter(([, f]) => f.is !== "option" && f.is !== "any").map(([n]) => n) };
    case "record": return { type: "object", additionalProperties: jsonShape(s.of) };
    case "rows": return { type: "array", items: { $ref: "#/$defs/Row" } };
    case "any": return {};
    case "string": return { type: "string" };
    case "bool": return { type: "boolean" };
    case "int": return { type: "integer" };
    case "float": return { type: "number" };
  }
}
