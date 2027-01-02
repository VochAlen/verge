/**
 * Reads addresses that somebody else wrote down, and only on the public internet.
 *
 * The check is made where the connection is made: the name is looked up once, the addresses are checked, and the connection goes
 * to one of exactly those. So a name that leads somewhere else a moment later (DNS rebinding) changes nothing. Each redirect
 * is a new request, and is checked again.
 */
import { lookup as systemLookup, type LookupAddress } from "node:dns";
import { request as http } from "node:http";
import { request as https } from "node:https";
import { isIP } from "node:net";
import { Readable } from "node:stream";
import { createBrotliDecompress, createGunzip, createInflate } from "node:zlib";
import { OwnNetwork, isPublicAddress } from "./address.js";

export type Fetch = (url: URL, options: { headers: Record<string, string>; redirect?: "manual"; signal?: AbortSignal }) => Promise<Response>;
type Lookup = (host: string, options: { all: true }, done: (e: NodeJS.ErrnoException | null, found: LookupAddress[]) => void) => void;

/** Ports of mail, files, chat and other services that are no web. Browsers and `fetch` refuse the same ones: https://fetch.spec.whatwg.org/#port-blocking */
const NO_WEB = new Set([1, 7, 9, 11, 13, 15, 17, 19, 20, 21, 22, 23, 25, 37, 42, 43, 53, 69, 77, 79, 87, 95, 101, 102, 103, 104, 109, 110, 111, 113, 115, 117, 119, 123, 135, 137, 139, 143, 161, 179, 389, 427, 465, 512, 513, 514, 515, 526, 530, 531, 532, 540, 548, 554, 556, 563, 587, 601, 636, 989, 990, 993, 995, 1719, 1720, 1723, 2049, 3659, 4045, 4190, 5060, 5061, 6000, 6566, 6665, 6666, 6667, 6668, 6669, 6679, 6697, 10080]);

/** `lookup` and `allowed` are there for the tests. */
export const publicFetch = (lookup: Lookup = systemLookup, allowed: (ip: string) => boolean = isPublicAddress): Fetch => (url, { headers, signal }) => new Promise((done, fail) => {
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (!/^https?:$/.test(url.protocol)) return fail(new Error(`${url.protocol} is no web address`));
  if (url.port && NO_WEB.has(Number(url.port))) return fail(new Error(`port ${url.port} belongs to a service that is no web`));
  // An address needs no lookup, so it is checked here. Spellings such as 0x7f.1 and 2130706433 were already read by URL as 127.0.0.1.
  if (isIP(host) && !allowed(host)) return fail(new OwnNetwork(host, host));
  const request = (url.protocol === "https:" ? https : http)(url, {
    headers: { ...headers, "accept-encoding": "gzip, deflate, br" }, signal, agent: false,
    lookup: (name, options, give) => lookup(name, { all: true }, (e, found) => {
      if (e) return (give as (e: Error) => void)(e);
      // One address of the own network among others is enough to refuse: which one is taken would be chance.
      const own = found.find((a) => !allowed(a.address));
      if (own || found.length === 0) return (give as (e: Error) => void)(own ? new OwnNetwork(name, own.address) : new Error(`${name} has no address`));
      const fit = found.filter((a) => !options.family || a.family === options.family || (options.family as unknown) === `IPv${a.family}`), list = fit.length ? fit : found;
      if (options.all) (give as unknown as (e: null, list: LookupAddress[]) => void)(null, list); else give(null, list[0].address, list[0].family);
    }),
  }, (answer) => {
    const coding = answer.headers["content-encoding"]?.trim().toLowerCase();
    const plain = coding === "gzip" || coding === "x-gzip" ? answer.pipe(createGunzip()) : coding === "deflate" ? answer.pipe(createInflate()) : coding === "br" ? answer.pipe(createBrotliDecompress()) : answer;
    if (plain !== answer) answer.on("error", (e) => plain.destroy(e));
    // Whoever stops reading the unpacked text has to stop the connection as well.
    plain.on("close", () => answer.destroy());
    const status = answer.statusCode ?? 500, head = new Headers();
    for (const [k, v] of Object.entries(answer.headers)) if (v !== undefined) head.set(k, Array.isArray(v) ? v.join(", ") : v);
    if ([204, 205, 304].includes(status)) { answer.resume(); return done(new Response(null, { status, headers: head })); }
    done(new Response(Readable.toWeb(plain) as ReadableStream<Uint8Array>, { status, headers: head }));
  });
  // And once more where the connection really ended up, before anything is sent over it.
  request.on("socket", (socket) => socket.once("connect", () => { const ip = socket.remoteAddress; if (!ip || !allowed(ip)) request.destroy(new OwnNetwork(host, ip ?? "?")); }));
  request.on("error", fail);
  request.end();
});
