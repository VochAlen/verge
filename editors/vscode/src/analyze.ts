import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { compileVerge } from "../../../driver.js";
import type { Diagnostic } from "../../../diagnostics.js";
import type { Lang } from "../../../messages.js";

/** Zero-based position in a file, as editors count. */
export interface Problem {
  line: number;
  start: number;
  end: number;
  code: string;
  message: string;
  warning: boolean;
}

/**
 * Compiles one file and returns its problems by path, imported files included.
 * `openText` gives the unsaved text of files that are open in the editor.
 */
export function analyze(file: string, text: string, openText: (path: string) => string | undefined, lang: Lang): Map<string, Problem[]> {
  const sources = new Map([[file, text]]);
  const { diagnostics } = compileVerge(text, {
    file,
    lang,
    resolveModule: (specifier, from) => {
      const base = resolve(dirname(from), specifier);
      const path = base.endsWith(".vg") ? base : `${base}.vg`;
      const source = path === file ? text : openText(path) ?? (existsSync(path) ? readFileSync(path, "utf8") : undefined);
      if (source === undefined) return null;
      sources.set(path, source);
      return { source, path };
    },
  });
  const problems = new Map<string, Problem[]>([...sources.keys()].map((path) => [path, []]));
  for (const d of diagnostics) {
    // An internal compiler error has no file; show it at the top of the one being checked.
    const path = sources.has(d.file) ? d.file : file;
    problems.get(path)!.push(toProblem(d, sources.get(path)!));
  }
  return problems;
}

function toProblem(d: Diagnostic, source: string): Problem {
  const lines = source.split("\n");
  const line = Math.min(Math.max(d.line - 1, 0), lines.length - 1);
  const text = lines[line].replace(/\r$/, "");
  let start = Math.min(Math.max(d.column - 1, 0), text.length);
  // The compiler reports a point. Underline the word, string or operator that starts there.
  const token = /^(?:\w+|"(?:[^"\\]|\\.)*"?|\.\w+|\S)/.exec(text.slice(start))?.[0] ?? "";
  const end = start + token.length;
  // At the end of a line there is nothing to underline, so mark the last character.
  if (end === start && start > 0) start--;
  return { line, start, end, code: d.code, message: d.message, warning: d.severity !== "error" };
}
