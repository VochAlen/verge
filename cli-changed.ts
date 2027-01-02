/** `verge changed`: has an API changed since it was last looked at? */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { type Api, get, hideKey, locate } from "./bridge/api.js";
import { FOLDER, readSettings } from "./bridge/settings.js";
import { type Change, type Seen, compare, describe, remember } from "./data/changed.js";
import type { Lang, Translate } from "./messages.js";

/** The key is not part of the name, and no address or value of a record is written. */
export const fileFor = (url: string, folder = FOLDER): string => join(folder, "seen", `${createHash("sha256").update(url).digest("hex").slice(0, 24)}.json`);

export interface Look { first: boolean; since: string; changes: Change[] }

/** Compares with what was remembered. Only the first look, or `accept`, changes what is remembered. */
export async function look(api: Pick<Api, "url" | "base" | "key">, { file = fileFor(api.url), accept = false } = {}): Promise<Look> {
  const now = remember(await get({ ...api, base: new URL(api.url).origin }, api.url));
  let before: Seen | undefined;
  if (existsSync(file)) {
    try { before = JSON.parse(readFileSync(file, "utf8")) as Seen; } catch { /* told below */ }
    if (before?.version !== 1 || !before.parts) throw new Error(`${file} was not written by verge changed`);
  }
  if (!before || accept) {
    mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
    writeFileSync(file, JSON.stringify(now, null, 1) + "\n", { mode: 0o600 });
  }
  return { first: !before, since: before?.when ?? now.when, changes: before ? compare(before, now) : [] };
}

export interface ChangedOptions { names: string[]; file?: string; accept: boolean; lang: Lang; t: Translate }

/** 0: nothing that breaks, 1: something may break, 2: an API could not be read. */
export async function runChanged(o: ChangedOptions): Promise<number> {
  const connected = readSettings().apis;
  const apis = o.names.length === 0 ? connected : o.names.map((n) => {
    if (/^https?:\/\//.test(n)) return locate(n, process.env.VERGE_KEY ? { value: process.env.VERGE_KEY, as: "bearer" } : undefined);
    return connected.find((a) => a.name.toLowerCase() === n.toLowerCase()) ?? n;
  });
  if (apis.length === 0) { console.error(o.t("No API is connected. Name an address, or connect one with verge start.")); return 2; }
  let code = 0;
  for (const api of apis) {
    if (typeof api === "string") { console.error(o.t("There is no connected API named {0}.", api)); code = 2; continue; }
    try {
      const { first, since, changes } = await look(api, { file: o.file && resolve(o.file), accept: o.accept });
      const day = since.slice(0, 10);
      console.log(`${api.name}: ${first ? o.t("remembered. Run the same command later to see what has changed.") : changes.length === 0 ? o.t("no change since {0}.", day) : o.t("changes since {0}:", day)}`);
      for (const line of describe(changes, o.lang)) console.log(`  ${line}`);
      if (o.accept && !first) console.log(o.t("Remembered as the new state."));
      else if (changes.some((c) => c.breaking)) { console.log(o.t("Lines with ! can break a program. If all is well, add --accept.")); code = Math.max(code, 1); }
    } catch (e) { console.error(`${api.name}: ${hideKey(api, (e as Error).message)}`); code = 2; }
  }
  return code;
}
