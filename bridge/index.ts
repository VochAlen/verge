/** `verge-lang/bridge`: plain questions to any AI model and any API, for programs. */
export { type Api, type NewApi, OtherServer, connect } from "./api.js";
export { type Change, type Seen, compare, describe, remember } from "../data/changed.js";
export { type Computed, type Op, type Question, compute } from "./compute.js";
export { type AnswerOptions, type Reply, type Step, type Text, type Turn, answer } from "./run.js";
export { type Keys, type PartResult, type Recipe, type Part, RecipeError, type RunOptions, type RunResult, type Saved, run, save, show } from "./recipe.js";
export { fromLink, toLink } from "./link.js";
export { OwnNetwork } from "./address.js";
export { Memory } from "./memory.js";
export { createMcp, serveMcp } from "./mcp.js";
export { warnings } from "./warn.js";
export { type Code, type Notice, tell } from "./notice.js";
export { type Completeness, completeness } from "./whole.js";
export { startServer } from "./server.js";
export { type Message, type Model, ollama, openai } from "../ai.js";
