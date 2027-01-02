/** Writes the page for shared answers into docs/, which GitHub Pages serves. `--check` only says whether it is up to date. */
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = new URL("../../", import.meta.url);
const { version } = JSON.parse(readFileSync(new URL("package.json", root), "utf8"));
const example = readFileSync(new URL("example.txt", import.meta.url), "utf8").trim();
const files = { ".nojekyll": "", "index.html": readFileSync(new URL("index.html", import.meta.url), "utf8").replace(/\r\n/g, "\n") };
for (const [name, entry] of [["page.js", "page.ts"], ["verge.js", "element.ts"]]) {
  const { outputFiles } = await build({ entryPoints: [fileURLToPath(new URL(entry, import.meta.url))], bundle: true, minify: true, write: false, format: "esm", target: "es2022", charset: "utf8", legalComments: "none", define: { VERSION: JSON.stringify(version), EXAMPLE: JSON.stringify(example) }, banner: { js: "/* Verge, MIT. Source: github.com/VochAlen/verge, apps/share */" } });
  files[name] = outputFiles[0].text;
}
let old = [];
for (const [name, text] of Object.entries(files)) {
  const path = new URL(`docs/${name}`, root);
  if (process.argv.includes("--check")) { let now; try { now = readFileSync(path, "utf8").replace(/\r\n/g, "\n"); } catch { /* not there */ } if (now !== text) old.push(name); } else writeFileSync(path, text);
}
if (old.length) { console.error(`Out of date: docs/${old.join(", docs/")}. Run: npm run share`); process.exit(1); }
