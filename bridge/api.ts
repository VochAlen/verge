/** An API as Verge knows it: where it is, what it offers, and how to call it safely. */
import { shapeOf } from "../data/rules.js";
import { later } from "../data/later.js";
import { tsShape } from "../data/targets.js";
import { OwnNetwork, isOwnHost, isPublicAddress } from "./address.js";
import type { Fetch } from "./guard.js";

export interface Api {
  name: string;
  /** What it is for, in a sentence. Without it, its first lines have to do. */
  about?: string;
  /** The address the person gave: an example request, or an OpenAPI description. */
  url: string;
  /** Requests may go below this address only. */
  base: string;
  /** What the model is told. */
  offers: string[];
  key?: { value: string; as: "bearer" | "header" | "query"; name?: string };
}
export type NewApi = Pick<Api, "name" | "url" | "key" | "about">;

const LIMIT = 5_000_000;
type Json = Record<string, any>;

/** Reads an address once and finds out what the API offers. Throws an Error with a plain reason. */
/** The description of an API sends requests, and with them the key, to a server that the person has not named. */
export class OtherServer extends Error {
  constructor(readonly server: string, from: string) { super(`The description at ${from} sends requests to another server, ${server}. They would go there, with your key if there is one. If that is right, connect with trust: "${server}"`); }
}

/** `trust` names a server that the key may go to, when the description at `url` leads there. */
export async function connect({ name, url, key: given, about, trust }: NewApi & { trust?: string }, signal?: AbortSignal): Promise<Api> {
  const address = new URL(url);
  if (!/^https?:$/.test(address.protocol)) throw new Error("not a web address");
  let key: Api["key"];
  ({ url, key } = locate(url, given));
  const api: Api = { name, ...(about ? { about } : {}), url, base: address.origin, offers: [], ...(key?.value ? { key } : {}) };
  const data = await get(api, url, signal);
  if (data && typeof data === "object" && ((data as Json).openapi || (data as Json).swagger) && (data as Json).paths) {
    const doc = data as Json;
    const server = doc.servers?.[0]?.url ?? (doc.host ? `${doc.schemes?.[0] ?? address.protocol.slice(0, -1)}://${doc.host}${doc.basePath ?? ""}` : doc.basePath ?? "/");
    const target = new URL(server, url);
    if (!/^https?:$/.test(target.protocol) || target.username || target.password) throw new Error("the server in the description is not a web address that can be used");
    // The same host over https is a step up, not another place.
    const same = target.origin === address.origin || (target.hostname === address.hostname && target.protocol === "https:" && address.protocol === "http:");
    // Without a key there is less to lose, but not nothing: a description must not open the own network of whoever reads it.
    if (!same && target.origin !== trust && (api.key || (target.hostname !== address.hostname && await leadsInside(target.hostname)))) throw new OtherServer(target.origin, address.origin);
    api.base = target.href.replace(/\/$/, "");
    api.offers = operations(doc);
    api.about ??= [doc.info?.title, doc.info?.description].filter(Boolean).join(". ").replace(/\s+/g, " ").slice(0, 200) || undefined;
    if (api.offers.length === 0) throw new Error("the description lists nothing that can be read");
  } else {
    // Without a description, one real request says a lot: its address, and the shape of what comes back.
    api.offers = [`Example that works: ${withoutKey(address, key).pathname}${withoutKey(address, key).search}`, `It returns: ${tsShape(shapeOf([data]), "").slice(0, 3000)}`];
  }
  return api;
}

async function leadsInside(host: string): Promise<boolean> {
  if (isOwnHost(host)) return true;
  // By a name that is made here, because the page for links is built from this file too, and a browser has no DNS.
  const dns = "node:dns/promises", { lookup } = await import(dns) as typeof import("node:dns/promises");
  const found = await lookup(host, { all: true }).catch(() => []);
  return found.some((a) => !isPublicAddress(a.address));
}

/** Takes a key out of an address: pasted as a part of it, it is still a key, and the model must not see it. */
export function locate(url: string, key?: Api["key"]): Pick<Api, "name" | "url" | "base" | "key"> {
  const address = new URL(url);
  const pasted = key?.value ? undefined : [...address.searchParams.keys()].sort((a, b) => Number(/id$/i.test(a)) - Number(/id$/i.test(b))).find((k) => /^(?:(?:x[-_])?api[-_]?(?:key|token)|app[-_]?(?:id|key)|(?:subscription|access|secret|auth|private)[-_]?key|key|token|(?:access|auth|id|session|bearer)[-_]?token|sk|secret|client[-_]?secret|session[-_]?id|password|passwd|pwd|signature|sig)$/i.test(k));
  if (pasted) key = { value: address.searchParams.get(pasted)!, as: "query", name: pasted };
  return { name: address.hostname, url: withoutKey(address, key).href, base: address.origin, ...(key?.value ? { key } : {}) };
}

function withoutKey(address: URL, key: Api["key"]): URL {
  const copy = new URL(address);
  if (key?.as === "query") copy.searchParams.delete(key.name || "apikey");
  return copy;
}

function operations(doc: Json): string[] {
  const at = (v: Json | undefined): Json => (typeof v?.$ref === "string" ? v.$ref.replace(/^#\//, "").split("/").reduce((d: any, k: string) => d?.[k.replace(/~1/g, "/").replace(/~0/g, "~")], doc) ?? {} : v ?? {});
  return Object.entries(doc.paths as Json).flatMap(([path, item]: [string, any]) => {
    if (!item?.get) return [];
    const params = [...(item.parameters ?? []), ...(item.get.parameters ?? [])].map(at).filter((p) => p.in === "query" || p.in === "path")
      .map((p) => { const s = at(p.schema); const values = s.enum ?? at(s.items).enum ?? p.enum; return `${p.name}${p.required ? " (required)" : ""}${values ? `: ${values.slice(0, 12).join("|")}` : p.description ? `: ${String(p.description).replace(/\s+/g, " ").slice(0, 100)}` : ""}`; });
    return [`GET ${path} - ${String(item.get.summary ?? item.get.description ?? "").replace(/\s+/g, " ").slice(0, 160)}${params.length ? ` [${params.join("; ")}]` : ""}`];
  });
}

/** A big API offers hundreds of things. The ones that share words with the question come first. */
export function offersFor(api: Api, question: string, most = 40): string[] {
  if (api.offers.length <= most) return api.offers;
  const words = question.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? [];
  const score = (s: string) => words.filter((w) => s.toLowerCase().includes(w.slice(0, 6))).length;
  return api.offers.map((o, i) => ({ o, i, n: score(o) })).sort((a, b) => b.n - a.n || a.i - b.i).slice(0, most).sort((a, b) => a.i - b.i).map((x) => x.o);
}

/** The full address for what the model asks for, or an error. It cannot leave the API it was given. */
export function resolvePath(api: Api, path: string): string {
  const base = new URL(api.base);
  const root = base.pathname.replace(/\/$/, "");
  const full = /^https?:\/\//i.test(path) ? new URL(path) : new URL(base.origin + (root && !path.startsWith(`${root}/`) ? root : "") + (path.startsWith("/") ? "" : "/") + path);
  if (full.origin !== base.origin || (root && full.pathname !== root && !full.pathname.startsWith(`${root}/`)) || full.username || full.password) throw new Error(`the address must be below ${api.base}`);
  // "..%2F" is one name here, and a way up for a server that decodes it later.
  let plain = full.pathname;
  for (let i = 0; i < 3 && /%/.test(plain); i++) { try { plain = decodeURIComponent(plain); } catch { break; } }
  if (plain.split(/[\/\\]/).some((part) => /^\.\.?(?:;.*)?$/.test(part))) throw new Error(`the address must be below ${api.base}`);
  full.hash = "";
  return full.href;
}

/** Only reads (GET), only from the API itself, and never sends its key anywhere else. */
export async function get(api: Pick<Api, "base" | "key">, address: string, signal?: AbortSignal, read: Fetch = fetch): Promise<unknown> {
  const origin = new URL(address).origin, root = new URL(api.base).pathname.replace(/\/$/, ""), below = (u: URL) => !root || u.pathname === root || u.pathname.startsWith(`${root}/`), inside = below(new URL(address));
  let url = new URL(address);
  const headers: Record<string, string> = { accept: "application/json", "user-agent": "verge" };
  const { key } = api;
  if (key?.as === "bearer") headers.authorization = `Bearer ${key.value}`;
  if (key?.as === "header") headers[key.name || "x-api-key"] = key.value;
  const time = AbortSignal.timeout(20_000);
  for (let hops = 0; ; hops++) {
    if (key?.as === "query") url.searchParams.set(key.name || "apikey", key.value);
    const response = await read(url, { headers, redirect: "manual", signal: signal ? AbortSignal.any([signal, time]) : time }).catch((e: unknown) => { if (e instanceof OwnNetwork) throw e; throw new Error(time.aborted ? "no answer within 20 seconds" : `cannot be reached (${((e as Error).cause as Error | undefined)?.message ?? (e as Error).message})`); });
    const next = response.headers.get("location");
    if (response.status >= 300 && response.status < 400 && next) {
      url = new URL(next, url);
      if (url.origin !== origin) throw new Error(`it has moved to ${url.origin}; add that address instead`);
      // The key was given for this part of the server.
      if (api.key && inside && !below(url)) throw new Error("it leads to another part of the server; add that address instead");
      if (url.username || url.password) throw new Error("it leads to an address with a password in it");
      if (hops === 3) throw new Error("it redirects in circles");
      continue;
    }
    let text = "";
    if (response.body) {
      const decoder = new TextDecoder();
      for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) { text += decoder.decode(chunk as Uint8Array, { stream: true }); if (text.length > LIMIT) throw new Error("the answer is larger than 5 MB; ask for less"); }
    }
    let data: unknown;
    try { data = JSON.parse(text); } catch { if (response.ok) throw new Error(notJson(text, response.headers.get("content-type") ?? "")); }
    if (response.status === 429) throw new Error(`too many requests for now (429)${later(response.headers.get("retry-after"))}`);
    // A GraphQL address refuses a GET, or asks for a query.
    if (!response.ok && /graphql/i.test(url.pathname)) throw new Error(`this is a GraphQL API, which Verge cannot read: it needs a question in its own language, sent with POST (${response.status})`);
    if (!response.ok) throw new Error(`${response.status === 401 || response.status === 403 ? "the key is missing or wrong" : "refused"} (${response.status}${text && !/^\s*</.test(text) ? `: ${text.replace(/\s+/g, " ").slice(0, 300)}` : ""})`);
    return data;
  }
}

/** What came instead of JSON, in words that say what to do about it. */
function notJson(text: string, type: string): string {
  if (/^\s*<(?:!doctype html|html|head|body)/i.test(text)) return "that is a web page, not an API";
  if (/^\s*<\?xml|^\s*<[\w:]+[^>]*xmlns/i.test(text) || /[/+]xml/i.test(type)) return "this API answers in XML, and Verge reads only JSON. Many APIs send JSON when asked, for example with format=json in the address";
  if (/^\s*</.test(text)) return "that is a web page, not an API";
  if (/csv/i.test(type)) return "this is a table (CSV), not JSON";
  return text.trim() === "" ? "the answer is empty" : "the answer is not JSON";
}
/** Fits data into a small model: long lists and texts are cut, and it is said where. */
export function shorten(data: unknown, room = 8000): { text: string; cut: boolean } {
  const whole = JSON.stringify(data) ?? "null";
  if (whole.length <= room) return { text: whole, cut: false };
  for (let most = 100; most >= 1; most = Math.floor(most / 2)) {
    const text = JSON.stringify(data, (_, v) => (Array.isArray(v) && v.length > most ? [...v.slice(0, most), `... ${v.length - most} more`] : typeof v === "string" && v.length > 300 ? `${v.slice(0, 300)}...` : v));
    if (text.length <= room) return { text, cut: true };
  }
  return { text: `${whole.slice(0, room)}...`, cut: true };
}

/** Some servers repeat the key in what they send. */
export const hideKey = (api: Pick<Api, "key">, text: string): string => (api.key && api.key.value.length >= 6 ? [...new Set([api.key.value, encodeURIComponent(api.key.value), JSON.stringify(api.key.value).slice(1, -1)])].reduce((t, k) => t.replaceAll(k, "***"), text) : text);
