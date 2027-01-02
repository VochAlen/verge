/** Each of these was a way through before 1.25.1. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { readFileSync } from "node:fs";
import { type Api, OtherServer, connect, get, hideKey, locate, resolvePath } from "../bridge/api.js";
import { createMcp } from "../bridge/mcp.js";
import { compileVerge } from "../driver.js";
import { IRInterpreter } from "../ir/ir-interpreter.js";

async function both(src: string, check: (m: any) => void) {
  const r = compileVerge(src);
  assert.ok(r.ok, JSON.stringify(r.diagnostics));
  check(await import(`data:text/javascript,${encodeURIComponent(r.js!)}`));
  const i = new IRInterpreter(r.ir!);
  check(new Proxy({}, { get: (_, k) => i.get(String(k)) }));
}
async function serve(reply: (path: string, body: string) => { status?: number; text: string; head?: Record<string, string> }) {
  const s = createServer((q, r) => { let b = ""; q.on("data", (c) => { b += c; }).on("end", () => { const a = reply(q.url!, b); r.writeHead(a.status ?? 200, a.head ?? {}).end(a.text); }); }).listen(0, "127.0.0.1");
  await new Promise((r) => s.once("listening", r));
  return { url: `http://127.0.0.1:${(s.address() as AddressInfo).port}`, close: () => { s.closeAllConnections(); s.close(); } };
}

test("a value that nobody checked does not lead to Function", async () => {
  await both('fn f(d: any) -> any { d.constructor.constructor("return 1 + 1")() } fn g(d: any) -> any { d.constructor("return 2") } fn h(d: any) -> any { d.map.constructor("return 3")() } fn p(d: any) -> any { d.toString } fn t(d: any) -> any { d.toString() } fn n(d: any) -> any { d.length } fn x(d: any) -> any { d.x }', (m) => {
    assert.throws(() => m.f({}), TypeError); assert.throws(() => m.g({}), TypeError); assert.throws(() => m.h([]), TypeError);
    assert.equal(m.p({}), undefined); assert.equal(m.p({ toString: 3 }), 3); assert.equal(m.t(5), "5"); assert.equal(m.n("abc"), 3);
    assert.throws(() => m.x(null), /Read a field of null: x/);
  });
});
test("a key stays with Verge: in refusals over MCP, in addresses, and in other spellings", async () => {
  const s = await serve(() => ({ status: 403, text: '{"error":"invalid apikey s3cret99"}' }));
  try {
    const mcp = createMcp(() => [{ name: "x", url: s.url, base: s.url, offers: [], key: { value: "s3cret99", as: "bearer" } }], "1");
    const r = JSON.stringify(await mcp({ id: 1, method: "tools/call", params: { name: "call_api", arguments: { api: "x", path: "/q" } } }));
    assert.match(r, /invalid apikey \*\*\*/); assert.ok(!r.includes("s3cret99"));
  } finally { s.close(); }
  for (const k of ["sk", "x-api-key", "client_secret", "sessionid", "subscription-key", "apikey"]) assert.ok(!locate(`http://h.test/a?${k}=s3cret99`).url.includes("s3cret99"), k);
  assert.equal(locate("http://h.test/a?app_id=me&app_key=s3cret99").key?.value, "s3cret99");
  assert.equal(hideKey({ key: { value: "a/b+c=d", as: "query" } }, "a%2Fb%2Bc%3Dd and a/b+c=d"), "*** and ***");
});
test("no way out of the part of the server that was connected", async () => {
  const api: Api = { name: "x", url: "http://h.test/v1", base: "http://h.test/v1", offers: [], key: { value: "s3cret99", as: "bearer" } };
  for (const p of ["/v1/..%2Fadmin", "/v1/%2e%2e%2fadmin", "/v1/%252e%252e%252fadmin", "/v1/x/..;/admin", "/v1/a%5c..%5cadmin", "/v1/../admin"]) assert.throws(() => resolvePath(api, p), /must be below/, p);
  for (const p of ["/v1/a%2Fb", "/v1/50%25", "/v1/a..b", "/orders?x=../y"]) assert.ok(resolvePath(api, p).startsWith("http://h.test/v1/"), p);
  const s = await serve((p) => (p === "/v1/a" ? { status: 302, text: "", head: { location: "/admin" } } : { text: "[1]" }));
  try { await assert.rejects(get({ ...api, base: `${s.url}/v1` }, `${s.url}/v1/a`), /another part of the server/); } finally { s.close(); }
});
test("a description does not open the own network, also without a key", async () => {
  const s = await serve(() => ({ text: JSON.stringify({ openapi: "3.0.0", servers: [{ url: "http://169.254.169.254/" }], paths: { "/latest": { get: { summary: "x" } } } }) }));
  try { await assert.rejects(connect({ name: "x", url: s.url }), (e) => e instanceof OtherServer && e.server === "http://169.254.169.254"); } finally { s.close(); }
});
test("the command to copy holds the recipe and nothing else of the address", () => {
  const page = readFileSync(new URL("../../apps/share/page.ts", import.meta.url), "utf8");
  assert.ok(!/= location\.href/.test(page)); assert.match(page, /#r=\$\{packedIn\(location\.hash\)\}/);
});
