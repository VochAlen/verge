export type Severity = "error" | "warning" | "info";

export interface Diagnostic {
  code: string;
  severity: Severity;
  message: string;
  file: string;
  line: number;
  column: number;
}

export function formatSnippet(source: string, line: number, column: number): string {
  const lines = source.split("\n");
  const srcLine = lines[line - 1] ?? "";
  return `${srcLine}\n${" ".repeat(Math.max(0, column - 1))}^`;
}

export function diag(
  code: string,
  severity: Severity,
  message: string,
  file: string,
  line: number,
  column: number
): Diagnostic {
  return { code, severity, message, file, line, column };
}
