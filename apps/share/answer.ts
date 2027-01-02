/** What the page and the embedded element share: a recipe out of a link, run in the browser. */
import { isOwnHost } from "../../bridge/address.js";
import { readable } from "../../bridge/compute.js";
import { type Load, type Recipe, RecipeError, type RunResult, packedIn, parseRecipe, play } from "../../bridge/play.js";

const LIMIT = 200_000;

export async function open(link: string): Promise<Recipe> {
  const packed = packedIn(link);
  if (!packed) throw new RecipeError("there is no recipe in this link");
  let text = "";
  try {
    const bytes = Uint8Array.from(atob(packed.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
    const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw")).pipeThrough(new TextDecoderStream()).getReader();
    for (;;) { const { done, value } = await reader.read(); if (done) break; text += value; if (text.length > LIMIT) throw new Error(); }
  } catch { throw new RecipeError("the link is damaged, perhaps it was cut off"); }
  return parseRecipe(text);
}

/** The API could not be read from a page. Most often it does not allow that, and then the command line still works. */
export class Blocked extends Error {}

/** No cookies and no address of this page are sent along. */
const load: Load = async (address) => {
  if (!address.startsWith("https:") || isOwnHost(new URL(address).hostname)) throw new Blocked();
  const response = await fetch(address, { headers: { accept: "application/json" }, credentials: "omit", referrerPolicy: "no-referrer", signal: AbortSignal.timeout(20_000) }).catch(() => { throw new Blocked(); });
  if (!response.ok) throw new Error(String(response.status));
  return readable(await response.json());
};
export const live = (recipe: Recipe): Promise<RunResult> => { const got = new Map<string, Promise<unknown>>(); return play(recipe, (address, part) => { if (!got.has(address)) got.set(address, load(address, part)); return got.get(address)!; }); };
export const plain = (v: unknown): string => (v === null || v === undefined ? "–" : typeof v === "object" ? JSON.stringify(v) : String(v)).slice(0, 2000);
