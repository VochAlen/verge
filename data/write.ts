/** Writes the results as text. */

export interface CsvOptions { delimiter?: string; decimal?: "." | "," }

/** The BOM makes Excel read letters such as č and ž correctly. */
export function writeCsv(header: string[], rows: unknown[][], { delimiter = ",", decimal = "." }: CsvOptions = {}): string {
  const cell = (v: unknown): string => {
    const s = v === null || v === undefined ? "" : typeof v === "number" ? String(v).replace(".", decimal)
      : v instanceof Map ? JSON.stringify(Object.fromEntries(v)) : v instanceof Date ? v.toISOString() : typeof v === "object" ? JSON.stringify(v) : String(v);
    return s.includes(delimiter) || /["\r\n]|^\s|\s$/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return "\uFEFF" + [header, ...rows].map((r) => r.map(cell).join(delimiter)).join("\r\n") + "\r\n";
}

export const writeJson = (records: unknown[]): string => JSON.stringify(records, (_, v: unknown) => (v instanceof Map ? Object.fromEntries(v) : v), 2) + "\n";
