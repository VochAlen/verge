import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { compileVerge } from "../driver.js";
import { Contract, Message, Model, ask, ollama, openai } from "../ai.js";

const source = `
schema type Delay {
  flight: string where self.length >= 3 else "flight must look like JU682"
  minutes: int where self >= 0 && self <= 1440 else "minutes must be 0 to 1440"
}
schema type Counts { by: Map<string, int> }`;
const { js } = compileVerge(source);
const { Delay, Counts } = await import(`data:text/javascript,${encodeURIComponent(js!)}`) as { Delay: Contract<{ flight: string; minutes: number }>; Counts: Contract<{ by: Map<string, number> }> };

/** A model that gives prepared answers and remembers what it was asked. */
function scripted(...answers: string[]) {
  const seen: { messages: Message[]; schema: Record<string, unknown> }[] = [];
  const model: Model = async ({ messages, schema }) => { seen.push({ messages, schema }); return answers[seen.length - 1]; };
  return { model, seen };
}
const good = '{"flight":"JU682","minutes":40}';

test("returns a checked value on the first try", async () => {
  const { model, seen } = scripted(good);
  assert.deepEqual(await ask(model, Delay, "?"), { ok: true, value: { flight: "JU682", minutes: 40 }, attempts: 1 });
  assert.deepEqual(seen[0].messages, [{ role: "user", content: "?" }]);
  assert.equal(seen[0].schema.additionalProperties, false);
});
test("sends the reasons back and accepts the corrected answer", async () => {
  const { model, seen } = scripted('{"flight":"J","minutes":9999}', "sorry", "Here:\n```json\n" + good + "\n```");
  assert.equal((await ask(model, Delay, "?")).attempts, 3);
  assert.match(seen[1].messages[2].content, /- flight: flight must look like JU682\n- minutes: minutes must be 0 to 1440/);
  assert.match(seen[2].messages[4].content, /not valid JSON/);
  assert.equal(seen[0].messages.length, 1, "earlier requests must not change");
});
test("gives up after the allowed tries and keeps the last text", async () => {
  const { model, seen } = scripted("a", "b");
  assert.deepEqual(await ask(model, Delay, "?", { retries: 1 }), { ok: false, error: "- the answer is not valid JSON", text: "b", attempts: 2 });
  assert.equal(seen.length, 2);
});
test("verify rejects data that is valid but wrong", async () => {
  const { model, seen } = scripted(good, '{"flight":"JU683","minutes":40}');
  const answer = await ask(model, Delay, "?", { verify: async (d) => (d.flight === "JU682" ? "flight JU682 is not in the text" : undefined) });
  assert.equal(answer.ok && answer.value.flight, "JU683");
  assert.match(seen[1].messages[2].content, /- flight JU682 is not in the text/);
});
test("falls back to the input schema for Map, and does not change the caller's messages", async () => {
  const { model, seen } = scripted("no", '{"by":{"a":1}}');
  const messages: Message[] = [{ role: "system", content: "s" }, { role: "user", content: "u" }];
  const answer = await ask(model, Counts, messages);
  assert.equal(answer.ok && answer.value.by.get("a"), 1);
  assert.equal(messages.length, 2);
  assert.ok("properties" in seen[0].schema);
});
test("model errors and cancelling are thrown, not retried", async () => {
  let calls = 0;
  await assert.rejects(ask(async () => { calls++; throw new Error("offline"); }, Delay, "?"), /offline/);
  assert.equal(calls, 1);
  await assert.rejects(ask(scripted(good).model, Delay, "?", { signal: AbortSignal.abort() }), /abort/i);
});
test("ollama sends the schema and reads the answer", async () => {
  let body: any;
  let reply: [number, unknown] = [200, { message: { role: "assistant", content: good } }];
  const server = createServer((req, res) => {
    let text = "";
    req.on("data", (d) => { text += d; }).on("end", () => { body = { path: req.url, ...JSON.parse(text) }; res.writeHead(reply[0]); res.end(JSON.stringify(reply[1])); });
  }).listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  const model = ollama({ model: "m", url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/`, think: false, options: { num_ctx: 2048 } });
  try {
    assert.equal((await ask(model, Delay, "?")).ok, true);
    assert.deepEqual([body.path, body.model, body.stream, body.think, body.options], ["/api/chat", "m", true, false, { temperature: 0, num_ctx: 2048 }]);
    assert.deepEqual(body.format.required, ["flight", "minutes"]);
    reply = [404, { error: "model 'm' not found" }];
    await assert.rejects(ask(model, Delay, "?"), /404.*not found/);
    reply = [200, {}];
    await assert.rejects(ask(model, Delay, "?"), /message\.content/);
  } finally { server.close(); }
  await assert.rejects(ask(ollama({ model: "m", url: "http://127.0.0.1:1" }), Delay, "?"), /Cannot reach Ollama/);
});

test("an answer that is written piece by piece, and one that ends in blanks without end", async () => {
  let kind = "", sent = 0, asked: any;
  const server = createServer((req, res) => {
    let text = ""; const ndjson = req.url === "/api/chat";
    req.on("data", (d) => { text += d; }).on("end", async () => {
      asked = JSON.parse(text); sent = 0;
      res.writeHead(200, { "content-type": ndjson ? "application/x-ndjson" : "text/event-stream" });
      const put = (content: string) => { sent++; return res.write(ndjson ? `${JSON.stringify({ message: { content } })}\n` : `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\n`); };
      if (!ndjson) res.write(": waiting\n\n");
      for (const c of ['{"a":"', "č", '"', kind === "blanks" ? "" : "}"]) put(c);
      if (kind === "error") return res.end(`data: ${JSON.stringify({ error: { message: "too many requests", code: 429 } })}\n\n`);
      while (kind === "blanks" && !res.destroyed && sent < 5000) { put(" \t".repeat(20)); await new Promise((r) => setTimeout(r, 1)); }
      res.end(ndjson ? `${JSON.stringify({ done: true, message: { content: "" }, prompt_eval_count: 7, eval_count: 3 })}\n` : `data: ${JSON.stringify({ choices: [], usage: { prompt_tokens: 7, completion_tokens: 3 } })}\n\ndata: [DONE]\n\n`);
    });
  }).listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`, used: unknown[] = [], onUsage = (u: unknown) => { used.push(u); };
  try {
    for (const model of [ollama({ model: "m", url, onUsage }), openai({ model: "m", url, onUsage })]) {
      const request = { messages: [{ role: "user" as const, content: "?" }], schema: {} };
      kind = ""; assert.equal(await model(request), '{"a":"č"}');
      kind = "blanks"; assert.equal(await model(request), '{"a":"č"');
      assert.ok(sent < 1000, `reading went on for ${sent} pieces`);
    }
    assert.deepEqual([used, asked.stream_options], [[{ read: 7, written: 3 }, { read: 7, written: 3 }], { include_usage: true }]);
    kind = "error"; await assert.rejects(openai({ model: "m", url })({ messages: [], schema: {} }), /too many requests/);
    assert.equal(asked.stream_options, undefined);
  } finally { server.closeAllConnections(); server.close(); }
});
