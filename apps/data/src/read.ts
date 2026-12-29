import { ReadError, type Table, decode, readMatrix, readText } from "../../../data/table.js";
import type { Texts } from "./text";

/** What was opened. Kept so that the table can be read again with other settings. */
export type Source = { name: string } & ({ text: string } | { sheets: { name: string; cells: unknown[][] }[] });
export type FailReason = keyof Texts["errors"];
export class OpenError extends Error { constructor(readonly reason: FailReason) { super(reason); } }

export async function openFile(file: File): Promise<Source> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf) throw new OpenError("xls");
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) return { name: file.name, text: decode(bytes) };
  try {
    const { default: readExcel } = await import("read-excel-file/universal-single-thread");
    const sheets = (await readExcel(file)).map((s) => ({ name: s.sheet, cells: s.data as unknown[][] }));
    if (sheets.length === 0) throw new OpenError("empty");
    return { name: file.name, sheets };
  } catch (e) { throw e instanceof OpenError ? e : new OpenError("excel"); }
}

export async function openAddress(address: string): Promise<Source> {
  try {
    const response = await fetch(address);
    if (!response.ok) throw new Error(String(response.status));
    const name = decodeURIComponent(new URL(address).pathname.split("/").at(-1) || "data");
    return await openFile(new File([await response.blob()], name));
  } catch (e) { throw e instanceof OpenError ? e : new OpenError("address"); }
}

export function toTable(source: Source, header: boolean, sheet: number): Table {
  try {
    return "text" in source ? readText(source.text, header) : readMatrix(source.sheets[sheet].cells, header);
  } catch (e) { throw new OpenError(e instanceof ReadError ? e.reason : "other"); }
}
