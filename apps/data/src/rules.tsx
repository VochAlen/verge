import { useEffect, useMemo, useState } from "react";
import { explain } from "../../../data/explain.js";
import type { Formats } from "../../../data/tidy.js";
import type { Lang } from "../../../messages.js";
import type { Diagnostic } from "../../../diagnostics.js";
import { KINDS, type Kind, type Rule, writeContract } from "../../../data/rules.js";
import type { Table } from "../../../data/table.js";
import { type Texts, fill } from "./text";
import type { Results } from "./use-check";

interface Props {
  table: Table; rules: Rule[]; setRules: (rules: Rule[]) => void;
  ownText: string | null; setOwnText: (text: string | null) => void;
  errors: Diagnostic[]; results: Results | null; formats: Formats; t: Texts; lang: Lang;
}

export function Rules({ table, rules, setRules, ownText, setOwnText, errors, results, formats, t, lang }: Props) {
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => setOpen(null), [table.columns]);
  const counts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const c of results?.checked ?? []) for (const f of new Set(c.problems.map((p) => p.field))) counts.set(f, (counts.get(f) ?? 0) + 1);
    return counts;
  }, [results]);
  const notes = useMemo(() => (results && ownText === null ? explain(results.table, rules, results.checked, formats, lang) : null), [results, formats, lang, ownText]); // eslint-disable-line react-hooks/exhaustive-deps -- results follow every change of the rules
  const set = (field: string, part: Partial<Rule>) => setRules(rules.map((r) => (r.field === field ? { ...r, ...part } : r)));

  if (ownText !== null) {
    return (
      <section className="rules">
        <div className="heading"><h2>{t.rules}</h2><button className="link" onClick={() => setOwnText(null)}>{t.asForm}</button></div>
        <p>{t.asFormNote}</p>
        <label htmlFor="contract">{t.contract}</label>
        <textarea id="contract" value={ownText} onChange={(e) => setOwnText(e.target.value)} spellCheck={false} rows={Math.min(24, ownText.split("\n").length + 1)} aria-invalid={errors.length > 0} aria-describedby="contract-errors" />
        <ul id="contract-errors" className="errors" role="status">{errors.slice(0, 5).map((e, i) => <li key={i}>{fill(t.contractError, e.line, e.message)}</li>)}</ul>
      </section>
    );
  }
  return (
    <section className="rules">
      <div className="heading"><h2>{t.rules}</h2><button className="link" onClick={() => setOwnText(writeContract(rules, lang, notes ? new Map([...notes].map(([field, n]) => [field, n.text])) : undefined))}>{t.asText}</button></div>
      <p>{t.rulesLead}</p>
      <ul>
        {rules.map((r, i) => {
          const number = r.kind === "int" || r.kind === "float";
          const date = r.kind === "Date" || r.kind === "DateTime";
          const problems = counts.get(r.field) ?? 0;
          const note = notes?.get(r.field);
          const range = note?.range;
          const limits = r.kind === "string" ? r.choices.join(", ") : [r.min && `≥ ${r.min}`, r.max && `≤ ${r.max}`].filter(Boolean).join(", ");
          return (
            <li key={r.field} className={r.skip ? "skipped" : ""}>
              <div className="rule">
                <b>{table.columns[i]?.name}{problems > 0 && !r.skip && <i title={t.problems}>{problems}</i>}</b>
                {r.skip ? <span className="limits">{t.dropped}</span> : (
                  <>
                    <select id={`kind-${r.field}`} aria-label={`${t.type}: ${table.columns[i]?.name}`} value={r.kind} disabled={r.kind === "nested"} onChange={(e) => set(r.field, { kind: e.target.value as Kind, min: "", max: "", choices: [] })}>
                      {(r.kind === "nested" ? (["nested"] as const) : KINDS).map((k) => <option key={k} value={k}>{t.kinds[k]}</option>)}
                    </select>
                    <label className="check"><input id={`required-${r.field}`} type="checkbox" checked={r.required} onChange={(e) => set(r.field, { required: e.target.checked })} /> {t.required}</label>
                    <span className="limits">{limits}</span>
                  </>
                )}
                <button className="link" aria-expanded={open === r.field} aria-label={`${t.edit}: ${table.columns[i]?.name}`} onClick={() => setOpen(open === r.field ? null : r.field)}>{open === r.field ? t.close : t.edit}</button>
              </div>
              {!r.skip && note && <p className="seen">{note.text}</p>}
              {open === r.field && (
                <div className="more">
                  <label className="check wide"><input id={`keep-${r.field}`} type="checkbox" checked={!r.skip} onChange={(e) => set(r.field, { skip: !e.target.checked })} /> {t.keep}</label>
                  {!r.skip && (number || date) && (["min", "max"] as const).map((k) => (
                    <label key={k}>{number ? (k === "min" ? t.smallest : t.largest) : k === "min" ? t.first : t.last}
                      <input id={`${k}-${r.field}`} type={date ? "date" : "text"} inputMode={number ? "decimal" : undefined} value={r[k]} onChange={(e) => set(r.field, { [k]: e.target.value })} />
                    </label>
                  ))}
                  {!r.skip && (number || date) && range && (range.min !== r.min || range.max !== r.max) && (
                    <button className="wide" onClick={() => set(r.field, range)}>{fill(t.onlyRange, range.min, range.max)}</button>
                  )}
                  {!r.skip && r.kind === "string" && <Choices id={`choices-${r.field}`} label={t.choices} value={r.choices} onChange={(choices) => set(r.field, { choices })} />}
                  {!r.skip && r.kind !== "nested" && r.kind !== "bool" && (
                    <label className="wide">{t.message}<input id={`message-${r.field}`} value={r.message} onChange={(e) => set(r.field, { message: e.target.value })} /></label>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Keeps the raw text while typing, so that a new empty line does not vanish. */
function Choices({ id, label, value, onChange }: { id: string; label: string; value: string[]; onChange: (choices: string[]) => void }) {
  const [text, setText] = useState(value.join("\n"));
  return (
    <label className="wide">{label}
      <textarea id={id} rows={4} value={text} onChange={(e) => { setText(e.target.value); onChange([...new Set(e.target.value.split("\n").map((s) => s.trim()).filter(Boolean))]); }} />
    </label>
  );
}
