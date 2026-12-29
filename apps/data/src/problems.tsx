import { useEffect, useMemo, useState } from "react";
import type { Lang } from "../../../messages.js";
import { isMissing } from "../../../data/tidy.js";
import { type Texts, counted, fill, format, wording } from "./text";
import type { Results } from "./use-check";

const PAGE = 20;
type Edit = { row: number; column: number; value: unknown };

export const show = (v: unknown): string => (v === null || v === undefined ? "" : v instanceof Date ? v.toISOString().slice(0, 10) : typeof v === "object" ? JSON.stringify(v) : String(v));

/** Typed text goes back in the shape the cell had: nested data stays data. */
function typed(text: string, before: unknown): unknown {
  if (before !== null && typeof before === "object" && !(before instanceof Date)) { try { return JSON.parse(text); } catch { return text; } }
  return text;
}

export function Problems({ results, skip, change, undo, t, lang }: { results: Results; skip: Set<number> | null; change: (edits: Edit[]) => void; undo: (() => void) | null; t: Texts; lang: Lang }) {
  const { table, checked } = results;
  const [group, setGroup] = useState<string | null>(null);
  const [limit, setLimit] = useState(PAGE);
  const [last, setLast] = useState<{ row: number; column: number; from: string; to: string } | null>(null);
  useEffect(() => { setGroup(null); setLimit(PAGE); setLast(null); }, [table.columns]);

  const label = (field: string) => table.columns.find((c) => c.field === field)?.name ?? field;
  const { bad, groups } = useMemo(() => {
    const bad = checked.flatMap((c, i) => (c.problems.length > 0 && !skip?.has(i) ? [i] : []));
    const groups = new Map<string, { field: string; text: string; count: number }>();
    for (const i of bad) for (const p of checked[i].problems) {
      const text = wording(p, t);
      const key = `${p.field}\n${text}`;
      const g = groups.get(key) ?? { field: p.field, text, count: 0 };
      g.count++;
      groups.set(key, g);
    }
    return { bad, groups: [...groups].sort((a, b) => b[1].count - a[1].count) };
  }, [checked, skip, t]);
  const active = groups.some(([key]) => key === group) ? group : null;
  const rows = active ? bad.filter((i) => checked[i].problems.some((p) => `${p.field}\n${wording(p, t)}` === active)) : bad;
  const same = last ? bad.filter((i) => i !== last.row && show(table.rows[i][last.column]) === last.from && checked[i].problems.some((p) => p.column === last.column)) : [];

  return (
    <section className="problems">
      <div className="heading">
        <h2>{t.problems}</h2>
        {undo && <button className="link" onClick={() => { undo(); setLast(null); }}>{t.undo}</button>}
      </div>
      <p role="status" className="status">{last && fill(bad.includes(last.row) ? t.stillWrong : t.passed, table.numbers[last.row])}</p>
      {last && same.length > 0 && last.from.trim() !== "" && (
        <p className="same">{fill(t.same, counted(same.length, "row", lang), last.from)} <button onClick={() => { change(same.map((row) => ({ row, column: last.column, value: last.to }))); setLast(null); }}>{t.changeAll}</button></p>
      )}
      {bad.length === 0 ? <p>{t.noProblems}</p> : (
        <>
          <div className="chips" role="group">
            <button aria-pressed={active === null} onClick={() => setGroup(null)}>{t.all} <b>{format(bad.length, lang)}</b></button>
            {groups.slice(0, 12).map(([key, g]) => (
              <button key={key} aria-pressed={active === key} onClick={() => { setGroup(key); setLimit(PAGE); }}>{label(g.field)}: {g.text} <b>{format(g.count, lang)}</b></button>
            ))}
          </div>
          <ul>
            {rows.slice(0, limit).map((i) => {
              const problems = checked[i].problems;
              const columns = [...new Set(problems.map((p) => p.column))];
              return (
                <li key={i}>
                  <div className="who"><b>{t.row} {table.numbers[i]}</b> <span>{table.rows[i].map((v, c) => (columns.includes(c) || isMissing(v) ? null : show(v).trim())).filter(Boolean).join(", ")}</span></div>
                  <div className="fixes">
                    {columns.map((c) => {
                      const reasons = [...new Set(problems.filter((p) => p.column === c).map((p) => (c === -1 && p.field ? `${p.field}: ${t.noColumn}` : wording(p, t))))].join(" ");
                      if (c === -1) return <p key={c} className="reason">{reasons}</p>;
                      const id = `fix-${i}-${c}`;
                      const before = show(table.rows[i][c]);
                      const commit = (el: HTMLInputElement) => {
                        if (el.value === before) return;
                        change([{ row: i, column: c, value: typed(el.value, table.rows[i][c]) }]);
                        setLast({ row: i, column: c, from: before, to: el.value });
                      };
                      return (
                        <div key={`${c}-${before}`}>
                          <label htmlFor={id}>{table.columns[c].name}</label>
                          <input id={id} defaultValue={before} aria-invalid="true" aria-describedby={`${id}-why`} autoComplete="off" spellCheck={false}
                            onBlur={(e) => commit(e.currentTarget)}
                            onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); if (e.key === "Escape") { e.currentTarget.value = before; e.currentTarget.blur(); } }} />
                          <span className="reason" id={`${id}-why`}>{reasons}</span>
                        </div>
                      );
                    })}
                  </div>
                </li>
              );
            })}
          </ul>
          {rows.length > limit && <button onClick={() => setLimit(limit + 5 * PAGE)}>{t.more} ({format(rows.length - limit, lang)})</button>}
        </>
      )}
    </section>
  );
}
