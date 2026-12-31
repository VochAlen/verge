# Changelog

## 1.24.0

Against errors that nobody would have seen. Begun by Alen Vočanec as a trial of his own.

**Results say what they rest on**
- Each result says whether the API sent all its records: `complete`, `partial` or `unknown`. If only a part came, there is a warning; if nothing fits in that part, there is no number.
- All remarks have one form: `notices`, with a fixed `code`, a level, and one sentence in English or Montenegrin. The command writes them to stderr, so stdout holds the number and nothing else.
- Numbers that arrive as text are still read as numbers. How many is written down.

**No number instead of a wrong one**
- A value in the condition that no longer exists (`open` instead of `unpaid`) is noticed, however few records there were.
- A change of type in the condition stops the recipe. Before, text that became a number gave `0`.
- `value` needs exactly one record, at every run and not only when it is saved. Before, the first of several was taken.
- A list that used to have records and is empty now, and a record whose field is empty, are said.

**It knows when to stop**
- A question ends after 8 calls to the model, after 120 seconds (600 with a model on your own computer), or when three turns in a row bring nothing new. It then says which of these it was. In code: `most`, `seconds`, and `notice` in the reply.
- An address that was read already is not fetched again for the same question.
- Nothing is tried again on its own after a 429.

**Keys**
- When an OpenAPI description sends requests to another server, a key goes there only after you agree. In code: `connect({ ..., trust: "https://api.example.com" })`.

**Less work for the model**
- Verge picks the API itself when the words of the question are clear, and no longer sends a long list again once it was computed.
- Answers are read while they are written. A small model that ends its JSON with blanks is understood, and reading stops at once.
- An answer that cannot be read is no longer sent back whole.

**For programs that use `verge-lang/bridge`**
- `RunResult` has `notices`; `warnings` stays as it was. New: `tell`, `completeness`, `OtherServer`, and `onUsage` for `ollama` and `openai`. Both now ask for the answer as a stream.
- A number that a condition compares, and that now comes as text, was a warning and is now a `RecipeError`.

Not yet, planned for 1.24.1: protection against links from strangers that read your own network (SSRF and DNS rebinding), and clearer messages for 429, XML and GraphQL. Until then do not run such links on a server.
