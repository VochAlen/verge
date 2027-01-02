import { MessageKey, Translate } from "../messages.js";

/**
 * The runtime that goes into every generated file. Its names contain `$`, which Verge
 * identifiers cannot, so a clash with user code is impossible.
 *
 * `desc` describes a type: { k: "int" }, { k: "Array", of: desc }, { k: "ref", get: () => Global } ...
 */
const SOURCE = `
const $SPEC = Symbol("verge.spec");
const $Ok = (value) => ({ ok: true, value });
const $Err = (error) => ({ ok: false, error });
const $isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
// Every object has names such as "constructor", so those count only when they are its own.
const $own = (o, k) => (!(k in Object.prototype) || Object.hasOwn(o, k) ? o[k] : undefined);

// A field of a value that nobody has checked. What it only inherits is no data: "constructor" leads to Function, and so to any code.
const $get = (o, k) => {
  if (o === null || o === undefined) throw new TypeError($T("Read a field of null: ") + k);
  return $own(Object(o), k);
};
const $SAFE = ["toString", "toLocaleString", "valueOf", "hasOwnProperty"];
const $call = (o, k, ...args) => {
  if (o === null || o === undefined) throw new TypeError($T("Read a field of null: ") + k);
  const f = $SAFE.includes(k) ? o[k] : $own(Object(o), k);
  if (typeof f !== "function") throw new TypeError($T("There is no method: ") + k);
  return f.apply(o, args);
};

// Validation collects all problems, so a form can mark every bad field.
// A path is a list of { up, key }, so an array is built only when there is a problem.
const $MAX_ISSUES = 100;
const $issue = (issues, path, message) => {
  const keys = [];
  for (let p = path; p; p = p.up) keys.unshift(p.key);
  if (issues.length < $MAX_ISSUES) issues.push({ message, path: keys });
  return undefined;
};
const $format = (issues) => issues.map(({ message, path }) => {
  const at = path.map((k, i) => (typeof k === "number" ? "[" + k + "]" : (i ? "." : "") + k)).join("");
  return (at ? $T("Field '") + at + "': " : "") + message;
}).join("; ");
// Used by the generated checkers.
const $BAD = Symbol("verge.bad");
const $general = (d, v) => {
  const issues = [];
  const value = $decode(d, v, null, issues);
  return issues.length > 0 ? $BAD : value;
};
const $expected = (issues, path, what) => $issue(issues, path, $T("expected ") + what);
const $decode = (d, v, path, issues) => {
  const bad = (what) => $expected(issues, path, what);
  switch (d.k) {
    case "any": case "Raw": return v;
    case "string": return typeof v === "string" ? v : bad("string");
    case "int": return Number.isInteger(v) ? v : bad("int");
    case "float": return Number.isFinite(v) ? v : bad("float");
    case "bool": return typeof v === "boolean" ? v : bad("bool");
    case "null": return v === null ? v : bad("null");
    case "void": return undefined;
    case "fn": return typeof v === "function" ? v : bad($T("function"));
    case "Option": return v === null || v === undefined ? null : $decode(d.of, v, path, issues);
    case "Array": case "NonEmpty": {
      if (!Array.isArray(v)) return bad($T("array"));
      if (d.k === "NonEmpty" && v.length === 0) return bad($T("non-empty array"));
      const out = [];
      for (let i = 0; i < v.length && issues.length < $MAX_ISSUES; i++) out.push($decode(d.of, v[i], { up: path, key: i }, issues));
      return out;
    }
    case "Map": {
      const entries = v instanceof Map ? v : $isObj(v) ? Object.entries(v) : bad($T("map or object"));
      const out = new Map();
      for (const [k, x] of entries ?? []) {
        const at = { up: path, key: typeof k === "number" ? k : String(k) };
        out.set($decode(d.key, k, at, issues), $decode(d.of, x, at, issues));
      }
      return out;
    }
    case "Result":
      if (!$isObj(v) || typeof v.ok !== "boolean") return bad("Result");
      return v.ok ? $Ok($decode(d.of, v.value, { up: path, key: "value" }, issues)) : $Err($decode(d.err, v.error, { up: path, key: "error" }, issues));
    case "object": return $isObj(v) ? $fields(d.fields, v, path, issues) : bad($T("object"));
    case "ref": return d.get()[$SPEC].decode(v, path, issues);
  }
};
const $fields = (fields, v, path, issues, head = [], wheres = []) => Object.fromEntries([...head, ...fields.map(([k, t]) => {
  const at = { up: path, key: k };
  const before = issues.length;
  const x = $decode(t, $own(v, k), at, issues);
  const where = wheres.find(([name]) => name === k);
  if (where && issues.length === before && !where[1](x)) $issue(issues, at, $T("does not satisfy its 'where' rule"));
  // The message after "else" covers everything wrong with the field itself, a missing value
  // included. Problems deeper inside the field keep their own messages.
  if (where && where[2] !== undefined && issues.length > before) {
    let depth = 0;
    for (let p = at; p; p = p.up) depth++;
    for (let i = before; i < issues.length; i++) if (issues[i].path.length === depth) issues[i].message = where[2];
  }
  return [k, x];
})]);

// JSON Schema. "input" describes what parse accepts, "output" what it returns.
const $json = (d, io, ref) => {
  const no = (what) => { throw new Error($T("JSON Schema cannot express ") + what); };
  switch (d.k) {
    case "any": case "Raw": return {};
    case "string": return { type: "string" };
    case "int": return { type: "integer" };
    case "float": return { type: "number" };
    case "bool": return { type: "boolean" };
    case "null": return { type: "null" };
    case "Option": return { anyOf: [$json(d.of, io, ref), { type: "null" }] };
    case "Array": return { type: "array", items: $json(d.of, io, ref) };
    case "NonEmpty": return { type: "array", items: $json(d.of, io, ref), minItems: 1 };
    case "Map":
      if (["int", "float", "bool", "null"].includes(d.key.k)) return no($T("a Map whose key is not a string"));
      return io === "input" ? { type: "object", additionalProperties: $json(d.of, io, ref) } : no($T("a Map in output"));
    case "Result": return { anyOf: [[d.of, "value", true], [d.err, "error", false]].map(([t, key, ok]) =>
      ({ type: "object", properties: { ok: { const: ok }, [key]: $json(t, io, ref) }, required: ["ok", key] })) };
    case "object": return $jsonObject(d.fields, io, ref);
    case "ref": return ref(d.get());
    default: return no($T("type ") + d.k);
  }
};
const $jsonObject = (fields, io, ref, constraints = []) => ({
  type: "object",
  properties: Object.fromEntries(fields.map(([k, t]) => {
    const limits = constraints.find(([name]) => name === k)?.[1] ?? {};
    // Some tools ignore everything next to "$ref", so a tag with limits is written out in place.
    const inline = t.k === "ref" && Object.keys(limits).length > 0;
    return [k, { ...(inline ? t.get()[$SPEC].json(io, ref) : $json(t, io, ref)), ...limits }];
  })),
  required: fields.filter(([, t]) => io === "output" || t.k !== "Option").map(([k]) => k),
  ...(io === "output" ? { additionalProperties: false } : {}),
});
const $jsonRoot = (target, io, options) => {
  const drafts = { "draft-2020-12": ["https://json-schema.org/draft/2020-12/schema", "$defs"], "draft-07": ["http://json-schema.org/draft-07/schema#", "definitions"] };
  const draft = Object.hasOwn(drafts, options.target) ? drafts[options.target] : undefined;
  if (!draft) throw new Error($T("Unsupported JSON Schema target: ") + options.target);
  const [uri, defsKey] = draft;
  const defs = {};
  const names = new Map();
  const ref = (g) => {
    if (!names.has(g)) {
      // Two modules may have types with the same name.
      let name = g[$SPEC].name;
      for (let i = 1; Object.hasOwn(defs, name); i++) name = g[$SPEC].name + "_" + i;
      names.set(g, name);
      defs[name] = {};
      defs[name] = g[$SPEC].json(io, ref);
    }
    return { $ref: "#/" + defsKey + "/" + names.get(g) };
  };
  const root = target[$SPEC].json(io, ref);
  return { $schema: uri, ...root, ...(names.size > 0 ? { [defsKey]: defs } : {}) };
};

// Every tag, schema and union carries "~standard", so tools that support Standard Schema accept it.
const $define = (target, name, decode, json, fast) => {
  Object.defineProperty(target, $SPEC, { value: { name, decode, json } });
  Object.defineProperty(target, "~standard", { value: Object.freeze({
    version: 1,
    vendor: "verge",
    validate: (v) => {
      if (fast) { const value = fast(v); if (value !== $BAD) return { value }; }
      const issues = [];
      const value = decode(v, null, issues);
      return issues.length > 0 ? { issues } : { value };
    },
    jsonSchema: Object.freeze({
      input: (options) => $jsonRoot(target, "input", options),
      output: (options) => $jsonRoot(target, "output", options),
    }),
  }) });
  return target;
};
const $tag = (name, base) => $define((v) => {
  const issues = [];
  const value = $decode(base, v, null, issues);
  if (issues.length > 0) throw new TypeError($T("Invalid ") + name + ": " + $format(issues));
  return value;
}, name, (v, path, issues) => $decode(base, v, path, issues), (io, ref) => $json(base, io, ref));
const $schema = (name, fields, wheres, constraints, fast) => {
  const decode = (v, path, issues) => ($isObj(v) ? $fields(fields, v, path, issues, [], wheres) : $expected(issues, path, $T("object")));
  // In JS this must not be called "parse": tRPC and similar tools follow Zod and expect parse
  // to throw, so they would treat a failed Result as valid data.
  return Object.freeze($define({
    check: (raw) => {
      if (fast) { const value = fast(raw); if (value !== $BAD) return $Ok(value); }
      const issues = [];
      const value = decode(raw, null, issues);
      return issues.length > 0 ? $Err(name + ": " + $format(issues)) : $Ok(value);
    },
  }, name, decode, (io, ref) => $jsonObject(fields, io, ref, constraints), fast));
};
const $union = (name, variants, fast) => {
  const make = (tag, fields, vals) => Object.freeze(Object.fromEntries([["_tag", tag], ...fields.map(([k], i) => [k, vals[i]])]));
  const members = Object.fromEntries(variants.map(([tag, fields]) =>
    [tag, fields.length === 0 ? make(tag, [], []) : (...vals) => make(tag, fields, vals)]));
  const decode = (v, path, issues) => {
    const found = $isObj(v) && variants.find(([tag]) => tag === v._tag);
    if (!found) return $expected(issues, path, name + " (_tag: " + variants.map(([t]) => t).join(" | ") + ")");
    return $fields(found[1], v, path, issues, [["_tag", found[0]]]);
  };
  return Object.freeze($define(members, name, decode, (io, ref) => ({ anyOf: variants.map(([tag, fields]) => {
    const o = $jsonObject(fields, io, ref);
    return { ...o, properties: { _tag: { const: tag, type: "string" }, ...o.properties }, required: ["_tag", ...o.required] };
  }) }), fast));
};
const $eq = (a, b) => {
  if (a === b) return true;
  if (a === null || b === null || typeof a !== "object" || typeof b !== "object") return false;
  if (a instanceof Map || b instanceof Map) {
    return a instanceof Map && b instanceof Map && a.size === b.size && [...a].every(([k, v]) => b.has(k) && $eq(v, b.get(k)));
  }
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a);
  return ka.length === Object.keys(b).length && ka.every((k) => Object.hasOwn(b, k) && $eq(a[k], b[k]));
};
const $idiv = (a, b) => { if (b === 0) throw new RangeError($T("Division by zero")); return (a - (a % b)) / b + 0; };
const $imod = (a, b) => { if (b === 0) throw new RangeError($T("Division by zero")); return (a % b) + 0; };
const $index = (a, i) => { if (!(i >= 0 && i < a.length)) throw new RangeError($T("Index ") + i + $T(" is outside an array of length ") + a.length); return a[i]; };
const $value = (r) => { if (!r.ok) throw new TypeError($T("Read '.value' of an Err result")); return r.value; };
const $error = (r) => { if (r.ok) throw new TypeError($T("Read '.error' of an Ok result")); return r.error; };
const $array = {
  map: (a, f) => a.map((x) => f(x)),
  filter: (a, f) => a.filter((x) => f(x)),
  forEach: (a, f) => { for (const x of [...a]) f(x); },
  push: (a, x) => { a.push(x); },
  at: (a, i) => a.at(i) ?? null,
  join: (a, s) => a.join(s),
};
const $methods = {
  Array: $array,
  NonEmpty: $array,
  Option: { map: (o, f) => (o === null ? null : f(o)), unwrapOr: (o, d) => (o === null ? d : o) },
  Result: {
    map: (r, f) => (r.ok ? $Ok(f(r.value)) : r),
    mapErr: (r, f) => (r.ok ? r : $Err(f(r.error))),
    unwrapOr: (r, d) => (r.ok ? r.value : d),
  },
  Map: {
    get: (m, k) => m.get(k) ?? null,
    set: (m, k, v) => { m.set(k, v); },
    has: (m, k) => m.has(k),
    keys: (m) => [...m.keys()],
    values: (m) => [...m.values()],
  },
};
`.trim();

/** Every `$T("...")` in the source is replaced by its translation, so the output holds one language. */
export function runtimeSource(t: Translate): string {
  return SOURCE.replace(/\$T\(("[^"]*")\)/g, (_, key: string) => JSON.stringify(t(JSON.parse(key) as MessageKey)));
}
