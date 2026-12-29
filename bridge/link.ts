/** A recipe as a link. All of it stands in the link, so no server and no database is needed. */
import { deflateRawSync, inflateRawSync } from "node:zlib";
import { type Recipe, RecipeError, expand, packedIn, parseRecipe } from "./play.js";

export const PAGE = "https://vochalen.github.io/verge/";
const LIMIT = 200_000;

export function toLink(recipe: Recipe, page = PAGE): string {
  // Short lists of values are only needed for the fields in a condition. Everything else stays at home.
  const parts = recipe.parts.map((p) => ({ ...p, seen: { ...p.seen, parts: Object.fromEntries(Object.entries(p.seen.parts).map(([path, { choices, ...rest }]) => [path, choices && p.where?.toLowerCase().includes(path.replace(/\[\]$/, "").split(".").at(-1)!.toLowerCase()) ? { ...rest, choices } : rest])) } }));
  return `${page.replace(/#.*$/s, "")}#r=${deflateRawSync(JSON.stringify({ ...recipe, question: recipe.question.replace(/\s+/g, " ").trim(), parts }), { level: 9 }).toString("base64url")}`;
}

export function fromLink(link: string): Recipe {
  const packed = packedIn(link);
  if (!packed) throw new RecipeError("there is no recipe in this link");
  let text: string;
  try { text = inflateRawSync(Buffer.from(packed, "base64url"), { maxOutputLength: LIMIT }).toString("utf8"); } catch { throw new RecipeError("the link is damaged, perhaps it was cut off"); }
  return parseRecipe(text);
}

/** Why a recipe must not be sent to others. Empty when it can be. */
export function notForOthers(recipe: Recipe): string | undefined {
  for (const p of recipe.parts) {
    const { hostname } = new URL(p.base);
    if (isPrivate(hostname)) return `${hostname} can only be reached in your own network`;
    const query = new URLSearchParams(p.path.split("?")[1] ?? "");
    for (const [name, value] of query) {
      if (/key|token|secret|passw|pwd|^sig|signature|^auth|session|credential/i.test(name) || (/^[\w-]{24,}$/.test(value) && /\d/.test(value) && /[a-z]/i.test(value))) return `"${name}" in the address looks like a key`;
    }
  }
  return undefined;
}
function isPrivate(host: string): boolean {
  const h = host.replace(/^\[|\]$/g, "").toLowerCase();
  if (!h.includes(".") && !h.includes(":")) return true;
  if (/\.(local|internal|lan|home|corp|localhost|test|intranet)$/.test(h)) return true;
  if (h.includes(":")) return h === "::1" || /^f[cde]/.test(h) || h.startsWith("::ffff:");
  return /^(0|10|127|169\.254|192\.168|172\.(1[6-9]|2\d|3[01])|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7]))\./.test(h);
}

/** Whether pages on other sites may read the API. Without that, the link works on the command line only. */
export async function opensInBrowser(recipe: Recipe, page = PAGE): Promise<boolean> {
  const { origin } = new URL(page);
  const allowed = await Promise.all(recipe.parts.map(async (p) => {
    if (!p.base.startsWith("https:")) return false;
    const base = new URL(p.base), path = expand(p.path, new Date(), recipe.zone), root = base.pathname.replace(/\/$/, "");
    const response = await fetch(base.origin + (root && !path.startsWith(`${root}/`) ? root : "") + (path.startsWith("/") ? "" : "/") + path, { headers: { accept: "application/json", "user-agent": "verge", origin }, signal: AbortSignal.timeout(20_000) });
    await response.body?.cancel();
    return ["*", origin].includes(response.headers.get("access-control-allow-origin") ?? "");
  }));
  return allowed.every(Boolean);
}
