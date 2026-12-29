import { ask, ollama } from "verge-lang/ai";
import { Delay } from "./delay.js";

const text = process.argv[2] ?? "Let JU682 za Beograd kasni oko 40 minuta zbog magle.";
const model = ollama({ model: process.env.MODEL ?? "qwen3.5:2b", url: process.env.OLLAMA_URL, think: false });

const squash = (s) => s.replace(/\s/g, "").toUpperCase();

const answer = await ask(model, Delay, `Extract the delay from this message. Use null for an unknown reason.\n\n${text}`, {
  // The contract knows what a flight number looks like. Only the message says which one it is.
  verify: ({ flight }) => (squash(text).includes(squash(flight)) ? undefined : `flight ${flight} does not appear in the message`),
});

if (answer.ok) console.log(answer.value, `(attempts: ${answer.attempts})`);
else {
  console.error(`No valid answer after ${answer.attempts} attempts:\n${answer.error}\n\nLast answer: ${answer.text.slice(0, 300)}`);
  process.exitCode = 1;
}
