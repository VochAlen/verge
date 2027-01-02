/** What is connected. The page writes it; the page and the MCP server read it. */
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { Api } from "./api.js";
import { CATALOG } from "./catalog.js";

export interface Ai { kind: "ollama" | "openai"; url: string; model: string; key?: string }
export interface Settings { apis: Api[]; ai?: Ai }

export const FOLDER = join(homedir(), ".verge");

export function readSettings(folder = FOLDER): Settings {
  const file = join(folder, "settings.json");
  if (!existsSync(file)) return { apis: [] };
  const settings = JSON.parse(readFileSync(file, "utf8")) as Settings;
  // A known address that was typed in by hand, or connected before there were descriptions, gets its own.
  for (const a of settings.apis) a.about ??= CATALOG.find((c) => c.url === a.url)?.about;
  return settings;
}
/** Keys are in here, so only this user may read it. */
export function writeSettings(settings: Settings, folder = FOLDER): void {
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  writeFileSync(join(folder, "settings.json"), JSON.stringify(settings, null, 2), { mode: 0o600 });
  // The mode counts only for a new file. One that was there before, perhaps copied, gets it here.
  try { chmodSync(join(folder, "settings.json"), 0o600); } catch { /* not on every system */ }
}
