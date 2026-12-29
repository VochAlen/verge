import { useState } from "react";
import type { Lang } from "../../../messages.js";
import type { Contract } from "../../../data/check.js";
import type { Rule } from "../../../data/rules.js";
import { writeTarget } from "../../../data/targets.js";
import type { Formats } from "../../../data/tidy.js";
import { writeCsv, writeJson } from "../../../data/write.js";
import { show } from "./problems";
import { save } from "./save";
import { type Texts, fill, wording } from "./text";
import type { Results as Checked } from "./use-check";

export function Results({ results, skip, contract, written, rules, formats, name, t, lang }: { results: Checked; skip: Set<number> | null; contract: Contract; written: string; /** Null when the contract was written by hand. */ rules: Rule[] | null; formats: Formats; name: string; t: Texts; lang: Lang }) {
  const [note, setNote] = useState("");
  const { decimal } = formats;
  const { table, checked } = results;
  const fields = [...contract.fields.keys()];
  const names = fields.map((f) => table.columns.find((c) => c.field === f)?.name ?? f);
  const clean = () => checked.flatMap((c, i) => (c.value && !skip?.has(i) ? [c.value] : []));
  const first = checked.flatMap((c, i) => (c.value && !skip?.has(i) ? [{ value: c.value, number: table.numbers[i] }] : [])).slice(0, 8);
  // Excel splits a file by the semicolon where the comma is the decimal mark.
  const style = { decimal, delimiter: table.delimiter ?? (decimal === "," ? ";" : ",") };
  const base = name.replace(/\.[^.]+$/, "") || "data";

  const files: { label: string; file: string; text: () => string }[] = [
    { label: t.csv, file: `${base}-clean.csv`, text: () => writeCsv(names, clean().map((r) => fields.map((f) => r[f])), style) },
    { label: t.json, file: `${base}-clean.json`, text: () => writeJson(clean()) },
    { label: t.report, file: `${base}-problems.csv`, text: () => writeCsv([t.row, t.column, "", t.problems], checked.flatMap((c, i) => (skip?.has(i) ? [] : c.problems.map((p) =>
      [table.numbers[i], table.columns[p.column]?.name ?? p.field, p.column === -1 ? "" : show(table.rows[i][p.column]), wording(p, t)]))), style) },
    { label: t.vg, file: `${base}.vg`, text: () => written },
    { label: t.js, file: `${base}.js`, text: () => contract.js },
    ...(rules ? (["zod", "ts"] as const).map((to) => ({
      label: to === "zod" ? t.zod : t.ts, file: `${base}.${to === "zod" ? "schema" : "types"}.ts`, text: () => writeTarget(to, table, rules, checked.map((c) => c.problems.length === 0), formats),
    })) : []),
    { label: t.schema, file: `${base}.schema.json`, text: () => JSON.stringify(contract.jsonSchema(), null, 2) + "\n" },
  ];
  async function take(f: (typeof files)[number]) {
    let text: string;
    try { text = f.text(); } catch (e) { setNote((e as Error).message); return; }
    const how = await save(f.file, text);
    setNote(how === "saved" ? "" : how === "copied" ? fill(t.copied, f.label) : t.saveFailed);
  }

  return (
    <section className="results">
      <h2>{t.result}</h2>
      {first.length > 0 && (
        <>
          <p>{t.resultLead}</p>
          <div className="scroll" tabIndex={0} role="region" aria-label={t.result}>
            <table>
              <thead><tr><th scope="col">{t.row}</th>{names.map((n, i) => <th key={fields[i]} scope="col">{n}</th>)}</tr></thead>
              <tbody>{first.map((r) => <tr key={r.number}><th scope="row">{r.number}</th>{fields.map((f) => <td key={f} className={typeof r.value[f] === "number" ? "number" : ""}>{typeof r.value[f] === "boolean" ? (r.value[f] ? (lang === "me" ? "da" : "yes") : lang === "me" ? "ne" : "no") : show(r.value[f])}</td>)}</tr>)}</tbody>
            </table>
          </div>
        </>
      )}
      <h3>{t.takeAway}</h3>
      <div className="files">{files.map((f, i) => <button key={f.label} className={i === 0 ? "main" : ""} onClick={() => void take(f)}>{f.label}</button>)}</div>
      <p role="status" className="status">{note}</p>
      <p>{t.vgNote}</p>
    </section>
  );
}
