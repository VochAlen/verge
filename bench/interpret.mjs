/**
 * Did the question lead to the right request and the right work? This looks at what was asked of Verge, not at the
 * sentence that came out in the end. It is right when what was requested gives the right answer:
 *   - for counting, averages and extremes: something that was computed is the right figure
 *   - for a single value: the address that was read holds it, in the place where the recipe of a person finds it
 *   - for a question that cannot be answered: it was recognised as one
 */
const near = (p, n) => typeof n === "number" && Math.abs(n - p.n) <= (p.near ?? 0) + 1e-9;
const hostOf = (url) => new URL(url).host;

/** `read(address)` gives the kept data. `apply(recipe, address)` runs a recipe of a person on it. */
export async function interpret(q, truth, steps, verdict, { read, apply }) {
  if (!truth) return { api: null, right: verdict === "justified", check: false };
  const wanted = [q.data].flat(), hosts = new Set(wanted.map(hostOf));
  const good = steps.filter((s) => s.ok && hosts.has(hostOf(s.address)));
  const addresses = [...new Set(good.filter((s) => !s.compute).map((s) => s.address))];
  const api = [...hosts].every((h) => addresses.some((a) => hostOf(a) === h));
  const parts = truth.filter((p) => "n" in p), computed = good.filter((s) => s.compute);
  // Two places need two requests. One of them cannot stand for both.
  if (!api || (wanted.length > 1 && addresses.length < wanted.length)) return { api, right: false, check: false };
  let check = false;
  const single = !q.recipe || q.recipe.op === "value" || q.recipe.show?.includes("value");
  const met = await Promise.all(parts.map(async (p) => {
    if (computed.some((s) => near(p, s.result))) return true;
    for (const a of addresses) {
      if (!single) { if (q.recipe.op === "count" && !q.recipe.where && totals(await read(a)).some((n) => near(p, n))) return true; continue; }
      const value = q.recipe ? await apply(q.recipe, a).catch(() => undefined) : undefined;
      if (near(p, value)) return true;
      // Asked for in another form, e.g. current= in place of daily=. The figure is there, but a person should look whether it is the one.
      const scale = q.scale ?? 1;
      if (value === undefined && numbers(await read(a)).some((n) => near(p, n * scale))) { check = true; return true; }
    }
    return false;
  }));
  return { api, right: met.length > 0 && met.every(Boolean), check };
}
function numbers(v) { return typeof v === "number" ? [v] : v && typeof v === "object" ? Object.values(v).flatMap(numbers) : []; }
/** Some APIs say on their own how many records there are. */
function totals(v) { return v && typeof v === "object" && !Array.isArray(v) ? Object.entries(v).flatMap(([k, x]) => (typeof x === "number" && /^(count|total|total_?count)$/i.test(k) ? [x] : totals(x))) : []; }
