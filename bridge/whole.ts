/**
 * Did the API send everything? A count over one page looks like an answer and is wrong, so this says only what the
 * answer itself shows, and says `unknown` when it shows nothing.
 */
export interface Completeness {
  status: "complete" | "partial" | "unknown";
  records: number;
  /** As the API says. */
  total?: number;
  /** `unknown`, and the number of records looks like the size of a page. */
  suspected?: true;
}

type Rec = Record<string, unknown>;
const isObject = (v: unknown): v is Rec => v !== null && typeof v === "object" && !Array.isArray(v);
const whole = (v: unknown): number | undefined => { const n = typeof v === "number" ? v : typeof v === "string" && /^\d{1,15}$/.test(v) ? Number(v) : NaN; return Number.isInteger(n) && n >= 0 ? n : undefined; };
/** has_more, hasMore and HasMore are one name. */
const same = (o: Rec): Map<string, unknown> => new Map(Object.entries(o).map(([k, v]) => [k.replace(/[_-]/g, "").toLowerCase(), v]));
const first = (m: Map<string, unknown>, names: string[]): unknown => { for (const n of names) if (m.has(n)) return m.get(n); return undefined; };

const ABOUT = /^(meta|metadata|pagination|paging|page|pageinfo|links|_links|info|responseheader|cursor|cursors)$/i;
const TOTAL = ["totalcount", "totalresults", "totalrecords", "totalitems", "totalelements", "totalhits", "nbhits", "numfound", "recordstotal"];
const MORE = ["hasmore", "hasnextpage", "hasnext", "morepages"];
const NEXT = ["next", "nextpage", "nextcursor", "nextpagetoken", "nexttoken", "nexturl", "nextlink", "@odata.nextlink"];
const PAGES = ["pages", "totalpages", "pagecount", "nbpages", "lastpage"];
const SIZE = ["perpage", "pagesize", "limit", "hitsperpage", "size", "take"];
const SKIP = ["offset", "skip", "startindex"];
/** An order also has a total, and it is money. */
const MONEY = /price|currency|amount|tax|subtotal|paid|customer|discount|^id$|_id$/i;
const ROUND = new Set([20, 25, 50, 100, 200, 250, 500, 1000, 2000, 2500, 5000, 10_000, 20_000]);

/** `path` is where the records are: "" for the answer itself, "data.items", "[1]". `$` is one record and no list. */
export function completeness(data: unknown, path: string, records: number, address?: string): Completeness | undefined {
  if (path === "$") return undefined;
  // What stands around the list, and in the places beside it that are made for this. Never what stands in the records.
  const around: { o: Rec; about: boolean }[] = [];
  let at: unknown = data, list = Array.isArray(data);
  const steps = path === "" ? [] : path.replace(/\[(\d+)\]/g, ".$1").replace(/^\./, "").split(".");
  for (let i = 0; i <= steps.length; i++) {
    if (isObject(at)) { around.push({ o: at, about: false }); for (const [k, v] of Object.entries(at)) if (ABOUT.test(k) && isObject(v)) around.push({ o: v, about: true }); }
    else if (Array.isArray(at) && i < steps.length) for (const v of at.slice(0, 3)) if (isObject(v)) around.push({ o: v, about: true });
    if (i < steps.length) at = Array.isArray(at) ? at[Number(steps[i])] : isObject(at) ? at[steps[i]] : undefined;
    else list = Array.isArray(at);
  }
  let total: number | undefined, more: boolean | undefined, earlier = false, size: number | undefined;
  for (const { o, about } of around) {
    const m = same(o);
    const paged = about || [...MORE, ...NEXT, ...PAGES, ...SIZE, ...SKIP, "page", "currentpage"].some((n) => m.has(n));
    const loose = whole(first(m, ["total", "count"]));
    const sure = whole(first(m, TOTAL)) ?? (loose !== undefined && (paged || loose === records || (loose > records && m.has("total") && !Object.keys(o).some((k) => MONEY.test(k)))) ? loose : undefined);
    // "count" may be the size of this page, so it only says something when it is more.
    if (sure !== undefined && (total === undefined || sure > total)) total = sure;
    const flag = first(m, MORE), next = first(m, NEXT), pages = whole(first(m, PAGES));
    if (typeof flag === "boolean") more = more || flag;
    if ((typeof next === "string" && next !== "") || typeof next === "number" || isObject(next)) more = true;
    else if (next === null || next === "" || next === false) more ??= false;
    if (pages !== undefined && pages > 1) more = true; else if (pages === 1) more ??= false;
    const page = whole(first(m, ["page", "currentpage"])), skip = whole(first(m, SKIP)), previous = first(m, ["previous", "prev", "previouspage", "previouscursor"]);
    if ((page ?? 0) > 1 || (skip ?? 0) > 0 || previous || first(m, ["haspreviouspage", "hasprevious"]) === true) earlier = true;
    size ??= whole(first(m, SIZE));
  }
  if (address) for (const [k, v] of new URL(address).searchParams) {
    const name = k.replace(/[_$-]/g, "").toLowerCase(), n = whole(v);
    if (n === undefined) continue;
    if ((name === "page" && n > 1) || (SKIP.includes(name) && n > (name === "startindex" ? 1 : 0))) earlier = true;
    if ([...SIZE, "top", "first", "count", "rows", "maxresults"].includes(name)) size ??= n;
  }
  const about = { records, ...(total !== undefined && total > records ? { total } : {}) };
  if (more || earlier || (total !== undefined && total > records)) return { status: "partial", ...about };
  if (total === records || more === false) return { status: "complete", records };
  // Someone who asks for the five largest gets five. From ten on, a full page is more likely.
  const suspected = list && records >= 10 && (size === records || ROUND.has(records));
  return { status: "unknown", records, ...(suspected ? { suspected } : {}) };
}
