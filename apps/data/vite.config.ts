import react from "@vitejs/plugin-react";
import { type Plugin, defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";
import { RUNTIME_EXPORTS } from "../../ir/ir-interpreter.js";
import { translator } from "../../messages.js";
import { runtimeSource } from "../../runtime/runtime.js";

/** Builds the Verge runtime in advance, so the page needs no `eval` and works under a strict policy. */
function vergeRuntime(): Plugin {
  const id = "virtual:verge-runtime";
  const one = (lang: "en" | "me") => `(() => {\n${runtimeSource(translator(lang))}\nreturn ${RUNTIME_EXPORTS};\n})()`;
  return {
    name: "verge-runtime",
    resolveId: (source) => (source === id ? `\0${id}` : undefined),
    load: (resolved) => (resolved === `\0${id}` ? `export const runtimes = { en: ${one("en")}, me: ${one("me")} };` : undefined),
  };
}

// `npm run build -- --mode single` puts everything into one HTML file.
export default defineConfig(({ mode }) => ({
  base: "./",
  plugins: [react(), vergeRuntime(), ...(mode === "single" ? [viteSingleFile()] : [])],
  build: { outDir: mode === "single" ? "dist-single" : "dist", target: "es2023" },
}));
