import { Type } from "./types.js";

/** The global that an identifier refers to. Local variables have none. */
export type GlobalRef = { kind: "builtin" | "fn" | "tag" | "schema" | "union"; name: string; module: string };

export interface Binding {
  type: Type;
  mutable: boolean;
  global?: GlobalRef;
}

export class Scope {
  private readonly bindings = new Map<string, Binding>();
  constructor(private readonly parent?: Scope) {}
  define(name: string, type: Type, mutable: boolean, global?: GlobalRef): boolean {
    if (this.bindings.has(name)) return false;
    this.bindings.set(name, { type, mutable, global });
    return true;
  }
  lookup(name: string): Binding | undefined {
    return this.bindings.get(name) ?? this.parent?.lookup(name);
  }
}
