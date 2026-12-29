import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { type Model, type Task, findInSource, loadTask, openai, request, runTask } from "../ask/index.js";

const root = resolve(fileURLToPath(import.meta.url), "../../..");
const load = (text: string): Task => { const r = loadTask(text); assert.ok("task" in r, JSON.stringify(r)); return r.task; };
const errors = (text: string) => { const r = loadTask(text); assert.ok("errors" in r, "no error"); return r.errors.map((e) => `${e.line}:${e.column} ${e.code}`); };

interface Case { name: string; task: string; source: string; answers: string[]; expect: { status: string; answer: object; missing: string[]; problems: string[]; attempts: number; lines?: Record<string, number | number[]> } }
for (const c of JSON.parse(readFileSync(join(root, "standard/cases.json"), "utf8")) as Case[]) {
  test(`standard: ${c.name}`, async () => {
    let n = 0;
    const got = await runTask(async () => c.answers[n++], load(c.task), c.source);
    const { lines, ...expect } = c.expect;
    assert.deepEqual(JSON.parse(JSON.stringify({ status: got.status, answer: got.answer, missing: got.missing, problems: got.problems.map((p) => p.field), attempts: got.attempts })), expect);
    if (lines) assert.deepEqual(Object.fromEntries(Object.entries(got.found).map(([k, p]) => [k, Array.isArray(p) ? p.map((x) => x.line) : p.line])), lines);
  });
}

test("finds values however they are written", () => {
  const at = (v: unknown, kind: "text" | "number" | "date", s: string) => findInSource(v, kind, s)?.line;
  for (const s of ["1250.5", "1.250,50 €", "$1,250.50", "1 250,50", "Total:1250.50EUR", "x\u00a01\u00a0250,5"]) assert.equal(at(1250.5, "number", s), 1, s);
  for (const s of ["11250.5", "1250.51", "A1250.5", "1250", ""]) assert.equal(at(1250.5, "number", s), undefined, s);
  assert.equal(at(-6, "number", "t = -6"), 1);
  assert.equal(at(6, "number", "t = -6"), undefined);
  assert.equal(at(6, "number", "5-6"), 1);
  assert.equal(at(42, "number", "seats 12 42 77"), 1);
  for (const s of ["2026-11-03", "3.11.2026.", "03/11/2026", "11/3/2026", "3. 11. 2026", "3. novembar 2026", "3 Nov 2026", "November 3rd, 2026", "3. novembra 2026."]) assert.equal(at("2026-11-03", "date", s), 1, s);
  for (const s of ["2026-11-30", "13.11.2026", "3. oktobar 2026", "3 Nov 2025"]) assert.equal(at("2026-11-03", "date", s), undefined, s);
  assert.equal(at("ana", "text", "Anastasija\nAna"), 2);
  assert.equal(at("O'Neil \"x\"", "text", "O’Neil\n“x”"), 1);
  assert.equal(at("Đorđe Šćepanović", "text", "gospodin ĐORĐE\n  ŠĆEPANOVIĆ"), 1);
  assert.equal(at("č", "text", "x c\u030c".normalize("NFD")), 1);
});
test("errors point to the place in the ask file", () => {
  assert.deepEqual(errors("answer { a: int }"), ["1:1 A101"]);
  assert.deepEqual(errors('ask "x"'), ["1:1 A101"]);
  assert.deepEqual(errors('ask "x"\nask "y"\nanswer { a: int }'), ["2:1 A101"]);
  assert.deepEqual(errors('ask "x"\nanswer {\n  a: bool from source\n}'), ["3:11 A102"]);
  assert.deepEqual(errors('ask "x"\nanswer {\n  a: int from source\n  b: nope\n}').map((e) => e.split(":")[0]), ["4"]);
  assert.deepEqual(errors('ask "x"\nanswer { a: int }\nexample "s" gives 5'), ["3:19 A101"]);
  assert.deepEqual(errors('ask "x"\nanswer { a: int }\nexample "s" gives { a: '), ["3:24 A101"]);
  assert.deepEqual(errors('ask "x"\nanswer { a: int }\nexample "s" gives { a: ['), ["3:25 A101"]);
});
test("the request: fixed part first, every field may be null", () => {
  const task = load('schema type Item { name: string, price: float }\n// "answer {" in a comment\nask "Read \\"it\\"."\nanswer {\n  day: Date from source\n  n: Option<int> where self.unwrapOr(1) > 0 else "above zero"\n  items: Array<Item>\n}\nexample "a" gives { day: null, n: -1, items: [{ name: "x", price: 1.5 }] }');
  assert.deepEqual(task.examples[0].answer, { day: null, n: -1, items: [{ name: "x", price: 1.5 }] });
  const messages = request(task, "\n text \n");
  assert.deepEqual(messages.map((m) => m.role), ["system", "user", "assistant", "user"]);
  assert.match(messages[0].content, /^Read "it"\.\n[\s\S]*- day: date as YYYY-MM-DD; as in the source\n- n: whole number; above zero\n- items: list of \{ name: text, price: number \}$/);
  assert.equal(messages[3].content, "Source:\n<<<\ntext\n>>>");
  assert.deepEqual(task.schema.required, ["day", "n", "items"]);
  assert.ok(Object.values(task.schema.properties as Record<string, unknown>).every((p) => /"null"/.test(JSON.stringify(p))));
});
test("cancelling and model errors are thrown", async () => {
  const task = load('ask "x"\nanswer { a: int }');
  await assert.rejects(runTask(async () => { throw new Error("offline"); }, task, "x"), /offline/);
  await assert.rejects(runTask(async () => "{}", task, "x", { signal: AbortSignal.abort() }), /abort/i);
});
test("the command, with a server that speaks the OpenAI interface", async () => {
  const bodies: any[] = [];
  const good = { seller: "Elektro servis Perović", number: "2026-0417", date: "2026-11-12", total: 248.05, due: "2026-11-27", kind: "service" };
  const server = createServer((req, res) => {
    let text = "";
    req.on("data", (d) => { text += d; }).on("end", () => {
      bodies.push({ path: req.url, key: req.headers.authorization, ...JSON.parse(text) });
      res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(bodies.length === 1 ? { ...good, total: 284.05 } : good) } }] }));
    });
  }).listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;
  try {
    const task = load(readFileSync(join(root, "examples/ask/invoice.ask"), "utf8"));
    const got = await runTask(openai({ model: "m", url, key: "k" }) as Model, task, readFileSync(join(root, "examples/ask/invoice.txt"), "utf8"));
    assert.deepEqual([got.status, got.attempts, got.answer.total, (got.found.total as { line: number }).line], ["complete", 2, 248.05, 12]);
    assert.deepEqual([bodies[0].path, bodies[0].key, bodies[0].response_format.json_schema.strict], ["/v1/chat/completions", "Bearer k", true]);
    assert.match(bodies[1].messages.at(-1).content, /- total: 284\.05 is not in the source/);
  } finally { server.close(); }
});
test("the command without a model: --show, --answer, and clear errors", () => {
  const dir = mkdtempSync(join(tmpdir(), "verge-"));
  const verge = (...args: string[]) => { const r = spawnSync("node", [join(root, "dist/cli.js"), "ask", ...args], { cwd: root, encoding: "utf8", env: { ...process.env, VERGE_MODEL: "", VERGE_URL: "" } }); return { code: r.status, out: r.stdout, err: r.stderr }; };
  const [task, text] = ["examples/ask/invoice.ask", "examples/ask/invoice.txt"];
  const shown = verge(task, text, "--show");
  assert.equal(shown.code, 0);
  assert.match(shown.out, /^Read this invoice\.[\s\S]*248,05 EUR\n>>>\n\nAnswer:\n$/);
  const wrong = verge(task, text, "--answer", "examples/ask/answer.json");
  assert.equal(wrong.code, 1);
  assert.match(wrong.err, /total: 284\.05 is not in the source\nRejected/);
  assert.equal(JSON.parse(wrong.out).found.seller.line, 1);
  assert.match(verge(task, text, "--lang", "me").err, /Navedi model/);
  assert.equal(verge(task, text).code, 2);
  assert.equal(verge(task).code, 2);
  assert.match(verge("nope.ask", text, "--show").err, /File not found/);
  writeFileSync(join(dir, "bad.ask"), 'ask "x"\nanswer { a: int from source }\nexample "five 5" gives { a: 6 }');
  assert.match(verge(join(dir, "bad.ask"), text, "--show").err, /bad\.ask:3 The example does not keep the rules:\n  a: 6 is not in the source/);
  writeFileSync(join(dir, "x.pdf"), "%PDF-1.7");
  assert.match(verge(task, join(dir, "x.pdf"), "--show").err, /not a text file/);
  assert.match(execFileSync("node", [join(root, "dist/cli.js"), "json-schema", "examples/ai/delay.vg"], { cwd: root, encoding: "utf8" }), /flight/);
});
