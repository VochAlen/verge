/** What is connected. The page writes it; the page and the MCP server read it. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { Api } from "./api.js";

export interface Ai { kind: "ollama" | "openai"; url: string; model: string; key?: string }
export interface Settings { apis: Api[]; ai?: Ai }

export const FOLDER = join(homedir(), ".verge");

export function readSettings(folder = FOLDER): Settings {
  const file = join(folder, "settings.json");
  return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) as Settings : { apis: [] };
}
/** Keys are in here, so only this user may read it. */
export function writeSettings(settings: Settings, folder = FOLDER): void {
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  writeFileSync(join(folder, "settings.json"), JSON.stringify(settings, null, 2), { mode: 0o600 });
}
