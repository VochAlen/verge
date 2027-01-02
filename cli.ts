#!/usr/bin/env node
import { readFileSync, writeFileSync, existsSync, mkdirSync, watchFile, unwatchFile } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import { Lang, USAGE, translator } from "./messages.js";
import { compileVergeWithIRDump } from "./driver.js";
import { runAsk } from "./cli-ask.js";
import { createMcp, given, serveMcp } from "./bridge/mcp.js";
import { readSettings } from "./bridge/settings.js";
import { openBrowser, startServer } from "./bridge/server.js";
import { runChanged } from "./cli-changed.js";
import { runRun, runSave, runShare } from "./cli-recipe.js";
import { runData } from "./cli-data.js";
import { TARGETS, type Target } from "./data/targets.js";
import { formatSnippet } from "./diagnostics.js";
import { IRInterpreter } from "./ir/ir-interpreter.js";

// Questions in links and texts from APIs are written by others. In a terminal, control characters could move the cursor and show something else.
for (const way of ["log", "error"] as const) { const say = console[way].bind(console); console[way] = (...x: unknown[]) => say(...x.map((v) => (typeof v === "string" ? v.replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f]/g, (c) => (c === "\r" ? c : "")) : v))); }

const POLL_MS = 200;
let t = translator("en");

/** `files` lists every file the result depends on, including imports that do not exist yet. */
function compile(file: string, lang: Lang) {
  const files = new Set([file]);
  const sources = new Map([[file, readFileSync(file, "utf8")]]);
  const { result, irText } = compileVergeWithIRDump(sources.get(file)!, {
    file,
    lang,
    resolveModule: (specifier, from) => {
      const base = resolve(dirname(from), specifier);
      const path = base.endsWith(".vg") ? base : `${base}.vg`;
      files.add(path);
      if (!existsSync(path)) return null;
      sources.set(path, readFileSync(path, "utf8"));
      return { source: sources.get(path)!, path };
    },
  });
  for (const d of result.diagnostics) {
    console.error(`${d.file}:${d.line}:${d.column} ${d.severity} ${d.code}: ${d.message}`);
    const source = sources.get(d.file);
    if (source) console.error(formatSnippet(source, d.line, d.column) + "\n");
  }
  return { result, irText, files };
}

/** booking.js -> booking.d.ts, booking.mjs -> booking.d.mts */
function outputs(out: string): { js: string; dts: string } {
  return { js: out, dts: /\.m?js$/.test(out) ? out.replace(/\.(m?)js$/, ".d.$1ts") : `${out}.d.ts` };
}

/** Leaves a file with the same content alone, so that Next.js does not refresh for nothing. */
function writeIfChanged(path: string, text: string) {
  mkdirSync(dirname(path), { recursive: true });
  if (!existsSync(path) || readFileSync(path, "utf8") !== text) writeFileSync(path, text);
}

function watch(file: string, out: { js: string; dts: string }, lang: Lang) {
  let watched = new Set<string>();
  let timer: NodeJS.Timeout | undefined;
  const onChange = () => { clearTimeout(timer); timer = setTimeout(rebuild, 50); };

  function rebuild() {
    const time = new Date().toTimeString().slice(0, 8);
    let files = new Set([...watched, file]);
    try {
      const compiled = compile(file, lang);
      files = compiled.files;
      if (compiled.result.ok) {
        writeIfChanged(out.js, compiled.result.js!);
        writeIfChanged(out.dts, compiled.result.dts!);
        console.log(`[${time}] OK: ${relative(process.cwd(), out.js)}`);
      } else console.error(`[${time}] ${t("There are errors; the previous output was kept.")}`);
    } catch (e) {
      // E.g. the file was just deleted or the editor still holds it. Watching goes on.
      console.error(`[${time}] ${e instanceof Error ? e.message : e}`);
    }
    // Polling also works on network drives and when an editor replaces the whole file.
    for (const f of files) if (!watched.has(f)) watchFile(f, { interval: POLL_MS }, onChange);
    for (const f of watched) if (!files.has(f)) unwatchFile(f, onChange);
    watched = files;
  }

  rebuild();
  console.log(t("Watching for changes. Press Ctrl+C to stop."));
}

async function main(argv: string[]): Promise<number> {
  const options = { "-o": undefined as string | undefined, "--lang": "en" as string | undefined, "--problems": undefined as string | undefined, "--to": undefined as string | undefined, "--model": undefined as string | undefined, "--url": undefined as string | undefined, "--answer": undefined as string | undefined };
  const flags = { "--show": false, "--test": false, "--accept": false };
  const args: string[] = [];
  let ok = true;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "-o" || a === "--lang" || a === "--problems" || a === "--to" || a === "--model" || a === "--url" || a === "--answer") {
      options[a] = argv[++i];
      if (options[a] === undefined) ok = false;
    } else if (a === "--show" || a === "--test" || a === "--accept") flags[a] = true;
    else if (a.startsWith("-") && a !== "-") ok = false;
    else args.push(a);
  }
  const lang = options["--lang"];
  if (lang === "en" || lang === "me") t = translator(lang);
  else ok = false;
  const [command, input, rules] = args;
  const to = options["--to"];
  if (to !== undefined && (command !== "infer" || !["verge", ...TARGETS].includes(to))) ok = false;
  if (ok && ((command === "infer" && args.length === 2) || (command === "clean" && (args.length === 2 || args.length === 3)))) {
    return runData(command, { input, rules, out: options["-o"], problems: options["--problems"], to: to === "verge" ? undefined : to as Target | undefined, lang: lang as Lang, t });
  }
  if (flags["--accept"] && command !== "changed") ok = false;
  if (ok && command === "changed" && (options["-o"] === undefined || args.length === 2)) {
    return runChanged({ names: args.slice(1), file: options["-o"], accept: flags["--accept"], lang: lang as Lang, t });
  }
  if (ok && command === "save" && args.length === 4 && args[2] === "as") return runSave({ question: input, name: args[3], file: options["-o"], lang: lang as Lang, t });
  if (ok && command === "run" && args.length <= 2) return runRun({ name: input, file: options["-o"], lang: lang as Lang, t });
  if (ok && command === "share" && args.length === 2) return runShare({ name: input, file: options["-o"], page: options["--url"], t });
  if (ok && command === "start" && args.length === 1) {
    const { url } = await startServer({ lang: argv.includes("--lang") ? lang as Lang : "" });
    console.log(t("Verge is running at {0}. Press Ctrl+C to stop.", url));
    openBrowser(url);
    return 0;
  }
  if (ok && command === "mcp") {
    const { version } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version: string };
    await serveMcp(createMcp(args.length > 1 ? given(args.slice(1)) : () => readSettings().apis, version));
    return 0;
  }
  const asking = flags["--show"] || flags["--test"] || options["--model"] !== undefined || options["--url"] !== undefined || options["--answer"] !== undefined;
  if (ok && command === "ask" && args.length === (flags["--test"] ? 2 : 3)) {
    return runAsk({ file: input, source: rules, model: options["--model"], url: options["--url"], answer: options["--answer"], out: options["-o"], show: flags["--show"], test: flags["--test"], lang: lang as Lang, t });
  }
  if (!ok || asking || args.length !== 2 || !["build", "watch", "check", "ir", "json-schema"].includes(command)) { console.error(t(USAGE)); return 2; }

  const file = resolve(input);
  if (!existsSync(file)) { console.error(t("File not found: {0}", input)); return 2; }
  const out = outputs(options["-o"] !== undefined ? resolve(options["-o"]) : file.replace(/\.vg$/, "") + ".js");
  if (command === "watch") { watch(file, out, lang as Lang); return 0; }

  const { result, irText } = compile(file, lang as Lang);
  if (!result.ok) return 1;
  if (command === "json-schema") {
    const interp = new IRInterpreter(result.ir!, t);
    const types = result.ir!.globals.filter((g) => g.exported && g.kind !== "fn").map((g) => [
      g.sourceName, interp.get(g.sourceName)["~standard"].jsonSchema.input({ target: "draft-2020-12" }),
    ]);
    console.log(JSON.stringify(Object.fromEntries(types), null, 2));
  } else if (command === "ir") console.log(irText);
  else if (command === "check") console.log(t("No errors."));
  else {
    writeIfChanged(out.js, result.js!);
    writeIfChanged(out.dts, result.dts!);
    console.log(`${out.js}\n${out.dts}`);
  }
  return 0;
}

process.exitCode = await main(process.argv.slice(2));
