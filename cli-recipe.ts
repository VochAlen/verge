/** `verge save` and `verge run`: ask once, then run without AI. */
import { closeSync, existsSync, openSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { PAGE, fromLink, notForOthers, opensInBrowser, toLink } from "./bridge/link.js";
import { hostsOf, packedIn } from "./bridge/play.js";
import { hideKey } from "./bridge/api.js";
import { OwnNetwork } from "./bridge/address.js";
import { modelOf, secondsFor } from "./bridge/model.js";
import { type Keys, NO_API, NO_RECIPE, type Recipe, RecipeError, run, save, show } from "./bridge/recipe.js";
import { type Settings, readSettings } from "./bridge/settings.js";
import { type Notice, tell } from "./bridge/notice.js";
import { describe } from "./data/changed.js";
import type { Lang, Translate } from "./messages.js";

export const RECIPES = "verge.recipes.json";
const NAME = /^[\p{L}\d][\p{L}\d_-]{0,49}$/u;
export type Recipes = Record<string, Recipe>;

export function readRecipes(file = RECIPES): Recipes {
  if (!existsSync(file)) return {};
  let all: unknown;
  try { all = JSON.parse(readFileSync(file, "utf8")); } catch { /* told below */ }
  if (!all || typeof all !== "object" || Array.isArray(all)) throw new Error(`${file} is not a file with recipes`);
  return all as Recipes;
}
export function writeRecipe(name: string, recipe: Recipe, file = RECIPES): void {
  if (!NAME.test(name)) throw new Error(`${JSON.stringify(name)} cannot be a name. Use letters, digits, - and _`);
  writeFileSync(file, JSON.stringify({ ...readRecipes(file), [name]: recipe }, null, 1) + "\n");
}

/** A key goes only to the place that it was given for, whatever a recipe from somebody else says. */
export function keysFor(recipe: Recipe, settings: Settings, env = process.env.VERGE_KEY): Keys {
  return Object.fromEntries(recipe.parts.flatMap((p) => {
    const api = settings.apis.find((a) => a.key && a.base === p.base && a.name === p.api) ?? settings.apis.find((a) => a.key && a.base === p.base);
    return api ? [[p.api, api.key]] : env ? [[p.api, { value: env, as: "bearer" as const }]] : [];
  }));
}

function canWrite(file: string): boolean {
  const there = existsSync(file);
  try { closeSync(openSync(file, "a")); if (!there) unlinkSync(file); return true; } catch { return false; }
}

export interface SaveOptions { question: string; name: string; file?: string; lang: Lang; t: Translate }
export async function runSave({ question, name, file = RECIPES, lang, t }: SaveOptions): Promise<number> {
  const settings = readSettings();
  if (settings.apis.length === 0 || !settings.ai) { console.error(t("Connect an API and an AI first, with verge start.")); return 2; }
  if (!NAME.test(name)) { console.error(t("{0} cannot be a name. Use letters, digits, - and _.", name)); return 2; }
  try {
    readRecipes(resolve(file));
    // Better now than after the AI has worked for a minute.
    if (!canWrite(resolve(file))) { console.error(t("Verge may not write here: {0}. Go to a folder of yours first, e.g. cd %USERPROFILE% or cd ~", dirname(resolve(file)))); return 2; }
    const { reply, recipe, result, problem, sure } = await save(modelOf(settings.ai), settings.apis, question, { lang, seconds: secondsFor(settings.ai) });
    if (reply.text) console.log(`${t("Answer")}: ${reply.text}`);
    if (!recipe || !result) { console.error(t("There is no recipe for this: {0}", reply.notice ? tell(reply.notice, lang) : problem === NO_API ? t(NO_API) : problem === NO_RECIPE ? t(NO_RECIPE) : problem ?? ""));
      console.error(t("Connected: {0}. If the right one is there, ask in other words or use a stronger model.", settings.apis.map((a) => a.name).join(", ")));
      console.error(`Verge ${(JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version: string }).version}, ${settings.ai.model}`);
      return 1; }
    console.log(`${t("Recipe")}: ${show(result, lang)}`);
    remarks(result.notices, lang);
    if (!sure) console.log(t("Compare the two: Verge could not tell whether they say the same."));
    writeRecipe(name, recipe, resolve(file));
    console.log(t("Saved in {0}. From now on without AI: npx verge-lang run {1}", file, name));
    return 0;
  } catch (e) { console.error(settings.apis.reduce((text, a) => hideKey(a, text), (e as Error).message)); return 2; }
}

/** 0: a result, 1: the API has changed and there is none, 2: it could not be read. */
export async function runRun({ name, file = RECIPES, lang, t }: { name?: string; file?: string; lang: Lang; t: Translate }): Promise<number> {
  try {
    if (name !== undefined && packedIn(name)) {
      const recipe = fromLink(name);
      // The link is from somebody else: say where it goes, and give it no key that was not connected for that place.
      console.error(`${recipe.question}\n${t("Reads {0}", hostsOf(recipe).join(", "))}`);
      const settings = readSettings();
      // What the person has connected, at exactly that address and port, may be read. The rest of the own network may not.
      return await runOne(recipe, keysFor(recipe, settings, ""), lang, t, undefined, settings.apis.map((a) => a.base));
    }
    const recipes = readRecipes(resolve(file));
    if (name === undefined || !Object.hasOwn(recipes, name)) {
      if (name !== undefined) console.error(t("There is no recipe named {0} in {1}.", name, file));
      const all = Object.entries(recipes);
      if (all.length === 0) console.error(t("There are no recipes yet. Make one with: npx verge-lang save \"a question\" as name"));
      else (name === undefined ? console.log : console.error)(all.map(([n, r]) => `${n}  ${r.question}`).join("\n"));
      return name === undefined && all.length > 0 ? 0 : 2;
    }
    return await runOne(recipes[name], keysFor(recipes[name], readSettings()), lang, t, name);
  } catch (e) { console.error((e as Error).message); return 2; }
}

/** Never on stdout: there a program expects the figure and nothing else. */
const remarks = (notices: Notice[], lang: Lang): void => { for (const n of notices) if (n.level !== "info") console.error(`${n.level === "warning" ? "! " : "  "}${tell(n, lang)}`); };

async function runOne(recipe: Recipe, keys: Keys, lang: Lang, t: Translate, name?: string, trust?: string[]): Promise<number> {
  try {
    const result = await run(recipe, { keys, ...(trust ? { publicOnly: true, trust } : {}) });
    console.log(show(result, lang));
    remarks(result.notices, lang);
    return 0;
  } catch (e) {
    if (e instanceof OwnNetwork) { console.error(t("Not read: {0} leads into your own network ({1}), and this link is from somebody else. If it is an API of yours, connect it first with: npx verge-lang start", e.host, e.ip)); return 2; }
    const message = recipe.parts.reduce((text, p) => (keys[p.api] ? hideKey({ key: keys[p.api] }, text) : text), (e as Error).message);
    if (!(e instanceof RecipeError)) { console.error(message); return 2; }
    if (e.notice) { console.error(`${t("No result")}: ${tell(e.notice, lang)}`); return 1; }
    console.error(`${t("No result: the API has changed, and the recipe could be wrong.")}\n${e.changes.length ? describe(e.changes, lang).join("\n") : message}`);
    if (name) console.error(t("Ask again to renew it: npx verge-lang save \"{0}\" as {1}", recipe.question, name));
    return 1;
  }
}

/** 0: a link that opens anywhere, 1: a link with a condition, 2: no link. */
export async function runShare({ name, file = RECIPES, page = PAGE, t }: { name: string; file?: string; page?: string; t: Translate }): Promise<number> {
  try {
    const recipes = readRecipes(resolve(file));
    if (!Object.hasOwn(recipes, name)) { console.error(t("There is no recipe named {0} in {1}.", name, file)); return 2; }
    const recipe = recipes[name];
    const reason = notForOthers(recipe);
    if (reason) { console.error(t("This cannot be shared: {0}", reason)); return 2; }
    const link = toLink(recipe, page);
    console.log(link);
    console.error(t("The link holds the question, the address and the names of fields, but no key and no answer."));
    if (readSettings().apis.some((a) => a.key && recipe.parts.some((p) => p.base === a.base))) { console.error(t("This API needs a key. Others need their own, and run it with: {0}", `npx verge-lang run "<link>"`)); return 1; }
    if (!(await opensInBrowser(recipe, page).catch(() => false))) { console.error(t("This API cannot be read from a web page. The link works with: {0}", `npx verge-lang run "<link>"`)); return 1; }
    return 0;
  } catch (e) { console.error((e as Error).message); return 2; }
}
