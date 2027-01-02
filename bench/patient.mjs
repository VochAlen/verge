/**
 * For a source that answers slowly or now and then, as the World Bank did on 1 January 2027.
 *
 *   node bench/patient.mjs --set 5 --model lfm3:1.7b --ollama
 *
 * It reads the addresses of the World Bank that are still missing into the running round, with patience, and then starts
 * answers.mjs with the same options. When that stops because a source did not answer, it waits and goes on. Neither the
 * questions, the code that answers, nor anything that was read already is changed.
 */
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const args = process.argv.slice(2), set = args[args.indexOf("--set") + 1], here = new URL("./", import.meta.url);
if (!args.includes("--set") || args.includes("--new")) { console.error("Give --set, and not --new: this goes on with a round that has begun."); process.exit(2); }
const file = new URL(`results-${set}/round.json`, here), wait = (s) => new Promise((done) => setTimeout(done, s * 1000));
if (!existsSync(file)) { console.error("There is no round yet in this folder."); process.exit(2); }

const CODES = ["SP.POP.TOTL", "NY.GDP.MKTP.CD", "FP.CPI.TOTL.ZG", "SL.UEM.TOTL.ZS"];
const needed = [...["ME", "RS", "IT"].flatMap((c) => CODES.map((i) => [c, i, 10])), ...["MNE", "SRB", "ITA"].flatMap((c) => CODES.map((i) => [c, i, 4])), ...["HR", "IT"].flatMap((c) => ["SP.POP.TOTL", "NY.GDP.PCAP.CD"].map((i) => [c, i, 10]))]
  .map(([c, i, n]) => `https://api.worldbank.org/v2/country/${c}/indicator/${i}?format=json&per_page=${n}`);
const round = () => JSON.parse(readFileSync(file, "utf8"));
const missing = () => { const r = round(); return [...new Set(needed)].filter((u) => !r.answers[u]); };

const sameDay = () => new Date().toLocaleDateString("sv") === round().day;
for (let turn = 1; sameDay() && missing().length > 0 && turn <= 20; turn++) {
  console.log(`World Bank: ${missing().length} still missing, attempt ${turn}`);
  for (const url of missing()) try {
    const r = await fetch(url, { signal: AbortSignal.timeout(60_000) }), body = await r.text(), data = JSON.parse(body);
    // Only a whole answer is kept. An error would be given again to the end of the round.
    if (r.status !== 200 || !Array.isArray(data) || !Array.isArray(data[1])) throw new Error(`answered ${r.status}`);
    const now = round();
    now.answers[url] = { status: 200, body };
    writeFileSync(file, JSON.stringify(now, null, 1) + "\n");
    console.log(`  read   ${url.split("/country/")[1].split("?")[0]}`);
  } catch (e) { console.log(`  later  ${url.split("/country/")[1].split("?")[0]} (${e.message})`); }
  if (missing().length > 0) await wait(10);
}
if (missing().length > 0) console.log(`Still missing: ${missing().length}. The measurement goes on all the same.`);

for (let turn = 1; turn <= 10; turn++) {
  const code = await new Promise((done) => spawn(process.execPath, [...process.execArgv, fileURLToPath(new URL("answers.mjs", here)), ...args], { stdio: "inherit" }).on("exit", (c, signal) => done(signal ? 2 : c)));
  // 0: all done. 2: something that waiting does not mend.
  if (code !== 1) process.exit(code ?? 2);
  console.log(`\nIt stopped. In 30 seconds it goes on from where it was (${turn} of 10).`);
  await wait(30);
}
console.log("Stopped ten times. Please send the last lines.");
process.exit(1);
