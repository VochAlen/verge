// The same contract in five libraries. Run with: npm install && npm start
import Ajv from "ajv";
import { type } from "arktype";
import * as v from "valibot";
import * as z from "zod";
import { Order } from "./order.js";

const zod = z.object({
  id: z.string().min(1), email: z.string().min(5), paid: z.boolean(), note: z.string().nullish(),
  items: z.array(z.object({ sku: z.string().min(3), quantity: z.int().min(1).max(99), price: z.number().min(0) })).min(1),
});
const valibot = v.object({
  id: v.pipe(v.string(), v.minLength(1)), email: v.pipe(v.string(), v.minLength(5)), paid: v.boolean(), note: v.nullish(v.string()),
  items: v.pipe(v.array(v.object({ sku: v.pipe(v.string(), v.minLength(3)), quantity: v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(99)), price: v.pipe(v.number(), v.minValue(0)) })), v.minLength(1)),
});
const arktype = type({
  id: "string >= 1", email: "string >= 5", paid: "boolean", "note?": "string | null",
  items: type({ sku: "string >= 3", quantity: "1 <= number.integer <= 99", price: "number >= 0" }).array().atLeastLength(1),
});
const compiled = z.compile(zod);
const arkCopy = arktype.onDeepUndeclaredKey("delete");
const ajv = new Ajv({ allErrors: true }).compile({
  type: "object", required: ["id", "email", "paid", "items"],
  properties: {
    id: { type: "string", minLength: 1 }, email: { type: "string", minLength: 5 }, paid: { type: "boolean" }, note: { type: ["string", "null"] },
    items: { type: "array", minItems: 1, items: { type: "object", required: ["sku", "quantity", "price"], properties: {
      sku: { type: "string", minLength: 3 }, quantity: { type: "integer", minimum: 1, maximum: 99 }, price: { type: "number", minimum: 0 },
    } } },
  },
});

const order = (i, quantity) => ({ id: `o${i}`, email: `p${i}@example.com`, paid: i % 2 === 0, note: i % 3 ? "leave at the door" : null, items: Array.from({ length: 3 }, (_, k) => ({ sku: `sku-${i}-${k}`, quantity: k === 2 ? quantity : k + 1, price: 9.5 + k })) });
const good = Array.from({ length: 256 }, (_, i) => order(i, 5));
const bad = Array.from({ length: 256 }, (_, i) => order(i, 500));

// The first group returns a new object with only the known fields. The second checks the input as it is.
const libraries = {
  Verge: (x) => Order.check(x).ok,
  "Zod, compiled": (x) => compiled.safeParse(x).success,
  Zod: (x) => zod.safeParse(x).success,
  Valibot: (x) => v.safeParse(valibot, x).success,
  "ArkType, delete": (x) => !(arkCopy(x) instanceof type.errors),
  "ArkType, no copy": (x) => !(arktype(x) instanceof type.errors),
  "Ajv, no copy": (x) => ajv(x),
};
for (const [name, check] of Object.entries(libraries)) if (!good.every(check) || bad.some(check)) throw new Error(`${name} gives a wrong answer`);

/** Best of several rounds, in checks per second. */
function speed(check, inputs) {
  let best = 0;
  for (let round = 0; round < 7; round++) {
    let done = 0, sink = 0;
    const start = performance.now();
    let now = start;
    while (now - start < 250) { for (const x of inputs) sink += check(x) ? 1 : 0; done += inputs.length; now = performance.now(); }
    if (sink < 0) throw new Error();
    best = Math.max(best, done / (now - start) * 1000);
  }
  return best;
}
const format = (n) => (n / 1e6).toFixed(2).padStart(8);
console.log(`${"million checks/s".padEnd(18)}${"valid".padStart(8)}${"invalid".padStart(9)}`);
for (const [name, check] of Object.entries(libraries)) console.log(`${name.padEnd(18)}${format(speed(check, good))} ${format(speed(check, bad))}`);
