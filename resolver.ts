import { DeclAst } from "./ast.js";
import { Diagnostic, diag } from "./diagnostics.js";
import { tokenize } from "./lexer.js";
import { Parser } from "./parser.js";
import { Translate } from "./messages.js";

export interface ModuleInfo {
  path: string;
  name: string;
  source: string;
  decls: DeclAst[];
  exports: Set<string>;
  /** Resolved `import` and `export ... from`: the names and the module they come from. */
  imports: { kind: "import" | "export"; names: string[]; path: string; line: number; column: number; file: string }[];
}

export interface ResolveResult {
  modules: Map<string, ModuleInfo>;
  entry: ModuleInfo;
  order: ModuleInfo[];
}

export interface ResolverOptions {
  file: string;
  t: Translate;
  resolveModule?: (specifier: string, fromFile: string) => { source: string; path: string } | null;
}

export function resolveModules(source: string, opts: ResolverOptions, diags: Diagnostic[]): ResolveResult | null {
  const modules = new Map<string, ModuleInfo>();
  const currentlyLoading = new Set<string>();
  const order: ModuleInfo[] = [];

  const load = (src: string, path: string, name: string, fromFile: string | null, importPos?: { line: number; column: number; file: string }): ModuleInfo | null => {
    if (currentlyLoading.has(path)) {
      diags.push(diag("E501", "error", opts.t("Circular import of '{0}'", path), importPos?.file ?? path, importPos?.line ?? 1, importPos?.column ?? 1));
      return null;
    }
    const existing = modules.get(path);
    if (existing) return existing;

    currentlyLoading.add(path);
    const tokens = tokenize(src, path, diags, opts.t);
    const decls = new Parser(tokens, diags, path, path, opts.t).parseProgram();

    const exports = new Set<string>();
    for (const d of decls) {
      if (d.kind !== "import" && d.kind !== "export") exports.add(d.name);
    }

    const info: ModuleInfo = { path, name, source: src, decls, exports, imports: [] };
    modules.set(path, info);

    for (const d of decls) {
      if (d.kind === "import" || d.kind === "export") {
        if (!opts.resolveModule) {
          diags.push(diag("E503", "error", opts.t("Cannot import '{0}': no module resolver is configured", d.from), path, d.line, d.column));
          continue;
        }
        const resolved = opts.resolveModule(d.from, path);
        if (resolved === null) {
          diags.push(diag("E502", "error", opts.t("Module '{0}' not found", d.from), path, d.line, d.column));
          continue;
        }
        const dep = load(resolved.source, resolved.path, d.from, path, { line: d.line, column: d.column, file: path });
        if (dep) {
          const names = d.names.filter((n) => dep.exports.has(n));
          info.imports.push({ kind: d.kind, names, path: dep.path, line: d.line, column: d.column, file: path });
          for (const name2 of d.names) {
            if (!dep.exports.has(name2)) {
              diags.push(diag("E504", "error", opts.t("Module '{1}' has no export '{0}'", name2, d.from), path, d.line, d.column));
            }
          }
          if (d.kind === "export") {
            for (const name2 of names) {
              if (exports.has(name2)) diags.push(diag("E409", "error", opts.t("Duplicate export '{0}'", name2), path, d.line, d.column));
              exports.add(name2);
            }
          }
        }
      }
    }

    currentlyLoading.delete(path);
    order.push(info);
    return info;
  };

  const entry = load(source, opts.file, opts.file, null);
  if (!entry) return null;
  return { modules, entry, order };
}
