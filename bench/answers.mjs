/**
 * Does a small model with Verge answer questions about live data? Every question is asked in three ways:
 *   alone  the question only
 *   data   the question, and the beginning of what the right API returns: how it is usually done by hand
 *   verge  the question, and Verge with 9 APIs, of which it has to find the right one
 * After each answer the result is saved, so it can be stopped with Ctrl+C and started again.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { QUESTIONS, judge } from "./questions.mjs";

const here = new URL(".", import.meta.url), dist = new URL("../dist/bridge/", here);
if (!existsSync(new URL("index.js", dist))) { console.error("Build Verge first: npm run build"); process.exit(2); }
const { answer, connect } = await import(new URL("index.js", dist).href);
const { modelOf } = await import(new URL("model.js", dist).href);
const { readSettings } = await import(new URL("settings.js", dist).href);
const { CATALOG } = await import(new URL("catalog.js", dist).href);

const WAYS = ["alone", "data", "verge"];
const args = process.argv.slice(2);
const option = (name) => { const i = args.indexOf(name); return i === -1 ? undefined : args[i + 1]; };
if (args.includes("--help")) { console.log("node bench/answers.mjs [--model name] [--lang en|me] [--ways alone,data,verge] [--only id,id] [--report]\nWithout --model it uses the AI that is connected with `verge start`."); process.exit(0); }
const lang = option("--lang") === "me" ? "me" : "en";
const saved = readSettings().ai;
const ai = option("--model") ? (saved?.kind === "openai" && !args.includes("--ollama") ? { ...saved, model: option("--model") } : { kind: "ollama", url: "http://localhost:11434", model: option("--model") }) : saved;
if (!ai) { console.error("Connect an AI first, with verge start, or name an Ollama model: --model qwen3.5:2b"); process.exit(2); }
const ways = (option("--ways")?.split(",") ?? WAYS).filter((w) => WAYS.includes(w));
const only = option("--only")?.split(",");

const folder = new URL("results/", here);
const file = new URL(`${ai.model.replace(/[^\w.-]+/g, "_")}-${lang}.json`, folder);
const results = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : { model: ai.model, lang, answers: {} };
const save = () => { mkdirSync(folder, { recursive: true }); writeFileSync(file, JSON.stringify(results, null, 1) + "\n"); };

function report() {
  const row = (way) => {
    const list = Object.values(results.answers).map((a) => a[way]).filter(Boolean);
    const count = (v) => list.filter((a) => a.verdict === v).length, mean = (f) => list.reduce((n, a) => n + f(a), 0) / list.length;
    return list.length === 0 ? undefined : `| ${way} | ${count("right")} of ${list.length} | ${count("wrong")} | ${count("none")} | ${mean((a) => a.calls).toFixed(1)} | ${Math.round(mean((a) => a.letters)).toLocaleString("en")} | ${mean((a) => a.seconds).toFixed(1)} |`;
  };
  const rows = WAYS.map(row).filter(Boolean);
  if (rows.length) console.log(`\n${results.model}, ${results.lang}\n\n| Way | Right | Wrong figure | No figure | Calls to the model | Letters read and written | Seconds |\n|---|---|---|---|---|---|---|\n${rows.join("\n")}\n`);
}
if (args.includes("--report")) { report(); process.exit(0); }

/** Counts what the model does. */
let calls = 0, letters = 0;
const inner = modelOf(ai);
const model = async (request) => { calls++; letters += request.messages.reduce((n, m) => n + m.content.length, 0); const text = await inner(request); letters += text.length; return text; };
const plain = async (content) => { const raw = await model({ messages: [{ role: "user", content }], schema: { type: "object", properties: { answer: { type: "string" } }, required: ["answer"], additionalProperties: false } }); try { return String(JSON.parse(raw.replace(/^```(?:json)?|```$/g, "").trim()).answer ?? raw); } catch { return raw; } };

console.log(`${ai.model}, ${lang}. Stop with Ctrl+C at any time, and start again to go on.`);
let apis;
const now = new Date().toString();
const ask = {
  alone: (q) => plain(`Now it is ${now}. Answer the question with a figure. If you do not know, say so.\n\nQuestion: ${q[lang]}\n\nReply with JSON only: {"answer":"..."}`),
  data: async (q) => { const text = JSON.stringify(await (await fetch(q.data)).json()); return plain(`Now it is ${now}. Answer the question with a figure from this data. If it is not in there, say so.\n\nData${text.length > 8000 ? ` (the first 8000 of ${text.length} letters)` : ""}:\n${text.slice(0, 8000)}\n\nQuestion: ${q[lang]}\n\nReply with JSON only: {"answer":"..."}`); },
  verge: async (q) => { apis ??= (await Promise.all(CATALOG.map((c) => connect({ name: c.name[lang], url: c.url, about: c.about }).catch((e) => { console.error(`${c.name[lang]}: ${e.message}`); })))).filter(Boolean); return (await answer(model, apis, q[lang], { lang })).text; },
};

for (const [i, q] of QUESTIONS.entries()) {
  if (only && !only.includes(q.id)) continue;
  const open = ways.filter((w) => !results.answers[q.id]?.[w]);
  if (open.length === 0) continue;
  let truth;
  try { truth = await q.truth(); if (typeof truth !== "number" || Number.isNaN(truth)) throw new Error("no figure"); } catch (e) { console.error(`${q.id}: the right answer cannot be read now (${e.message}), skipped`); continue; }
  console.log(`\n${i + 1}/${QUESTIONS.length} ${q[lang]}  [${Number(truth.toPrecision(7))}]`);
  for (const way of open) {
    calls = letters = 0;
    const start = performance.now();
    let text;
    try { text = await ask[way](q); } catch (e) {
      // Not the model's fault, so it is not counted. With a daily limit, go on tomorrow.
      console.error(`  ${way}: ${e.message.slice(0, 200)}`);
      if (/429|401|402|ECONNREFUSED|fetch failed/.test(e.message)) { console.error("\nStopped. What is done is saved; the same command goes on from here."); report(); process.exit(1); }
      continue;
    }
    const seconds = (performance.now() - start) / 1000, verdict = judge(text, truth, q[lang], q.near);
    (results.answers[q.id] ??= {})[way] = { verdict, truth, text, calls, letters, seconds: Number(seconds.toFixed(1)), when: new Date().toISOString() };
    save();
    console.log(`  ${{ right: "+", wrong: "-", none: "?" }[verdict]} ${way.padEnd(5)} ${text.replace(/\s+/g, " ").slice(0, 110)}  (${calls} calls, ${seconds.toFixed(0)} s)`);
  }
}
report();
