/** Looks through a list from an API for records that do not fit the others. */
import { loadContract } from "../data/check.js";
import { proposeRules, writeContract } from "../data/rules.js";
import { readText } from "../data/table.js";
import { detectFormats, isMissing } from "../data/tidy.js";
import type { Lang } from "../messages.js";

const FEW = 10;

export function warnings(data: unknown, lang: Lang = "en", most = 5): string[] {
  try {
    const table = readText(JSON.stringify(data));
    // From fewer records nobody can say what is usual.
    if (!table.whole || table.bare || table.rows.length < FEW || table.rows.length > 20_000) return [];
    const formats = detectFormats(table);
    const rules = proposeRules(table, formats);
    const loaded = loadContract(writeContract(rules, lang), lang);
    if ("errors" in loaded) return [];
    const say = lang === "me" ? { row: "zapis", text: "stigao kao tekst, a ne kao broj", more: "još" } : { row: "record", text: "arrived as text, not as a number", more: "more" };
    const found: string[] = [];
    const show = (v: unknown) => JSON.stringify(v)?.slice(0, 80);
    const numeric = table.columns.map((c, i) => {
      const kind = rules.find((r) => r.field === c.field)?.kind;
      if (kind !== "int" && kind !== "float") return false;
      const cells = table.rows.map((r) => r[i]).filter((v) => !isMissing(v));
      return cells.filter((v) => typeof v === "number").length >= cells.length * 0.8;
    });
    table.rows.forEach((row, i) => {
      const { problems } = loaded.contract.check(row, table, formats);
      const odd = new Set<number>();
      for (const p of problems) {
        if (p.reason === "missing" || p.column === -1) continue;
        odd.add(p.column);
        found.push(`${say.row} ${table.numbers[i]}, ${table.columns[p.column].name}: ${show(row[p.column])}${p.message ? ` (${p.message})` : ""}`);
      }
      numeric.forEach((yes, c) => { if (yes && typeof row[c] === "string" && !isMissing(row[c]) && !odd.has(c)) found.push(`${say.row} ${table.numbers[i]}, ${table.columns[c].name}: ${show(row[c])} (${say.text})`); });
    });
    return found.length > most ? [...found.slice(0, most), `... ${found.length - most} ${say.more}`] : found;
  } catch { return []; } // A warning is a help. It must never stand in the way of the data.
}
