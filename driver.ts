import { Diagnostic } from "./diagnostics.js";
import { resolveModules } from "./resolver.js";
import { Lang, translator } from "./messages.js";
import { Checker } from "./checker.js";
import { IRBuilder } from "./ir/ir-builder.js";
import { IRValidator } from "./ir/ir-validator.js";
import { printIR } from "./ir/ir-printer.js";
import { JavaScriptBackend } from "./backend/javascript.js";
import { DtsBackend } from "./backend/dts.js";
import { IRProgram } from "./ir/ir-types.js";

export interface CompileOptions {
  /** Language of compiler messages and of messages in the generated code. */
  lang?: Lang;
  file?: string;
  resolveModule?: (specifier: string, fromFile: string) => { source: string; path: string } | null;
}

export interface CompileResult {
  ok: boolean;
  js?: string;
  /** TypeScript declarations for `js`. */
  dts?: string;
  diagnostics: Diagnostic[];
  ir?: IRProgram;
}

export function compileVerge(source: string, options: CompileOptions = {}): CompileResult {
  const diags: Diagnostic[] = [];
  const t = translator(options.lang ?? "en");
  const file = options.file ?? "entry.vg";

  const resolved = resolveModules(source, { file, t, resolveModule: options.resolveModule }, diags);
  if (!resolved) return { ok: false, diagnostics: diags };

  if (diags.some((d) => d.severity === "error")) return { ok: false, diagnostics: diags };

  const checker = new Checker(diags, t);
  checker.registerModules(resolved.order);
  checker.checkModules(resolved.order);

  if (diags.some((d) => d.severity === "error")) return { ok: false, diagnostics: diags };

  const builder = new IRBuilder(checker);
  const ir = builder.build(resolved.order, resolved.entry);

  const validator = new IRValidator(diags);
  const valid = validator.validate(ir);
  if (!valid) return { ok: false, diagnostics: diags, ir };

  const backend = new JavaScriptBackend(t);
  const js = backend.emit(ir);

  const dts = new DtsBackend().emit(ir);

  return { ok: true, js, dts, diagnostics: diags, ir };
}

export function compileVergeWithIRDump(source: string, options: CompileOptions = {}): { result: CompileResult; irText: string } {
  const result = compileVerge(source, options);
  const irText = result.ir ? printIR(result.ir) : "";
  return { result, irText };
}
