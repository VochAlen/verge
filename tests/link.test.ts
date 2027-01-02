import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { execFile, execFileSync } from "node:child_process";
import { type Server, createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { deflateRawSync } from "node:zlib";
import { fromLink, notForOthers, opensInBrowser, toLink } from "../bridge/link.js";
import { type Recipe, build, run, show } from "../bridge/recipe.js";
import { OwnNetwork } from "../bridge/address.js";

let server: Server, base = "", asked: { url: string; key?: string }[] = [], open = true;
before(async () => { server = createServer((q, r) => { asked.push({ url: q.url!, key: q.headers.authorization }); if (open) r.setHeader("access-control-allow-origin", "*"); r.end(JSON.stringify({ orders: Array.from({ length: 40 }, (_, i) => ({ id: i, status: i < 13 ? "unpaid" : "paid", city: i % 2 ? "Bar" : "Tivat" })) })); }); server.listen(0, "127.0.0.1"); await new Promise((r) => server.once("listening", r)); base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`; });
after(() => server.close());
const make = async (): Promise<Recipe> => (await build([{ label: "neplaćene", api: "orders", path: "/orders", op: "list", where: "status = unpaid", show: ["id", "city"] }], [{ name: "orders", url: `${base}/orders`, base, offers: [], key: { value: "s3cret", as: "bearer" } }], "Koliko nije plaćeno?\n“č š ž”")).recipe;
const pack = (x: unknown) => `https://x/#r=${deflateRawSync(typeof x === "string" ? x : JSON.stringify(x)).toString("base64url")}`;

test("a recipe goes into a link and comes out working", async () => {
  const recipe = await make(), link = toLink(recipe);
  assert.match(link, /^https:\/\/vochalen\.github\.io\/verge\/#r=[\w-]+$/);
  assert.ok(link.length < 900, String(link.length));
  const back = fromLink(link);
  assert.equal(back.question, "Koliko nije plaćeno? “č š ž”");
  // The test server lies in the own network, so a link may only read it when that address and port are trusted.
  await assert.rejects(run(back), OwnNetwork);
  await assert.rejects(run(back, { trust: ["http://127.0.0.1:1"] }), OwnNetwork);
  assert.equal((await run(back, { trust: [base] })).value, 13);
  const text = JSON.stringify(back);
  assert.doesNotMatch(text, /s3cret|Tivat/); // the values of a field that is only shown stay at home
  assert.match(text, /"choices":\["paid","unpaid"\]/);
  assert.equal(toLink(recipe, "https://firma.me/v/#old").startsWith("https://firma.me/v/#r="), true);
});
test("damaged and hostile links are refused", async () => {
  const good = { ...(await make()), question: "?" };
  const p = good.parts[0];
  assert.equal((await run(fromLink(pack(good)), { trust: [base] })).value, 13); // so that each case below is refused for its own reason
  for (const bad of ["https://x/", "https://x/#r=", `${toLink(good).slice(0, -40)}`, pack("nope"), pack("a".repeat(5_000_000)), pack({ ...good, version: 2 }), pack({ ...good, parts: [] }), pack({ ...good, parts: Array(5).fill(p) }), pack({ ...good, question: "a\u001b[2Jb" }),
    ...[{ op: "delete" }, { base: "file:///etc/passwd" }, { base: "https://a:b@x.com" }, { base: "javascript:alert(1)" }, { where: "a".repeat(501) }, { seen: null }, { seen: { version: 1, parts: { a: null } } }, { fields: "x" }, { label: 5 }].map((x) => pack({ ...good, parts: [{ ...p, ...x }] }))])
    assert.throws(() => fromLink(bad), /link/, bad.slice(0, 80));
  await assert.rejects(run(fromLink(pack({ ...good, parts: [{ ...p, path: "https://evil.com/x" }] }))), /must be below/);
  assert.equal(show({ question: "", value: "a\u001b[31mb", warnings: [], notices: [], parts: [{ label: "", op: "value", value: "a\u001b[31mb" }] }), "a [31mb");
});
test("keys and addresses of a private network are not shared", async () => {
  const good = await make(), at = (b: string, path = "/orders") => notForOthers({ ...good, parts: [{ ...good.parts[0], base: b, path }] });
  for (const b of ["http://localhost:3000", "http://127.0.0.1", "http://192.168.1.5", "http://10.0.0.1", "http://172.20.1.1", "http://intranet", "http://api.firma.local", "http://[::1]:80", "http://[fd00::1]", "http://169.254.169.254"]) assert.match(at(b) ?? "", /own network/, b);
  for (const b of ["https://api.example.com", "https://172.50.1.1", "https://11.0.0.1"]) assert.equal(at(b), undefined, b);
  for (const q of ["apitoken=x", "sig=x", "x-api-key=x", "u=9f8a7b6c5d4e3f2a1b0c9d8e7f6a"]) assert.match(at("https://a.com", `/x?${q}`) ?? "", /looks like a key/, q);
  assert.equal(at("https://a.com", "/x?daily=temperature_2m_max&timezone=auto&date={today}"), undefined);
});
test("on the command line: share, and run what was sent", async () => {
  const home = mkdtempSync(join(tmpdir(), "verge-")), recipe = await make(), cli = resolve("dist/cli.js");
  writeFileSync(join(home, "verge.recipes.json"), JSON.stringify({ moj: recipe }));
  mkdirSync(join(home, ".verge"));
  const settings = (apis: object[]) => writeFileSync(join(home, ".verge", "settings.json"), JSON.stringify({ apis }));
  const go = (...args: string[]) => new Promise<{ code: number; out: string; err: string }>((done) => { execFile(process.execPath, [cli, ...args], { cwd: home, env: { ...process.env, HOME: home, USERPROFILE: home, VERGE_KEY: "env-key" } }, (e, out, err) => done({ code: typeof e?.code === "number" ? e.code : 0, out, err })); });
  settings([]);
  const local = await go("share", "moj"); assert.equal(local.code, 2); assert.match(local.err, /only be reached in your own network/);
  asked = [];
  const refused = await go("run", toLink(recipe), "--lang", "me");
  assert.deepEqual([refused.code, refused.out, asked.length], [2, "", 0]);
  assert.match(refused.err, /Čita 127\.0\.0\.1[\s\S]*Nije pročitano: 127\.0\.0\.1 vodi u tvoju mrežu/);
  // Another port on the same computer is another service, and stays closed.
  settings([{ name: "x", url: "http://127.0.0.1:1/", base: "http://127.0.0.1:1", offers: [] }]);
  assert.deepEqual([(await go("run", toLink(recipe))).code, asked.length], [2, 0]);
  settings([{ name: "x", url: base, base, offers: [] }]);
  const ran = await go("run", toLink(recipe), "--lang", "me");
  assert.deepEqual([ran.code, ran.out.split("\n")[0]], [0, "13"]); assert.match(ran.err, /Čita 127\.0\.0\.1/);
  assert.equal(asked[0].key, undefined); // a stranger's link never gets the key from the environment
  settings([{ name: "x", url: base, base, offers: [], key: { value: "mine", as: "bearer" } }]);
  await go("run", toLink(recipe)); assert.equal(asked.at(-1)!.key, "Bearer mine");
  assert.equal((await go("share", "nema")).code, 2);
});
test("says whether a web page may read the API", async () => {
  const recipe = await make();
  assert.equal(await opensInBrowser(recipe), false); // http
  const https = { ...recipe, parts: [{ ...recipe.parts[0], base: base.replace("http:", "https:") }] }, real = globalThis.fetch;
  globalThis.fetch = (u, o) => real(String(u).replace("https:", "http:"), o);
  try { assert.equal(await opensInBrowser(https), true); open = false; assert.equal(await opensInBrowser(https), false); } finally { globalThis.fetch = real; open = true; }
});
test("the page in docs/ is the one that the source makes", () => { execFileSync(process.execPath, ["apps/share/build.mjs", "--check"]); });
