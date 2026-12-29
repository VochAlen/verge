/** Runs a table through a contract. */
import { compileVerge } from "../driver.js";
import { IRInterpreter } from "../ir/ir-interpreter.js";
import { Lang, translator } from "../messages.js";
import type { Diagnostic } from "../diagnostics.js";
import type { Type } from "../types.js";
import type { Table } from "./table.js";
import { Formats, UNREADABLE, isMissing, tidy } from "./tidy.js";

export interface Problem {
  /** Column in the table, or -1 for a field that the table does not have. */
  column: number;
  field: string;
  /** "missing" and "type" are for the page to word; "rule" carries the text of the contract. */
  reason: "missing" | "type" | "rule";
  message: string;
  /** For "type": what the contract expects, e.g. "int". */
  expected: string;
}
export interface Checked {
  /** The clean record, or undefined if there are problems. */
  value?: Record<string, unknown>;
  problems: Problem[];
  /** How many cells were rewritten, e.g. "1.250,00 €" to 1250. */
  tidied: number;
}
export interface Contract {
  fields: Map<string, Type>;
  js: string;
  dts: string;
  jsonSchema(): unknown;
  check(row: unknown[], table: Table, formats: Formats): Checked;
}

function isDate(t: Type | undefined): boolean {
  if (t?.kind === "generic" && t.name === "Option") return isDate(t.args[0]);
  return t?.kind === "tag" && (t.name === "Date" || t.name === "DateTime");
}

interface Issue { message: string; path: (string | number)[] }

/** Runs the generated module in place. It is several times faster than the interpreter. */
export function evaluate(js: string): Record<string, any> {
  const body = js.replace(/\nexport \{ (.*) \};\s*$/, (_, names: string) =>
    `\nreturn { ${names.split(", ").map((n) => { const [own, as = own] = n.split(" as "); return `${as}: ${own}`; }).join(", ")} };`);
  return new Function(`"use strict";\n${body}`)() as Record<string, any>;
}

/**
 * `runtime` is for pages that forbid `eval`: the contract is then interpreted.
 *
 * The record is the schema named Row, or else the last schema in the file.
 */
export function loadContract(source: string, lang: Lang, runtime?: unknown): { contract: Contract } | { errors: Diagnostic[] } {
  const result = compileVerge(source, { lang, file: "contract.vg" });
  if (!result.ok) return { errors: result.diagnostics.filter((d) => d.severity === "error") };
  const schemas = result.ir!.globals.filter((g) => g.kind === "schema" && g.exported);
  const main = schemas.find((g) => g.sourceName === "Row") ?? schemas.at(-1);
  if (!main || main.type.kind !== "schema") {
    const message = lang === "me" ? "Ugovor nema nijednu šemu (schema type)" : "The contract has no schema type";
    return { errors: [{ code: "D001", severity: "error", message, file: "contract.vg", line: 1, column: 1 }] };
  }
  const t = translator(lang);
  const schema = runtime ? new IRInterpreter(result.ir!, t, runtime).get(main.sourceName) : evaluate(result.js!)[main.sourceName];
  const standard = schema["~standard"];
  const fields = main.type.fields;
  const expectedPrefix = t("expected ");

  return { contract: {
    fields, js: result.js!, dts: result.dts!,
    jsonSchema: () => standard.jsonSchema.input({ target: "draft-2020-12" }),
    check(row, table, formats) {
      const input: Record<string, unknown> = {};
      let tidied = 0;
      table.columns.forEach(({ field }, c) => {
        const type = fields.get(field);
        if (!type) return;
        const clean = tidy(row[c], type, formats);
        input[field] = clean;
        // Reading "5" as a number is not a repair, but "5,00 €" and " Ana" are.
        const plain = clean === UNREADABLE && row[c] !== false ? true : typeof clean === "object" ? clean === null || JSON.stringify(row[c]) === JSON.stringify(clean) : String(row[c]) === String(clean);
        if (!plain) tidied++;
      });
      const { value, issues } = standard.validate(input) as { value?: Record<string, unknown>; issues?: Issue[] };
      if (!issues) return { value, problems: [], tidied };
      const problems = issues.map(({ message, path }): Problem => {
        const field = String(path[0] ?? "");
        const column = table.columns.findIndex((x) => x.field === field);
        const missing = path.length <= 1 && (column === -1 || isMissing(row[column]));
        const typed = message.startsWith(expectedPrefix) ? message.slice(expectedPrefix.length) : "";
        const expected = typed && isDate(fields.get(field)) ? "date" : typed;
        const inside = path.length > 1 ? `${path.slice(1).join(".")}: ` : "";
        return { column, field, reason: missing ? "missing" : expected && !inside ? "type" : "rule", message: inside + message, expected };
      });
      return { problems, tidied };
    },
  } };
}
