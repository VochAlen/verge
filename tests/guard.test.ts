import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { gzipSync } from "node:zlib";
import { OwnNetwork, isOwnHost, isPublicAddress } from "../bridge/address.js";
import { get } from "../bridge/api.js";
import { publicFetch } from "../bridge/guard.js";

test("which addresses are public", () => {
  for (const ip of ["8.8.8.8", "1.1.1.1", "172.15.0.1", "172.32.0.1", "100.63.0.1", "100.128.0.1", "192.169.0.1", "11.0.0.1", "223.255.255.1", "2606:4700:4700::1111", "2a00:1450:4001:81b::200e", "2001:4860:4860::8888", "::ffff:8.8.8.8", "64:ff9b::808:808"]) assert.equal(isPublicAddress(ip), true, ip);
  for (const ip of ["127.0.0.1", "127.255.0.9", "0.0.0.0", "10.1.2.3", "172.16.0.1", "172.31.255.255", "192.168.1.1", "169.254.169.254", "100.64.0.1", "192.0.0.1", "198.18.0.1", "224.0.0.1", "240.0.0.1", "255.255.255.255",
    "::1", "::", "fe80::1", "fe80::1%eth0", "fc00::1", "fd12:3456::1", "ff02::1", "fec0::1", "::ffff:127.0.0.1", "::ffff:7f00:1", "0:0:0:0:0:ffff:10.0.0.1", "::127.0.0.1", "64:ff9b::7f00:1", "64:ff9b:1::1", "2002:7f00:1::", "2001::1", "2001:db8::1", "", "x", "1.2.3", "1.2.3.256", "1::2::3"]) assert.equal(isPublicAddress(ip), false, ip);
  for (const h of ["localhost", "localhost.", "api.local", "router.lan", "[::1]", "intranet", "a.internal", "10.0.0.1"]) assert.equal(isOwnHost(h), true, h);
  for (const h of ["example.com", "example.com.", "8.8.8.8"]) assert.equal(isOwnHost(h), false, h);
});

/** A server on this computer that stands for a public one (127.0.0.2), and one that stands for a service of the own network (127.0.0.1). */
async function world<T>(work: (w: { port: number; secret: string[]; open: string[]; go: (answers: string[][], path?: string, host?: string) => Promise<unknown>; lookups: string[] }) => Promise<T>): Promise<T> {
  const open: string[] = [], secret: string[] = [], lookups: string[] = [];
  const server = createServer((q, r) => {
    const inside = q.socket.localAddress?.endsWith("127.0.0.1"), port = (server.address() as AddressInfo).port;
    (inside ? secret : open).push(q.url!);
    const to = { "/to-ip": `http://127.0.0.1:${port}/x`, "/again": "/x", "/odd": `http://2130706433:${port}/x` }[q.url!];
    if (to) { r.writeHead(302, { location: to }); return r.end(); }
    if (q.url === "/gzip") { r.writeHead(200, { "content-encoding": "gzip" }); return r.end(gzipSync('{"ok":2}')); }
    if (q.url === "/bomb") { r.writeHead(200, { "content-encoding": "gzip" }); return r.end(gzipSync(Buffer.alloc(30_000_000, 32))); }
    if (q.url === "/endless") { const t = setInterval(() => r.write("x".repeat(1000)), 5); r.on("close", () => { clearInterval(t); open.push("closed"); }); return; }
    r.end('{"ok":1}');
  }).listen(0);
  await new Promise((r) => server.once("listening", r));
  const port = (server.address() as AddressInfo).port;
  try {
    return await work({ port, secret, open, lookups, go: (answers, path = "/x", host = "api.example.com") => {
      let n = 0;
      const look = publicFetch((name, _, done) => { lookups.push(name); const list = answers[Math.min(n++, answers.length - 1)]; setImmediate(() => done(null, list.map((address) => ({ address, family: address.includes(":") ? 6 : 4 })))); }, (ip) => ip === "127.0.0.2" || isPublicAddress(ip));
      const base = `http://${host}:${port}`;
      return get({ base }, `${base}${path}`, AbortSignal.timeout(3000), look);
    } });
  } finally { server.closeAllConnections(); server.close(); }
}
// macOS has no 127.0.0.2 unless somebody adds it.
const skip = process.platform === "darwin";

test("a link may read what is public, and nothing else: names, addresses, and odd spellings", { skip }, async () => {
  await world(async ({ go, secret, port }) => {
    assert.deepEqual(await go([["127.0.0.2"]]), { ok: 1 });
    assert.deepEqual(await go([["127.0.0.2"]], "/gzip"), { ok: 2 });
    for (const answers of [["127.0.0.1"], ["::1"], ["::ffff:127.0.0.1"], ["10.0.0.5"], ["169.254.169.254"], ["127.0.0.2", "127.0.0.1"], ["127.0.0.2", "fd00::1"]]) await assert.rejects(go([answers]), OwnNetwork, answers.join());
    // All of these are 127.0.0.1, or 127.0.0.1 within IPv6.
    for (const host of ["127.0.0.1", "127.1", "0x7f.0.0.1", "0177.0.0.1", "2130706433", "0x7f000001", "127.0.0.1.", "１２７.０.０.１", "[::1]", "[::ffff:127.0.0.1]", "[::ffff:7f00:1]", "[0:0:0:0:0:0:0:1]", "[64:ff9b::7f00:1]"]) await assert.rejects(go([["127.0.0.2"]], "/x", host), OwnNetwork, host);
    await assert.rejects(go([[]]), /has no address/);
    assert.deepEqual(secret, [], `nothing may have reached the service on port ${port}`);
  });
});

test("only web addresses, and no ports of other services", async () => {
  const look = publicFetch((_, __, done) => done(null, [{ address: "127.0.0.1", family: 4 }]), () => true);
  for (const port of [22, 25, 143, 6667]) await assert.rejects(look(new URL(`http://a.com:${port}/`), { headers: {} }), /is no web/, String(port));
  for (const url of ["ftp://a.com/", "file:///etc/passwd"]) await assert.rejects(look(new URL(url), { headers: {} }), /is no web address/, url);
});

test("the address at the other end of the connection is checked as well", { skip }, async () => {
  const sent: string[] = [], server = createServer((q, r) => { sent.push(q.url!); r.end("{}"); }).listen(0, "127.0.0.2");
  await new Promise((r) => server.once("listening", r));
  // Let through at the look-up, and refused once it is connected.
  let asked = 0;
  const look = publicFetch((_, __, done) => done(null, [{ address: "127.0.0.2", family: 4 }]), () => asked++ === 0);
  try { await assert.rejects(look(new URL(`http://a.com:${(server.address() as AddressInfo).port}/`), { headers: {} }), OwnNetwork); assert.deepEqual(sent, []); } finally { server.close(); }
});

test("DNS that changes between the check and the connection changes nothing", { skip }, async () => {
  await world(async ({ go, secret, open, lookups }) => {
    // Public when it is checked, this computer a moment later. There is no second look-up that could be told something else.
    assert.deepEqual(await go([["127.0.0.2"], ["127.0.0.1"]]), { ok: 1 });
    assert.deepEqual([open, secret, lookups.length], [["/x"], [], 1]);
  });
});

test("every redirect is checked anew", { skip }, async () => {
  await world(async ({ go, secret }) => {
    assert.deepEqual(await go([["127.0.0.2"]], "/again"), { ok: 1 });
    // The same name, and by the time of the second request it leads to this computer.
    await assert.rejects(go([["127.0.0.2"], ["127.0.0.1"]], "/again"), OwnNetwork);
    await assert.rejects(go([["127.0.0.2"]], "/to-ip"), /it has moved to/);
    await assert.rejects(go([["127.0.0.2"]], "/odd"), /it has moved to/);
    assert.deepEqual(secret, []);
  });
});

test("too much and too long ends here as well", { skip }, async () => {
  await world(async ({ go, open }) => {
    await assert.rejects(go([["127.0.0.2"]], "/bomb"), /larger than 5 MB/);
    await assert.rejects(go([["127.0.0.2"]], "/endless"));
    for (let i = 0; i < 50 && !open.includes("closed"); i++) await new Promise((r) => setTimeout(r, 20));
    assert.ok(open.includes("closed"), "the connection is closed as well");
  });
});

test("what an API sends instead of JSON is told in plain words", async () => {
  const say = async (status: number, body: string, headers: Record<string, string> = {}, path = "/x") => get({ base: "http://a.test" }, `http://a.test${path}`, undefined, async () => new Response(body, { status, headers })).then(() => "ok", (e: Error) => e.message);
  assert.match(await say(200, '<?xml version="1.0"?><a/>'), /answers in XML.*format=json/);
  assert.match(await say(200, "<!DOCTYPE html><html>"), /a web page, not an API/);
  assert.match(await say(200, "a;b", { "content-type": "text/csv" }), /CSV/);
  assert.match(await say(200, ""), /empty/);
  assert.match(await say(405, "{}", {}, "/graphql"), /GraphQL API, which Verge cannot read/);
  assert.match(await say(429, "{}", { "retry-after": "30" }), /too many requests for now \(429\); try again in 30 seconds/);
  assert.match(await say(429, "{}", { "retry-after": new Date(Date.now() + 600_000).toUTCString() }), /try again in (9|10) minutes/);
  assert.match(await say(429, "{}"), /try again in a few minutes/);
});
