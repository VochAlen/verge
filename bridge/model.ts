import { type Model, ollama, openai } from "../ai.js";
import type { Ai } from "./settings.js";

/** A model on this computer may need minutes for one answer, without a graphics card. One on the internet that takes so long is stuck. */
export const secondsFor = (ai: Ai): number => (ai.kind === "ollama" ? 600 : 120);

export const modelOf = (ai: Ai): Model => (ai.kind === "ollama" ? roomy(ai) : openai({ model: ai.model, url: ai.url, key: ai.key }));

/** In billions of parameters, from what Ollama says or from the name. */
async function sizeOf(ai: Ai): Promise<number | undefined> {
  const said = ai.kind === "ollama" ? await fetch(`${ai.url.replace(/\/$/, "")}/api/tags`, { signal: AbortSignal.timeout(2000) }).then((r) => r.json() as Promise<{ models?: { name: string; details?: { parameter_size?: string } }[] }>).then((t) => t.models?.find((m) => m.name === ai.model)?.details?.parameter_size).catch(() => undefined) : undefined;
  const m = /(\d+(?:\.\d+)?)\s*([BM])(?![a-z])/i.exec(said ?? "") ?? /(?:^|[^a-z\d.])(\d+(?:\.\d+)?)([bm])(?![a-z\d])/i.exec(ai.model);
  return m ? Number(m[1]) / (m[2].toUpperCase() === "M" ? 1000 : 1) : undefined;
}
/** A small model reads well and gets lost among tools. Where Verge has no way of its own, it gets the data instead. */
export const isSmall = async (ai: Ai): Promise<boolean> => ((await sizeOf(ai)) ?? Infinity) < 8;

/** Ollama silently drops the beginning of what does not fit, so it is told how much room is needed. */
function roomy(ai: Ai): Model {
  return (request) => {
    const letters = request.messages.reduce((n, m) => n + m.content.length, 0);
    const room = [8192, 16_384, 32_768, 65_536].find((n) => letters / 3 + 1500 < n) ?? 131_072;
    return ollama({ model: ai.model, url: ai.url, think: false, options: { num_ctx: room } })(request);
  };
}
