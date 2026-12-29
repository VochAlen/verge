/** `verge ask`: an ask file on the command line. */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { type Model, ollama, openai } from "./ai.js";
import { type Task, loadTask } from "./ask/file.js";
import { type Outcome, judge, request, runTask } from "./ask/run.js";
import { decode } from "./data/table.js";
import { formatSnippet } from "./diagnostics.js";
import type { Lang, Translate } from "./messages.js";

export interface AskCli { file: string; source?: string; model?: string; url?: string; answer?: string; out?: string; show: boolean; test: boolean; lang: Lang; t: Translate }

class Stop extends Error {}

export async function runAsk(o: AskCli): Promise<number> {
  try { return await run(o); } catch (e) {
    if (!(e instanceof Error)) throw e;
    console.error(e.message);
    return 2;
  }
}

async function run(o: AskCli): Promise<number> {
  const { t } = o;
  const read = (path: string) => {
    if (path !== "-" && !existsSync(path)) throw new Stop(t("File not found: {0}", path));
    const bytes = readFileSync(path === "-" ? 0 : path);
    if (bytes.subarray(0, 4).toString("latin1") === "%PDF" || bytes.includes(0)) throw new Stop(t("{0} is not a text file. Copy its text into a .txt file.", path));
    return decode(bytes);
  };
  const text = read(o.file);
  const loaded = loadTask(text, { lang: o.lang, file: o.file });
  if ("errors" in loaded) throw new Stop(loaded.errors.map((d) => `${d.file}:${d.line}:${d.column} ${d.code}: ${d.message}\n${formatSnippet(text, d.line, d.column)}`).join("\n"));
  const { task } = loaded;
  // An example that breaks its own rules would teach the model to break them.
  for (const e of task.examples) {
    const { problems, missing } = judge(task, e.source, JSON.stringify(e.answer));
    const said = missing.filter((m) => !Object.hasOwn(e.answer, m)).map((field) => ({ field, message: t("Missing") }));
    const all = [...problems, ...said];
    if (all.length > 0) throw new Stop(`${o.file}:${e.line} ${t("The example does not keep the rules:")}\n${all.map((p) => `  ${p.field}: ${p.message}`).join("\n")}`);
  }
  if (o.test) return test(task, o);

  const source = read(o.source!);
  if (source.trim() === "") throw new Stop(t("There is no text in {0}", o.source));
  if (o.show) {
    const [first, ...rest] = request(task, source);
    process.stdout.write([first.content, ...rest.map((m) => (m.role === "assistant" ? `Answer:\n${m.content}` : m.content)), "Answer:"].join("\n\n") + "\n");
    return 0;
  }
  const outcome: Outcome = o.answer !== undefined ? { ...judge(task, source, read(o.answer)), attempts: 1 } : await runTask(connect(o), task, source);
  const json = JSON.stringify(outcome, null, 2) + "\n";
  if (o.out) { writeFileSync(resolve(o.out), json); console.error(o.out); } else process.stdout.write(json);
  for (const m of outcome.missing) console.error(`${m}: ${t("not in the source")}`);
  for (const p of outcome.problems) console.error(`${p.field ? `${p.field}: ` : ""}${p.message}`);
  console.error(t({ complete: "Complete.", incomplete: "Incomplete: the source does not have everything.", rejected: "Rejected: the answer breaks the rules." }[outcome.status] as "Complete."));
  return outcome.status === "complete" ? 0 : 1;
}

/** Each example is asked without itself among the examples; otherwise the model could copy it. */
async function test(task: Task, o: AskCli): Promise<number> {
  if (task.examples.length === 0) throw new Stop(o.t("There are no examples in {0}", o.file));
  const model = connect(o);
  let right = 0;
  for (const e of task.examples) {
    const got = await runTask(model, task, e.source, { examples: task.examples.filter((x) => x !== e) });
    const wrong = task.fields.filter((f) => !isDeepStrictEqual(plain(got.answer[f.name]), plain(e.answer[f.name])));
    if (wrong.length === 0) right++;
    console.log(`${wrong.length === 0 ? "✓" : "✗"} ${o.file}:${e.line}`);
    for (const f of wrong) console.log(`    ${f.name}: ${JSON.stringify(plain(got.answer[f.name]))}, ${o.t("expected ")}${JSON.stringify(plain(e.answer[f.name]))}`);
  }
  console.log(o.t("Right: {0} of {1}.", right, task.examples.length));
  return right === task.examples.length ? 0 : 1;
}
/** In generated code an Option is null or the value, and a missing field is undefined. */
const plain = (v: unknown): unknown => (v === undefined ? null : JSON.parse(JSON.stringify(v)));

function connect(o: AskCli): Model {
  const model = o.model ?? process.env.VERGE_MODEL;
  const url = o.url ?? process.env.VERGE_URL;
  if (!model) throw new Stop(o.t("Say which model to use, e.g. --model qwen3.5:2b, or use --show to copy the request into any chat."));
  return url && /\/v\d+\/?$/.test(url) ? openai({ model, url, key: process.env.VERGE_KEY }) : ollama({ model, url, think: false });
}
