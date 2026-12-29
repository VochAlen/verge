import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { Ajv2020 } from "ajv/dist/2020.js";
import formats from "ajv-formats";
import ts from "typescript";
import { loadContract } from "../data/check.js";
import { explain } from "../data/explain.js";
import { proposeRules, writeContract, type Rule } from "../data/rules.js";
import { readText } from "../data/table.js";
import { acceptsAsIs, writeTarget } from "../data/targets.js";
import { detectFormats } from "../data/tidy.js";

const root = resolve(fileURLToPath(import.meta.url), "../../..");

/**
 * Proposes schemas for a table and holds the original rows against them: with real Zod, with Ajv
 * and with the TypeScript compiler. Returns the row numbers that each of them refuses.
 */
async function judge(source: string, adjust = (r: Rule[]) => r) {
  const table = readText(source);
  const found = detectFormats(table);
  const rules = adjust(proposeRules(table, found));
  const loaded = loadContract(writeContract(rules, "en"), "en");
  assert.ok("contract" in loaded);
  const checked = table.rows.map((r) => loaded.contract.check(r, table, found));
  const fits = checked.map((c) => c.problems.length === 0);
  const notes = new Map([...explain(table, rules, checked, found, "en")].map(([f, n]) => [f, n.text]));
  const write = (to: "zod" | "ts" | "json-schema") => writeTarget(to, table, rules, fits, found, notes);
  // Rows as a program gets them: objects with the original names, and absent keys left out.
  const records = table.rows.map((r) => Object.fromEntries(table.columns.flatMap(({ name }, c) => (r[c] === null ? [] : [[name, r[c]]]))));
  const refused = (ok: (x: unknown) => boolean) => records.flatMap((x, i) => (ok(x) ? [] : [i + 1]));

  const dir = mkdtempSync(join(root, "dist", "targets-"));
  const zodText = write("zod");
  writeFileSync(join(dir, "zod.ts"), zodText);
  writeFileSync(join(dir, "row.ts"), write("ts") + `\nconst rows: Row[] = ${JSON.stringify(records.filter((x, i) => fits[i] && x.seats !== "3" && x.vip !== "yes").map((x) => Object.fromEntries(Object.entries(x).filter(([k]) => !rules.some((q) => q.skip && q.field === k)))))};\nvoid rows;\n`);
  const program = ts.createProgram([join(dir, "zod.ts"), join(dir, "row.ts")], { strict: true, skipLibCheck: true, module: ts.ModuleKind.NodeNext, target: ts.ScriptTarget.ES2022, outDir: dir, types: [] });
  assert.deepEqual(ts.getPreEmitDiagnostics(program).map((d) => ts.flattenDiagnosticMessageText(d.messageText, " ")), [], zodText + write("ts"));
  program.emit();
  const { Row } = await import(pathToFileURL(join(dir, "zod.js")).href) as { Row: { safeParse(x: unknown): { success: boolean; data?: Record<string, unknown> } } };
  const ajv = new Ajv2020({ strict: true, strictTypes: false });
  (formats as unknown as (a: Ajv2020) => void)(ajv);
  const schema = JSON.parse(write("json-schema")) as { $defs?: { Row: object } };
  const json = ajv.compile(schema.$defs?.Row ?? schema);
  return { verge: fits.flatMap((ok, i) => (ok ? [] : [i + 1])), zod: refused((x) => Row.safeParse(x).success), json: refused((x) => json(x) as boolean), zodText, tsText: write("ts"), first: Row.safeParse(records[0]).data };
}

const many = <T>(n: number, f: (i: number) => T): T[] => Array.from({ length: n }, (_, i) => f(i));

test("JSON as an API sends it", async () => {
  const rows: Record<string, unknown>[] = many(24, (i) => ({
    id: i + 1, "full-name": `P${i}`, email: `p${i}@example.com`, total: i + 0.5, paid: i % 2 === 0, status: i % 3 ? "open" : "closed", day: `2026-11-${String(i + 1).padStart(2, "0")}`,
    at: `2026-11-01T07:${10 + i}:00Z`, ...(i % 4 ? { note: "x" } : i % 8 ? { note: null } : {}), quantity: String(i), address: { city: "Tivat", zip: i % 5 ? 85320 : null }, "tag s": [{ "a-b": 1 }], ["__proto__x"]: "k",
  }));
  rows[3].id = "four"; rows[5].email = "nope"; rows[7].status = "opne"; rows[9].day = "2026-02-31"; delete rows[11]["full-name"]; rows[13].quantity = "-1"; rows[15].paid = "maybe";
  const r = await judge(JSON.stringify({ data: rows }));
  assert.deepEqual(r.verge, [4, 6, 8, 10, 12, 14, 16]);
  assert.deepEqual(r.zod, r.verge, r.zodText);
  assert.deepEqual(r.json, [4, 6, 8, 10, 12, 16], "a limit on a number written as text cannot be said in JSON Schema");
  assert.deepEqual([r.first!.quantity, r.first!.id, r.first!["full-name"]], [0, 1, "P0"]);
  assert.match(r.zodText, /"full-name": z\.string\(\)\.min\(1\),/);
  assert.match(r.zodText, /\/\/ Whole number, from 1 to 24\. Does not fit: “four”\.\n  id: z\.int\(\)\.min\(0\),/);
  assert.match(r.tsText, /note\?: string \| null;/);
  assert.match(r.tsText, /status: "open" \| "closed";/);
});
test("CSV, where everything is text", async () => {
  const csv = ["Name,Seats,Share,VIP,Day,Note,Level", ...many(20, (i) => `P${i},${i % 9 + 1},${i}.25,${i % 2 ? "yes" : "No"},2026-11-0${i % 9 + 1},${i % 2 ? "x" : ""},${i % 3 ? i % 5 : ""}`), ",3,1.25,yes,2026-11-01,,1", "Q,x,1.25,yes,2026-11-01,,2", "R,2,1.25,perhaps,2026-13-01,,", "S,2,1.25,yes,2026-11-01,,many"].join("\n");
  const r = await judge(csv);
  assert.deepEqual(r.verge, [21, 22, 23, 24]);
  assert.deepEqual(r.zod, r.verge, r.zodText);
  assert.deepEqual(r.json, r.verge);
  assert.deepEqual(r.first, { Name: "P0", Seats: 1, Share: 0.25, VIP: false, Day: "2026-11-01", Note: "", Level: null });
});
test("values written in a local way stay text, with a hint", async () => {
  const r = await judge(["Cijena;Dan;Kom", ...many(12, (i) => `1.2${i % 10}0,50 €;${i + 1}.11.2026;1.${100 + i}`), "x;1.1.2026;2"].join("\n"));
  assert.deepEqual(r.zod, [], "text is all that can be promised");
  assert.match(r.zodText, /Written as "1\.200,50 €", so it stays text here\. `verge clean` turns it into a plain value\.\n  Cijena: z\.string\(\)\.min\(1\)/);
  assert.match(r.tsText, /Dan: string;/);
});
test("limits, messages and left out columns", async () => {
  const r = await judge("a,b,c,d,e\n" + many(12, (i) => `${i + 1},x,2026-01-${10 + i},${i},t`).join("\n"), (rules) => rules.map((x) => (x.field === "a" ? { ...x, max: "9", message: 'At most "9"' } : x.field === "c" ? { ...x, min: "2026-01-12", max: "2026-01-20" } : x.field === "e" ? { ...x, choices: ["t"], message: "Pick t" } : x.field === "b" ? { ...x, skip: true } : x)));
  assert.deepEqual(r.verge, [1, 2, 10, 11, 12]);
  assert.deepEqual(r.zod, r.verge, r.zodText);
  assert.doesNotMatch(r.zodText, /^ {2}b:/m);
  assert.match(r.zodText, /error: "At most \\"9\\""/);
});
test("a stray text among numbers is refused and pointed out", async () => {
  const r = await judge(JSON.stringify(many(12, (i) => ({ seats: i === 4 ? "3" : i === 7 ? -6 : i + 1, vip: i === 5 ? "yes" : i % 2 === 0 }))));
  assert.deepEqual([r.verge, r.zod], [[8], [5, 6, 8]], "Verge repairs what the program would have to refuse");
  assert.match(r.zodText, /Sometimes arrives as text: "3"\. This refuses it\.\n  seats: z\.int\(\)\.min\(0\)/);
});

/** Holds a whole API answer against the schemas made from it. */
async function answer(data: unknown) {
  const table = readText(JSON.stringify(data));
  const found = detectFormats(table);
  const rules = proposeRules(table, found);
  const write = (to: "zod" | "ts" | "json-schema") => writeTarget(to, table, rules, table.rows.map(() => true), found);
  const dir = mkdtempSync(join(root, "dist", "targets-"));
  const [zodText, tsText] = [write("zod"), write("ts")];
  const name = table.whole ? "Body" : "Row";
  writeFileSync(join(dir, "zod.ts"), zodText);
  writeFileSync(join(dir, "row.ts"), `${tsText}\nconst body: ${name} = ${JSON.stringify(data)};\nvoid body;\n`);
  const program = ts.createProgram([join(dir, "zod.ts"), join(dir, "row.ts")], { strict: true, skipLibCheck: true, module: ts.ModuleKind.NodeNext, target: ts.ScriptTarget.ES2022, outDir: dir, types: [] });
  assert.deepEqual(ts.getPreEmitDiagnostics(program).map((d) => ts.flattenDiagnosticMessageText(d.messageText, " ")), [], zodText + tsText);
  program.emit();
  const made = await import(pathToFileURL(join(dir, "zod.js")).href) as Record<string, { safeParse(x: unknown): { success: boolean } }>;
  const ajv = new Ajv2020({ strict: true, strictTypes: false });
  (formats as unknown as (a: Ajv2020) => void)(ajv);
  const json = ajv.compile(JSON.parse(write("json-schema")) as object);
  assert.ok(made[name].safeParse(data).success, zodText);
  assert.ok(json(data), JSON.stringify(json.errors));
  assert.ok(!made[name].safeParse({ error: "Unauthorized" }).success);
  return { zodText, tsText, path: table.whole?.path };
}

test("the shapes in which APIs answer", async () => {
  const list = many(3, (i) => ({ id: i + 1, name: `n${i}` }));
  assert.deepEqual((await answer(list)).path, []);
  const wrapped = await answer({ status: "ok", data: { items: list, total: 3, next: null } });
  assert.deepEqual(wrapped.path, ["data", "items"]);
  assert.match(wrapped.zodText, /export const Body = z\.object\(\{ status: z\.string\(\), data: z\.object\(\{ items: z\.array\(Row\), total: z\.int\(\), next: z\.any\(\) \}\) \}\);|items: z\.array\(Row\)/);
  assert.deepEqual((await answer({ id: "req_1", data: list.slice(1), included: list })).path, ["data"]);
  assert.deepEqual((await answer({ page: 1, invoices: list })).path, ["invoices"]);
  // One thing with a list inside is one record.
  const order = await answer({ id: 7, customer: "Ana", items: list });
  assert.equal(order.path, undefined);
  assert.match(order.zodText, /items: z\.array\(z\.object/);
  assert.equal((await answer({ user: { id: 1, name: "Ana", roles: [{ role: "admin" }] } })).path, undefined);
  assert.match((await answer(["a", "b"])).zodText, /export const Row = z\.string\(\)\.min\(1\);/);
  assert.match((await answer({ base: "EUR", rates: { "2026-12-27": { USD: 1.1 }, "2026-12-28": { USD: 1.2 } } })).tsText, /rates: Record<string, \{ USD: number \}>/);
  const money = many(20, (i) => ({ country: `c${i}`, currency: { [`C${i}`]: { symbol: "x" } } }));
  assert.match((await answer(money)).zodText, /currency: z\.record\(z\.string\(\), z\.object\(\{ symbol: z\.string\(\) \}\)\)/);
  assert.match((await answer(many(12, (i) => ({ version: `1.${i}` })))).zodText, /version: z\.string/);
  // An empty text is how some APIs say "nothing".
  await answer(many(20, (i) => ({ id: i, nick: i % 2 ? "" : `x${i}`, site: i % 3 ? "" : null, mail: i % 2 ? "" : `a${i}@x.me`, size: i % 2 ? "" : i % 4 ? "big" : "small", count: i % 2 ? "" : i })));
  assert.doesNotMatch((await answer([{ _id: "zod@4.1.0" }])).zodText, /email/);
});

test("a number that came as text is not counted as fitting, in either direction", () => {
  const cases: [unknown[], number, RegExp][] = [
    [[10, "11"], 1, /Sometimes arrives as text: "11"/],
    [[10, 11, 12, "13"], 3, /Sometimes arrives as text: "13"/],
    [["10", "11", "12", 13], 3, /Sometimes arrives as a number: 13/],
    [["10", "11"], 2, /z\.string\(\)/],
    [["007", "008", "009", 7], 3, /Sometimes arrives as a number: 7/],
  ];
  for (const [prices, good, text] of cases) {
    const table = readText(JSON.stringify(prices.map((price) => ({ price }))));
    const found = detectFormats(table), rules = proposeRules(table, found), fits = prices.map(() => true);
    assert.equal(acceptsAsIs(table, rules, fits, found).filter(Boolean).length, good, JSON.stringify(prices));
    assert.match(writeTarget("zod", table, rules, fits, found), text);
  }
  const versions = readText(JSON.stringify([1, 2, 3].map((version) => ({ version }))));
  assert.match(writeTarget("zod", versions, proposeRules(versions, detectFormats(versions)), [true, true, true], detectFormats(versions)), /version: z\.int/);
});
