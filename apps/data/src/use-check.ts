import { useEffect, useState } from "react";
import type { Checked, Contract } from "../../../data/check.js";
import type { Table } from "../../../data/table.js";
import type { Formats } from "../../../data/tidy.js";

export interface Results { table: Table; checked: Checked[] }

/** Checks in slices, so that the page stays responsive with a large file. */
export function useCheck(table: Table | null, contract: Contract | null, formats: Formats): { results: Results | null; busy: boolean } {
  const [results, setResults] = useState<Results | null>(null);
  const [busy, setBusy] = useState(false);
  const { decimal, dates } = formats;
  useEffect(() => {
    if (!table || !contract) return;
    let timer: ReturnType<typeof setTimeout>;
    const checked: Checked[] = [];
    const slice = () => {
      const until = performance.now() + 30;
      while (checked.length < table.rows.length && performance.now() < until) {
        const row = table.rows[checked.length];
        // A rule written as text can throw, e.g. when it divides by zero.
        try { checked.push(contract.check(row, table, { decimal, dates })); } catch (e) {
          checked.push({ tidied: 0, problems: [{ column: -1, field: "", reason: "rule", expected: "", message: String((e as Error).message) }] });
        }
      }
      if (checked.length === table.rows.length) { setResults({ table, checked }); setBusy(false); return; }
      setBusy(true);
      timer = setTimeout(slice);
    };
    slice();
    return () => clearTimeout(timer);
  }, [table, contract, decimal, dates]);
  // Results of another file must not stand next to the name of this one.
  const current = results && table && results.table.columns === table.columns ? results : null;
  return { results: current, busy: busy || (table !== null && contract !== null && !current) };
}
