/** `verge save` and `verge run`: ask once, then run without AI. */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { hideKey } from "./bridge/api.js";
import { modelOf } from "./bridge/model.js";
import { type Keys, type Recipe, RecipeError, run, save, show } from "./bridge/recipe.js";
import { type Settings, readSettings } from "./bridge/settings.js";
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
export function keysFor(recipe: Recipe, settings: Settings): Keys {
  return Object.fromEntries(recipe.parts.flatMap((p) => {
    const api = settings.apis.find((a) => a.key && a.base === p.base && a.name === p.api) ?? settings.apis.find((a) => a.key && a.base === p.base);
    return api ? [[p.api, api.key]] : process.env.VERGE_KEY ? [[p.api, { value: process.env.VERGE_KEY, as: "bearer" as const }]] : [];
  }));
}

export interface SaveOptions { question: string; name: string; file?: string; lang: Lang; t: Translate }
export async function runSave({ question, name, file = RECIPES, lang, t }: SaveOptions): Promise<number> {
  const settings = readSettings();
  if (settings.apis.length === 0 || !settings.ai) { console.error(t("Connect an API and an AI first, with verge start.")); return 2; }
  if (!NAME.test(name)) { console.error(t("{0} cannot be a name. Use letters, digits, - and _.", name)); return 2; }
  try {
    readRecipes(resolve(file));
    const { reply, recipe, result, problem, sure } = await save(modelOf(settings.ai), settings.apis, question, { lang });
    if (reply.text) console.log(`${t("Answer")}: ${reply.text}`);
    if (!recipe || !result) { console.error(t("There is no recipe for this: {0}", problem ?? "")); return 1; }
    console.log(`${t("Recipe")}: ${show(result, lang)}`);
    if (!sure) console.log(t("Compare the two: Verge could not tell whether they say the same."));
    writeRecipe(name, recipe, resolve(file));
    console.log(t("Saved in {0}. From now on without AI: npx verge-lang run {1}", file, name));
    return 0;
  } catch (e) { console.error(settings.apis.reduce((text, a) => hideKey(a, text), (e as Error).message)); return 2; }
}

/** 0: a result, 1: the API has changed and there is none, 2: it could not be read. */
export async function runRun({ name, file = RECIPES, lang, t }: { name?: string; file?: string; lang: Lang; t: Translate }): Promise<number> {
  try {
    const recipes = readRecipes(resolve(file));
    if (name === undefined || !Object.hasOwn(recipes, name)) {
      if (name !== undefined) console.error(t("There is no recipe named {0} in {1}.", name, file));
      const all = Object.entries(recipes);
      if (all.length === 0) console.error(t("There are no recipes yet. Make one with: npx verge-lang save \"a question\" as name"));
      else (name === undefined ? console.log : console.error)(all.map(([n, r]) => `${n}  ${r.question}`).join("\n"));
      return name === undefined && all.length > 0 ? 0 : 2;
    }
    const recipe = recipes[name];
    const keys = keysFor(recipe, readSettings());
    try {
      const result = await run(recipe, { keys });
      console.log(show(result, lang));
      if (result.warnings.length > 0) console.error(`${t("Something about the API is new, so look at the result:")}\n${describe(result.warnings, lang).join("\n")}`);
      return 0;
    } catch (e) {
      const message = recipe.parts.reduce((text, p) => (keys[p.api] ? hideKey({ key: keys[p.api] }, text) : text), (e as Error).message);
      if (!(e instanceof RecipeError)) { console.error(message); return 2; }
      console.error(`${t("No result: the API has changed, and the recipe could be wrong.")}\n${e.changes.length ? describe(e.changes, lang).join("\n") : message}`);
      console.error(t("Ask again to renew it: npx verge-lang save \"{0}\" as {1}", recipe.question, name));
      return 1;
    }
  } catch (e) { console.error((e as Error).message); return 2; }
}
