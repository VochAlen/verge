import { Type } from "../types.js";

export type IRValueId = number;
export type IRBlockId = number;

export type IROp =
  | "const" | "copy" | "global"
  | "add" | "sub" | "mul" | "div" | "idiv" | "mod" | "neg" | "not"
  | "eq" | "ne" | "deep_eq" | "lt" | "lte" | "gt" | "gte"
  | "array" | "object" | "member" | "index" | "map_new"
  | "call" | "call_method"
  | "union_check"
  | "result_ok" | "result_err" | "result_check" | "result_value" | "result_error"
  | "option_is_some" | "option_is_none"
  | "phi" | "lambda";

export interface IRMetadata {
  line?: number;
  column?: number;
  file?: string;
  /** JS name of the global, for `global` and direct `call`. */
  globalName?: string;
  memberName?: string;
  /** The value was never checked, so only its own fields count. */
  loose?: boolean;
  /** Receiver of a built-in method: "Array", "Map" ... or "native" for plain JS methods. */
  receiver?: string;
  variantName?: string;
  constValue?: string | number | boolean | null;
  /** Keys for `object`, in the same order as the arguments. */
  keys?: string[];
  /** For `phi`: the block each argument comes from. */
  phiBlocks?: IRBlockId[];
  /** Body of a lambda. It may use values of the outer function. */
  lambda?: IRFunction;
}

export interface IRInstruction {
  result: IRValueId;
  type: Type;
  op: IROp;
  args: IRValueId[];
  metadata: IRMetadata;
}

export type IRTerminator =
  | { kind: "return"; value: IRValueId }
  | { kind: "jump"; target: IRBlockId }
  | { kind: "branch"; cond: IRValueId; ifTrue: IRBlockId; ifFalse: IRBlockId }
  | { kind: "unreachable" };

export interface IRBasicBlock {
  id: IRBlockId;
  instructions: IRInstruction[];
  terminator: IRTerminator;
}

export interface IRFunction {
  name: string;
  params: { name: string; value: IRValueId; type: Type }[];
  returnType: Type;
  /** The first block is the entry. */
  blocks: IRBasicBlock[];
}

export interface IRGlobal {
  /** Unique name in the generated JS. */
  name: string;
  /** Name in the source code. */
  sourceName: string;
  kind: "tag" | "schema" | "union" | "fn";
  type: Type;
  /** Whether the entry module exports it. */
  exported: boolean;
  /** For `schema`: a field, the function that checks its `where`, and the message after `else`. */
  wheres?: [string, string, string?][];
  /** For `schema`: a simple `where` rule as a JS expression over `$self`, for the generated checker. */
  inlineWheres?: [string, string][];
  /** For `schema`: the part of the `where` rule that JSON Schema can express. */
  constraints?: [string, Record<string, number>][];
}

export interface IRProgram {
  version: "1.1";
  functions: IRFunction[];
  globals: IRGlobal[];
  /** The key comes from `globalKey`; the value is the JS name. */
  names: Map<string, string>;
}

export const globalKey = (module: string, name: string): string => JSON.stringify([module, name]);
