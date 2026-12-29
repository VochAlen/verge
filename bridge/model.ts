import { type Model, ollama, openai } from "../ai.js";
import type { Ai } from "./settings.js";

export const modelOf = (ai: Ai): Model => (ai.kind === "ollama" ? roomy(ai) : openai({ model: ai.model, url: ai.url, key: ai.key }));

/** Ollama silently drops the beginning of what does not fit, so it is told how much room is needed. */
function roomy(ai: Ai): Model {
  return (request) => {
    const letters = request.messages.reduce((n, m) => n + m.content.length, 0);
    const room = [8192, 16_384, 32_768, 65_536].find((n) => letters / 3 + 1500 < n) ?? 131_072;
    return ollama({ model: ai.model, url: ai.url, think: false, options: { num_ctx: room } })(request);
  };
}
