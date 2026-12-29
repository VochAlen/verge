/** `verge infer` and `verge clean`: tables on the command line. */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { basename, resolve } from "node:path";
import { Lang, Translate } from "./messages.js";
import { formatSnippet } from "./diagnostics.js";
import { Checked, Contract, loadContract } from "./data/check.js";
import { explain } from "./data/explain.js";
import { Rule, proposeRules, writeContract } from "./data/rules.js";
import { ReadError, Table, decode, readText } from "./data/table.js";
import { Target, acceptsAsIs, writeTarget } from "./data/targets.js";
import { Detected, detectFormats } from "./data/tidy.js";
import { writeCsv, writeJson } from "./data/write.js";

export interface DataOptions { input: string; rules?: string; out?: string; problems?: string; to?: Target; lang: Lang; t: Translate }

class Stop extends Error {}

export async function runData(command: "infer" | "clean", o: DataOptions): Promise<number> {
  try { return command === "infer" ? await infer(o) : await clean(o); } catch (e) {
    if (e instanceof Stop) { console.error(e.message); return 2; }
    throw e;
  }
}

async function infer(o: DataOptions): Promise<number> {
  const { table, formats } = await read(o);
  const { rules, contract } = propose(table, formats, o);
  const checked = table.rows.map((r) => contract.check(r, table, formats));
  const notes = explain(table, rules, checked, formats, o.lang);
  const texts = new Map([...notes].map(([field, n]) => [field, n.text]));
  const fits = checked.map((c) => c.problems.length === 0);
  // A schema sees the data before any tidying, so "12" is not the number 12 to it.
  const accepted = o.to ? acceptsAsIs(table, rules, fits, formats) : fits;
  const text = o.to ? writeTarget(o.to, table, rules, fits, formats, texts) : writeContract(rules, o.lang, texts);
  if (o.out) { writeFileSync(resolve(o.out), text); console.error(o.out); } else process.stdout.write(text);
  const good = accepted.filter(Boolean).length;
  console.error(o.t("Rows that fit: {0}. Rows that do not: {1}.", good, accepted.length - good));
  return 0;
}

async function clean(o: DataOptions): Promise<number> {
  const { table, formats } = await read(o);
  let contract: Contract;
  if (o.rules) {
    if (!existsSync(o.rules)) throw new Stop(o.t("File not found: {0}", o.rules));
    const source = readFileSync(o.rules, "utf8");
    const loaded = loadContract(source, o.lang);
    if ("errors" in loaded) throw new Stop(loaded.errors.map((d) => `${o.rules}:${d.line}:${d.column} ${d.code}: ${d.message}\n${formatSnippet(source, d.line, d.column)}`).join("\n"));
    contract = loaded.contract;
  } else ({ contract } = propose(table, formats, o));

  const checked = table.rows.map((r) => contract.check(r, table, formats));
  const fields = [...contract.fields.keys()];
  const names = fields.map((f) => table.columns.find((c) => c.field === f)?.name ?? f);
  const style = { decimal: formats.decimal, delimiter: table.delimiter ?? "," };
  const out = o.out ?? `${basename(o.input === "-" ? "" : o.input.split(/[?#]/)[0]).replace(/\.[^.]*$/, "") || "data"}-clean.${table.kind === "json" ? "json" : "csv"}`;
  const records = checked.flatMap((c) => (c.value ? [c.value] : []));
  writeFileSync(resolve(out), /\.json$/i.test(out) ? writeJson(records) : writeCsv(names, records.map((r) => fields.map((f) => r[f])), style));

  const found = checked.flatMap((c, i) => c.problems.map((p) => [table.numbers[i], table.columns[p.column]?.name ?? p.field, table.rows[i][p.column], p.reason === "missing" ? o.t("Missing") : p.message]));
  if (o.problems) writeFileSync(resolve(o.problems), writeCsv([o.t("Row"), o.t("Column"), o.t("Value"), o.t("Problem")], found, style));
  else for (const [row, column, value, message] of found.slice(0, 20)) console.error(`${o.t("Row")} ${row}, ${column}: ${message}${value === undefined || value === "" || value === null ? "" : ` (${typeof value === "object" ? JSON.stringify(value) : value})`}`);
  if (!o.problems && found.length > 20) console.error(o.t("{0} more. Save them all with --problems file.csv", found.length - 20));
  console.log(out);
  console.error(o.t("Rows that fit: {0}. Rows that do not: {1}.", count(checked, true), count(checked, false)));
  return found.length > 0 ? 1 : 0;
}

const count = (checked: Checked[], fits: boolean): number => checked.filter((c) => (c.problems.length === 0) === fits).length;

function propose(table: Table, formats: Detected, o: DataOptions): { rules: Rule[]; contract: Contract } {
  const rules = proposeRules(table, formats);
  const loaded = loadContract(writeContract(rules, o.lang), o.lang);
  if ("errors" in loaded) throw new Error(`Internal error: the proposed contract is invalid: ${loaded.errors[0].message}`);
  return { rules, contract: loaded.contract };
}

async function read(o: DataOptions): Promise<{ table: Table; formats: Detected }> {
  let bytes: Uint8Array;
  if (o.input === "-") bytes = readFileSync(0);
  else if (/^https?:\/\//.test(o.input)) {
    const response = await fetch(o.input).catch((e: unknown) => { throw new Stop(o.t("Cannot read {0}: {1}", o.input, (e as Error).message)); });
    if (!response.ok) throw new Stop(o.t("Cannot read {0}: {1}", o.input, response.status));
    bytes = new Uint8Array(await response.arrayBuffer());
  } else {
    if (!existsSync(o.input)) throw new Stop(o.t("File not found: {0}", o.input));
    bytes = readFileSync(o.input);
  }
  if ((bytes[0] === 0x50 && bytes[1] === 0x4b) || (bytes[0] === 0xd0 && bytes[1] === 0xcf)) throw new Stop(o.t("Excel files are not supported here. Save the sheet as CSV, or use the web page."));
  try {
    const table = readText(decode(bytes));
    const formats = detectFormats(table);
    if (formats.unsure.decimal) console.error(o.t("Not sure whether 1.250 means 1250 or 1.25. Read with \"{0}\" as the decimal mark.", formats.decimal));
    if (formats.unsure.dates) console.error(o.t("Not sure whether 5/11 is in May or November. Read with the day first."));
    return { table, formats };
  } catch (e) {
    if (!(e instanceof ReadError)) throw e;
    throw new Stop(o.t(e.reason === "json" ? "The JSON is damaged." : "There are no rows in {0}", o.input));
  }
}
