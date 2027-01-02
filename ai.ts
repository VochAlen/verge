/**
 * Asks a language model for data and accepts only an answer that fits a contract.
 * Works with Verge schemas and any other that implements Standard Schema and
 * Standard JSON Schema.
 */
import { later } from "./data/later.js";

export interface Message { role: "system" | "user" | "assistant"; content: string }

/** Sends messages to a model and returns the text of its answer. `schema` is JSON Schema. */
export type Model = (request: { messages: Message[]; schema: Record<string, unknown>; signal?: AbortSignal; /** So many tokens may be written. A small model can go on for ever. */ limit?: number }) => Promise<string>;

interface Issue { readonly message: string; readonly path?: ReadonlyArray<PropertyKey | { readonly key: PropertyKey }> | undefined }
type Validated<T> = { readonly value: T; readonly issues?: undefined } | { readonly issues: ReadonlyArray<Issue> };
type ToJsonSchema = (options: { readonly target: "draft-2020-12" }) => Record<string, unknown>;

export interface Contract<T> {
  readonly "~standard": {
    readonly validate: (value: unknown) => Validated<T> | Promise<Validated<T>>;
    readonly jsonSchema: { readonly input: ToJsonSchema; readonly output: ToJsonSchema };
  };
}

export interface AskOptions<T> {
  /** Further tries after a rejected answer. Default: 2. */
  retries?: number;
  /**
   * A check the contract cannot do, e.g. that a flight exists. Return what is wrong, or
   * nothing. The model sees the text on the next try.
   */
  verify?: (value: T) => string | undefined | void | Promise<string | undefined | void>;
  signal?: AbortSignal;
}

export type Answer<T> =
  | { ok: true; value: T; attempts: number }
  /** `text` is the last answer of the model, for the log. */
  | { ok: false; error: string; text: string; attempts: number };

/**
 * A rejected answer goes back to the model with the reasons, up to `retries` times.
 * Network and server errors are thrown, because asking again in other words does not help.
 */
export async function ask<T>(model: Model, contract: Contract<T>, prompt: string | Message[], options: AskOptions<T> = {}): Promise<Answer<T>> {
  const { retries = 2, verify, signal } = options;
  const schema = jsonSchema(contract);
  const messages: Message[] = typeof prompt === "string" ? [{ role: "user", content: prompt }] : [...prompt];
  for (let attempts = 1; ; attempts++) {
    signal?.throwIfAborted();
    const text = await model({ messages: [...messages], schema, signal });
    const checked = await check(contract, text, verify);
    if (checked.ok) return { ...checked, attempts };
    if (attempts > retries) return { ...checked, text, attempts };
    messages.push(
      { role: "assistant", content: text },
      { role: "user", content: `That answer was rejected:\n${checked.error}\n\nAnswer again with corrected JSON only.` },
    );
  }
}

async function check<T>(contract: Contract<T>, text: string, verify: AskOptions<T>["verify"]): Promise<{ ok: true; value: T } | { ok: false; error: string }> {
  const data = parseJson(text);
  if (data === undefined) return { ok: false, error: "- the answer is not valid JSON" };
  const result = await contract["~standard"].validate(data);
  if (result.issues) return { ok: false, error: result.issues.slice(0, 10).map(line).join("\n") };
  const problem = await verify?.(result.value);
  return problem ? { ok: false, error: `- ${problem}` } : { ok: true, value: result.value };
}

function line({ message, path = [] }: Issue): string {
  const at = path.map((p) => String(typeof p === "object" ? p.key : p)).join(".");
  return at ? `- ${at}: ${message}` : `- ${message}`;
}

/** Models without a JSON mode often wrap the answer in a ```json block. */
export function parseJson(text: string): unknown {
  text = text.replace(/^\s*<think>[\s\S]*?<\/think>/, "");
  for (const candidate of [text, /```(?:json)?\s*\n([\s\S]*?)```/.exec(text)?.[1], /\{[\s\S]*\}/.exec(text)?.[0]]) {
    if (candidate === undefined) continue;
    try { return JSON.parse(candidate); } catch { /* try the next one */ }
  }
  return undefined;
}

/** What a server counted for one answer, where it tells. */
export interface Usage { read: number; written: number }

/** Node itself gives up after 5 minutes without a first letter. That is another thing than a server that is not there. */
const slow = (e: unknown): boolean => ((e as { cause?: { code?: string } }).cause)?.code === "UND_ERR_HEADERS_TIMEOUT";

/** So many blanks in a row are not an answer any more. */
const BLANKS = 400;

/**
 * Reads an answer while it is being written. Some small models finish their JSON and then send blanks until they run
 * into a limit, which takes minutes and costs tokens. Reading stops there. A server that does not stream is read as a whole.
 */
async function written(response: Response, piece: (chunk: never) => { text?: unknown; usage?: Usage }, onUsage?: (usage: Usage) => void): Promise<string | undefined> {
  let text = "", found = false;
  const take = (chunk: unknown) => {
    const error = (chunk as { error?: string | { message?: string } }).error;
    if (error) throw new Error(typeof error === "string" ? error : error.message ?? "The server reported an error");
    const got = piece(chunk as never);
    if (typeof got.text === "string") { text += got.text; found = true; }
    if (got.usage) onUsage?.(got.usage);
  };
  const line = (l: string) => { const data = l.replace(/^data:/, "").trim(); if (data.startsWith("{")) take(JSON.parse(data)); };
  if (!/event-stream|ndjson/.test(response.headers.get("content-type") ?? "")) { take(await response.json()); return found ? text : undefined; }
  const reader = response.body!.getReader(), decoder = new TextDecoder();
  let rest = "";
  for (;;) {
    const { done, value } = await reader.read();
    rest += done ? decoder.decode() : decoder.decode(value, { stream: true });
    const lines = rest.split("\n");
    rest = done ? "" : lines.pop()!;
    lines.forEach(line);
    if (done) return found ? text : undefined;
    if (text.length > BLANKS && text.length - text.trimEnd().length >= BLANKS) { await reader.cancel().catch(() => {}); return text.trimEnd(); }
  }
}

/** "output" is stricter: every field is required and no others are allowed. It cannot express Map. */
function jsonSchema(contract: Contract<unknown>): Record<string, unknown> {
  const { input, output } = contract["~standard"].jsonSchema;
  try { return output({ target: "draft-2020-12" }); } catch { return input({ target: "draft-2020-12" }); }
}

export interface OllamaOptions {
  /** E.g. "qwen3.5:2b". */
  model: string;
  /** Default: http://localhost:11434 */
  url?: string;
  /** Set to false to skip the thinking of reasoning models, which is slow without a GPU. */
  think?: boolean;
  /** Ollama model options. The temperature is 0 unless set here. */
  options?: Record<string, unknown>;
  /** Is told how many tokens were read and written, after each answer. */
  onUsage?: (usage: Usage) => void;
}

/** A model that runs locally in Ollama. */
export function ollama({ model, url = "http://localhost:11434", think, options, onUsage }: OllamaOptions): Model {
  return async ({ messages, schema, signal, limit }) => {
    const response = await fetch(`${url.replace(/\/$/, "")}/api/chat`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ model, messages, format: schema, think, stream: true, options: { temperature: 0, ...(limit ? { num_predict: limit } : {}), ...options } }),
      signal,
    }).catch((cause: unknown) => {
      if (signal?.aborted) throw cause;
      throw new Error(slow(cause) ? `${model} did not begin to answer within 5 minutes. The computer may be too slow for so long a text.` : `Cannot reach Ollama at ${url}. Is it running?`, { cause });
    });
    if (!response.ok) throw new Error(`Ollama answered ${response.status}: ${(await response.text()).slice(0, 500)}`);
    const text = await written(response, (c: { message?: { content?: unknown }; prompt_eval_count?: number; eval_count?: number }) => ({ text: c.message?.content, usage: c.eval_count === undefined ? undefined : { read: c.prompt_eval_count ?? 0, written: c.eval_count } }), onUsage);
    if (text === undefined) throw new Error("Ollama sent a reply without message.content");
    return text;
  };
}

export interface OpenAIOptions {
  model: string;
  /** The address up to and including the version, e.g. http://localhost:1234/v1 */
  url: string;
  key?: string;
  /** Further fields of the request, e.g. `{ temperature: 0 }`. */
  options?: Record<string, unknown>;
  /** Is told how many tokens were read and written, after each answer, where the server counts them. */
  onUsage?: (usage: Usage) => void;
}

/** Any server with the OpenAI chat completions interface: LM Studio, llama.cpp, vLLM and many hosted ones. */
export function openai({ model, url, key, options, onUsage }: OpenAIOptions): Model {
  const name = `${url} ${model}`;
  return async ({ messages, schema, signal }) => {
    const { $schema: _, ...plain } = schema;
    const stream = { stream: true, ...(onUsage ? { stream_options: { include_usage: true } } : {}) };
    const send = (shape: boolean) => fetch(`${url.replace(/\/$/, "")}/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", ...(key ? { authorization: `Bearer ${key}` } : {}) },
      body: JSON.stringify(shape
        ? { model, messages, response_format: { type: "json_schema", json_schema: { name: "answer", strict: true, schema: plain } }, ...stream, ...options }
        : { model, messages: [...messages.slice(0, -1), { ...messages[messages.length - 1], content: `${messages[messages.length - 1].content}\n\nReply with JSON only, no other text, that fits this JSON Schema:\n${JSON.stringify(plain)}` }], ...stream, ...options }),
      signal,
    }).catch((cause: unknown) => {
      if (signal?.aborted) throw cause;
      throw new Error(slow(cause) ? `${model} did not begin to answer within 5 minutes. The computer may be too slow for so long a text.` : `Cannot reach ${url}. Is the server running?`, { cause });
    });
    let response = await send(!shapeless.has(name));
    if (!shapeless.has(name) && [400, 404, 422].includes(response.status)) {
      // Many models cannot be held to a schema. Then it is asked for in words; the answer is checked anyway.
      const second = await send(false);
      if (second.ok) { shapeless.add(name); response = second; }
    }
    if (!response.ok) throw new Error(refusal(response, await response.text(), model));
    type Chunk = { choices?: { message?: { content?: unknown }; delta?: { content?: unknown } }[]; usage?: { prompt_tokens?: number; completion_tokens?: number } | null };
    const text = await written(response, (c: Chunk) => ({ text: (c.choices?.[0]?.message ?? c.choices?.[0]?.delta)?.content, usage: c.usage ? { read: c.usage.prompt_tokens ?? 0, written: c.usage.completion_tokens ?? 0 } : undefined }), onUsage);
    if (text === undefined) throw new Error("The server sent a reply without message.content");
    return text;
  };
}
/** A 429 is no fault of the question. What the server says about it may be long, and is most often wrapped twice. */
function refusal(response: Response, body: string, model: string): string {
  if (response.status !== 429) return `The server answered ${response.status}: ${body.slice(0, 500)}`;
  let said = body;
  try { const e = (JSON.parse(body) as { error?: { message?: string; metadata?: { raw?: unknown } } }).error; said = typeof e?.metadata?.raw === "string" ? e.metadata.raw : e?.message ?? body; } catch { /* then as it came */ }
  return /per-day|per day|daily/i.test(said)
    ? `Today's limit for ${model} is used up (429). It starts anew tomorrow, or take another model. The server says: ${said.slice(0, 200)}`
    : `${model} is busy, or asked too often (429)${later(response.headers.get("retry-after"))}. The question was not answered, and nothing is wrong with it. The server says: ${said.slice(0, 200)}`;
}
/** Models that refused a schema once are not asked for one again. */
const shapeless = new Set<string>();
