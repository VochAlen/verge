type PrimName = "string" | "int" | "float" | "bool" | "null" | "void" | "Raw" | "any" | "never";
export type GenericName = "Array" | "NonEmpty" | "Option" | "Result" | "Map";

export type Type =
  | { kind: "primitive"; name: PrimName }
  | { kind: "tag"; name: string; module: string; base: Type }
  | { kind: "schema"; name: string; module: string; fields: Map<string, Type> }
  | { kind: "union"; name: string; module: string; variants: Map<string, { name: string; type: Type }[]> }
  | { kind: "generic"; name: GenericName; args: Type[] }
  | { kind: "object"; fields: Map<string, Type> }
  | { kind: "fn"; params: Type[]; ret: Type }
  | { kind: "unknown" };

export const PRIM = (name: PrimName): Type => ({ kind: "primitive", name });
export const GEN = (name: GenericName, ...args: Type[]): Type => ({ kind: "generic", name, args });
export const FN = (params: Type[], ret: Type): Type => ({ kind: "fn", params, ret });

export const ANY = PRIM("any");
/** Type of an expression with an error already reported; fits everything, so errors do not multiply. */
export const UNKNOWN: Type = { kind: "unknown" };
export const VOID = PRIM("void");
export const BOOL = PRIM("bool");
export const STRING = PRIM("string");
export const INT = PRIM("int");
export const FLOAT = PRIM("float");
export const NULL_T = PRIM("null");
export const RAW = PRIM("Raw");
/** Type of a block that always leaves through `return`. */
export const NEVER = PRIM("never");

export const isPrim = (t: Type, name: PrimName): boolean => t.kind === "primitive" && t.name === name;
export const isAny = (t: Type): boolean => isPrim(t, "any");
export const isUnknown = (t: Type): boolean => t.kind === "unknown";
export const isNumeric = (t: Type): boolean => isPrim(t, "int") || isPrim(t, "float");
export function isGeneric<N extends GenericName>(t: Type | undefined, name: N): t is Extract<Type, { kind: "generic" }> & { name: N } {
  return t !== undefined && t.kind === "generic" && t.name === name;
}

export function typeName(t: Type): string {
  switch (t.kind) {
    case "primitive": case "tag": case "schema": case "union": return t.name;
    case "generic": return `${t.name}<${t.args.map(typeName).join(", ")}>`;
    case "object": return `{ ${[...t.fields].map(([k, v]) => `${k}: ${typeName(v)}`).join(", ")} }`;
    case "fn": return `(${t.params.map(typeName).join(", ")}) -> ${typeName(t.ret)}`;
    case "unknown": return "?";
  }
}

export function sameType(a: Type, b: Type): boolean {
  if (isAny(a) || isAny(b) || isUnknown(a) || isUnknown(b)) return true;
  if (a.kind === "primitive" && b.kind === "primitive") return a.name === b.name;
  if ((a.kind === "tag" && b.kind === "tag") || (a.kind === "schema" && b.kind === "schema") || (a.kind === "union" && b.kind === "union")) {
    return a.name === b.name && a.module === b.module;
  }
  if (a.kind === "generic" && b.kind === "generic") {
    return a.name === b.name && a.args.every((t, i) => sameType(t, b.args[i]));
  }
  if (a.kind === "fn" && b.kind === "fn") {
    return a.params.length === b.params.length && a.params.every((p, i) => sameType(p, b.params[i])) && sameType(a.ret, b.ret);
  }
  if (a.kind === "object" && b.kind === "object") {
    if (a.fields.size !== b.fields.size) return false;
    for (const [k, v] of a.fields) {
      const bv = b.fields.get(k);
      if (!bv || !sameType(v, bv)) return false;
    }
    return true;
  }
  return false;
}

/** Whether a value of type `from` can be used where `to` is expected. */
export function assignable(from: Type, to: Type): boolean {
  if (isPrim(from, "never") || isPrim(to, "Raw") || sameType(from, to)) return true;
  if (isPrim(from, "int") && isPrim(to, "float")) return true;
  if (isGeneric(to, "Option")) {
    if (isPrim(from, "null")) return true;
    return assignable(isGeneric(from, "Option") ? from.args[0] : from, to.args[0]);
  }
  // Array and Map are mutable and therefore invariant; Result is not.
  if (isGeneric(from, "NonEmpty") && isGeneric(to, "Array")) return sameType(from.args[0], to.args[0]);
  if (isGeneric(from, "Result") && isGeneric(to, "Result")) return from.args.every((t, i) => assignable(t, to.args[i]));
  if (from.kind === "fn" && to.kind === "fn") {
    return from.params.length === to.params.length
      && from.params.every((p, i) => assignable(to.params[i], p))
      && (isPrim(to.ret, "void") || assignable(from.ret, to.ret));
  }
  if ((from.kind === "object" || from.kind === "schema") && to.kind === "object") {
    return [...to.fields].every(([k, t]) => {
      const f = from.fields.get(k);
      return f !== undefined && assignable(f, t);
    });
  }
  return false;
}

/** The common type of two branches, or `null` if there is none. */
export function join(a: Type, b: Type): Type | null {
  if (isAny(a) || isUnknown(a) || isPrim(a, "never")) return b;
  if (isAny(b) || isUnknown(b) || isPrim(b, "never")) return a;
  for (const name of ["Result", "Option"] as const) {
    if (isGeneric(a, name) && isGeneric(b, name)) {
      const other = b;
      const args = a.args.map((t, i) => join(t, other.args[i]));
      return args.every((t) => t !== null) ? GEN(name, ...(args as Type[])) : null;
    }
  }
  if (assignable(a, b)) return b;
  if (assignable(b, a)) return a;
  if (isPrim(a, "null")) return GEN("Option", b);
  if (isPrim(b, "null")) return GEN("Option", a);
  return null;
}
