import { IRFunction, IRProgram } from "./ir-types.js";
import { typeName } from "../types.js";

export function printIR(program: IRProgram): string {
  const globals = program.globals.filter((g) => g.kind !== "fn").map((g) => `${g.kind} ${g.name}`);
  return [`; Verge IR ${program.version}`, ...globals, ...program.functions.map((f) => printFunction(f))].join("\n");
}

function printFunction(fn: IRFunction, indent = ""): string {
  const params = fn.params.map((p) => `%${p.value}: ${typeName(p.type)}`).join(", ");
  const out = [`${indent}fn ${fn.name}(${params}) -> ${typeName(fn.returnType)} {`];
  for (const b of fn.blocks) {
    out.push(`${indent}  block${b.id}:`);
    for (const i of b.instructions) {
      const m = i.metadata;
      const args = i.args.map((a, k) => (m.phiBlocks ? `block${m.phiBlocks[k]}: %${a}` : `%${a}`)).join(", ");
      const constant = i.op === "const" ? JSON.stringify(m.constValue) ?? "void" : "";
      const name = m.globalName ?? m.memberName ?? m.variantName ?? m.keys?.join(",") ?? "";
      out.push(`${indent}    ${[`%${i.result} =`, i.op, constant, name && `@${name}`, args && `(${args})`].filter(Boolean).join(" ")} : ${typeName(i.type)}`);
      if (m.lambda) out.push(printFunction(m.lambda, `${indent}      `));
    }
    const t = b.terminator;
    out.push(`${indent}    ${t.kind === "return" ? `return %${t.value}`
      : t.kind === "jump" ? `jump block${t.target}`
      : t.kind === "branch" ? `branch %${t.cond} ? block${t.ifTrue} : block${t.ifFalse}` : "unreachable"}`);
  }
  out.push(`${indent}}`);
  return out.join("\n");
}
