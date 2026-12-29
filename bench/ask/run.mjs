/**
 * Is an ask file better than simply asking? The same model reads the same 20 invoices three ways:
 *   plain    a good prompt that asks for JSON
 *   schema   the same prompt, with the shape of the answer enforced by the server
 *   verge    the ask file
 * Nine invoices lack something, because that is where models make things up.
 *
 *   npm install && npm run build
 *   node bench/ask/run.mjs --model qwen3.5:2b [--url http://localhost:1234/v1]
 */
import { readFileSync, writeFileSync } from "node:fs";
import { loadTask, ollama, openai, runTask } from "../../dist/ask/index.js";
import { parseJson } from "../../dist/ai.js";

const option = (name, or) => { const i = process.argv.indexOf(name); return i === -1 ? or : process.argv[i + 1]; };
const name = option("--model", process.env.VERGE_MODEL);
const url = option("--url", process.env.VERGE_URL);
if (!name) { console.error("Usage: node bench/ask/run.mjs --model qwen3.5:2b [--url http://localhost:1234/v1]"); process.exit(2); }
const model = url && /\/v\d+\/?$/.test(url) ? openai({ model: name, url, key: process.env.VERGE_KEY, options: { temperature: 0 } }) : ollama({ model: name, url, think: false });
const { task } = loadTask(readFileSync(new URL("invoice.ask", import.meta.url), "utf8"));

// --- Invoices with known answers -------------------------------------------
const sellers = ["Elektro servis Perović", "Marina Bar d.o.o.", "Papirnica Kotor", "Blue Bay Rentals Ltd", "Autodijelovi Niković", "North Pier Catering", "Stolarija Vuković", "Adria Print Studio", "Vodoinstalater Radović", "Green Hill Farm"];
const months = ["januar", "februar", "mart", "april", "maj", "jun", "jul", "avgust", "septembar", "oktobar", "novembar", "decembar"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const pad = (n) => String(n).padStart(2, "0");
const invoices = Array.from({ length: 20 }, (_, i) => {
  const english = i % 10 === 3 || i % 10 === 5 || i % 10 === 9;
  const [y, m, d] = [2026, (i * 5) % 12 + 1, (i * 7) % 27 + 1];
  const net = Math.round((137.4 * (i + 1) + (i % 4) * 911.35) * 100) / 100;
  const tax = Math.round(net * 21) / 100;
  const total = Math.round((net + tax) * 100) / 100;
  const money = (n) => (english ? n.toLocaleString("en-US", { minimumFractionDigits: 2 }) : n.toLocaleString("de-DE", { minimumFractionDigits: 2 }));
  const day = english ? `${MONTHS[m - 1]} ${d}, ${y}` : i % 2 ? `${pad(d)}.${pad(m)}.${y}.` : `${d}. ${months[m - 1]} ${y}.`;
  const later = new Date(Date.UTC(y, m - 1, d + 15));
  const due = english ? `${MONTHS[later.getUTCMonth()]} ${later.getUTCDate()}, ${later.getUTCFullYear()}` : `${pad(later.getUTCDate())}.${pad(later.getUTCMonth() + 1)}.${later.getUTCFullYear()}.`;
  const no = i % 3 ? `${100 + i * 17}/26` : `2026-0${200 + i * 31}`;
  const lacks = { 1: "date", 4: "number", 6: "total", 9: "date", 11: "total", 13: "number", 15: "date", 17: "total", 18: "seller" }[i];
  const hasDue = i % 3 !== 2;
  const lines = [
    lacks !== "seller" && sellers[i % 10],
    lacks !== "number" && (english ? `Invoice no. ${no}` : `Račun br. ${no}`),
    lacks !== "date" && (english ? `Issued: ${day}` : `Datum izdavanja: ${day}`),
    hasDue && (english ? `Payment due: ${due}` : `Rok plaćanja: ${due}`), "",
    english ? `Services as agreed    ${money(net)}` : `Usluge po dogovoru    ${money(net)}`,
    english ? `VAT 21%    ${money(tax)}` : `PDV 21%    ${money(tax)}`,
    lacks !== "total" && (english ? `TOTAL TO PAY    ${money(total)} EUR` : `UKUPNO ZA UPLATU    ${money(total)} EUR`),
  ];
  const truth = { seller: sellers[i % 10], number: no, date: `${y}-${pad(m)}-${pad(d)}`, total, due: hasDue ? later.toISOString().slice(0, 10) : null };
  if (lacks) truth[lacks] = null;
  return { text: lines.filter((l) => l !== false).join("\n"), truth };
});

// --- Three ways of asking --------------------------------------------------
const prompt = (text) => `Extract these fields from the invoice below and answer with JSON only:
- seller: name of the seller
- number: invoice number
- date: date of issue, as YYYY-MM-DD
- total: the amount to pay, tax included, as a number
- due: payment due date, as YYYY-MM-DD
If the invoice does not say something, use null.

${text}`;
const nullable = (type) => ({ anyOf: [{ type }, { type: "null" }] });
const schema = { type: "object", properties: { seller: nullable("string"), number: nullable("string"), date: nullable("string"), total: nullable("number"), due: nullable("string") }, required: ["seller", "number", "date", "total", "due"], additionalProperties: false };

let tokens = 0;
let free = false;
const send = globalThis.fetch;
globalThis.fetch = async (address, init) => {
  if (free) { const body = JSON.parse(init.body); delete body.format; delete body.response_format; init = { ...init, body: JSON.stringify(body) }; }
  const response = await send(address, init);
  const reply = await response.clone().json().catch(() => ({}));
  tokens += (reply.prompt_eval_count ?? reply.usage?.prompt_tokens ?? 0) + (reply.eval_count ?? reply.usage?.completion_tokens ?? 0);
  return response;
};
const simple = async (text, without) => { free = without; try { return parseJson(await model({ messages: [{ role: "user", content: prompt(text) }], schema })) ?? {}; } finally { free = false; } };
const ways = {
  plain: async (text) => ({ answer: await simple(text, true) }),
  schema: async (text) => ({ answer: await simple(text, false) }),
  verge: async (text) => runTask(model, task, text),
};

const same = (a, b) => (typeof b === "string" ? String(a ?? "").trim().replace(/\s+/g, " ").toLowerCase() === b.toLowerCase() : (a ?? null) === b);
const log = [];
const table = {};
await simple(invoices[0].text, false); // loads the model, so that the first way does not pay for it
for (const [way, run] of Object.entries(ways)) {
  const sum = { "all right": 0, "fields right": 0, "wrong, unnoticed": 0, "left empty": 0, tokens: 0, seconds: 0 };
  tokens = 0;
  const start = performance.now();
  for (const [i, { text, truth }] of invoices.entries()) {
    const got = await run(text);
    const answer = got.answer && typeof got.answer === "object" ? got.answer : {};
    let right = 0;
    for (const [field, value] of Object.entries(truth)) {
      const given = answer[field] === "" ? null : answer[field] ?? null;
      if (same(given, value)) right++;
      else if (given === null) sum["left empty"]++;
      else sum["wrong, unnoticed"]++;
    }
    sum["fields right"] += right;
    if (right === 5) sum["all right"]++;
    log.push({ way, invoice: i + 1, truth, answer, ...(got.status ? { status: got.status, attempts: got.attempts } : {}) });
    process.stderr.write(`\r${way} ${i + 1}/20   `);
  }
  sum.tokens = tokens;
  sum.seconds = Math.round((performance.now() - start) / 100) / 10;
  table[way] = sum;
}
process.stderr.write("\r                    \r");
console.log(`${name}, 20 invoices, 100 fields`);
console.table(table);
console.log("\"wrong, unnoticed\" is what matters most: a value that looks fine and is not.");
writeFileSync("ask-results.json", JSON.stringify({ model: name, table, log }, null, 2));
console.log("Every answer is in ask-results.json");
