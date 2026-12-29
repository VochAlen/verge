import * as vscode from "vscode";
import { Problem, analyze } from "./analyze.js";

const DELAY_MS = 150;

export function activate(context: vscode.ExtensionContext) {
  const collection = vscode.languages.createDiagnosticCollection("verge");
  let timer: NodeJS.Timeout | undefined;

  /** Checks every open file, because a change in one can break those that import it. */
  function refresh() {
    const open = new Map(vscode.workspace.textDocuments.filter((d) => d.languageId === "verge").map((d) => [pathOf(d), d]));
    const all = new Map<string, Problem[]>();
    for (const [path, doc] of open) {
      const lang = vscode.workspace.getConfiguration("verge", doc.uri).get<"en" | "me">("language", "en");
      for (const [file, problems] of analyze(path, doc.getText(), (p) => open.get(p)?.getText(), lang)) {
        // An open file reports its own problems; a closed one is reported by the file that imports it.
        if (file === path || !open.has(file)) all.set(file, problems);
      }
    }
    collection.clear();
    for (const [file, problems] of all) collection.set(open.get(file)?.uri ?? vscode.Uri.file(file), problems.map(toDiagnostic));
  }
  const schedule = () => { clearTimeout(timer); timer = setTimeout(refresh, DELAY_MS); };
  const ifVerge = (doc: vscode.TextDocument) => { if (doc.languageId === "verge") schedule(); };

  // Catches changes from outside the editor, such as a git checkout.
  const files = vscode.workspace.createFileSystemWatcher("**/*.vg");
  context.subscriptions.push(
    collection,
    files,
    files.onDidChange(schedule),
    files.onDidCreate(schedule),
    files.onDidDelete(schedule),
    vscode.workspace.onDidOpenTextDocument(ifVerge),
    vscode.workspace.onDidCloseTextDocument(ifVerge),
    vscode.workspace.onDidChangeTextDocument((e) => ifVerge(e.document)),
    vscode.workspace.onDidChangeConfiguration((e) => { if (e.affectsConfiguration("verge")) schedule(); }),
    { dispose: () => clearTimeout(timer) },
  );
  refresh();
}

/** Unsaved new files have no path on disk, so they are known by their URI. */
function pathOf(doc: vscode.TextDocument): string {
  return doc.uri.scheme === "file" ? doc.uri.fsPath : doc.uri.toString();
}

function toDiagnostic(p: Problem): vscode.Diagnostic {
  const severity = p.warning ? vscode.DiagnosticSeverity.Warning : vscode.DiagnosticSeverity.Error;
  const d = new vscode.Diagnostic(new vscode.Range(p.line, p.start, p.line, p.end), p.message, severity);
  d.source = "verge";
  d.code = p.code;
  return d;
}
