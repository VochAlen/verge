<img src="assets/logo.svg" alt="" width="64">

# Verge

[Crnogorski](README.me.md)

**Paste one address, and your AI can use that API. No tool, schema or description to write.**

Then paste a completely different API. Your AI can now use both, still without a line of code, and in the same answer.

In Claude Code, with two APIs of your own:

```bash
claude mcp add --transport stdio verge -- npx -y verge-lang mcp https://api.example.com/orders https://api.other.com/v1/stock
```

Now ask in plain words. Verge finds out what each API returns, lets the AI write the requests, and checks the numbers in the answer against the data.

## A real answer

![Two real answers, one in Montenegrin and one in English, to the question: What was the strongest earthquake this week? Magnitude 5.8, 216 km southeast of Lorengau, Papua New Guinea, on 27 December 2026 at 21:29 UTC. Source: earthquake.usgs.gov](assets/example.png)

The address returned 92 earthquakes. The model, a free one, was shown the first 6; the strongest of those was 5.3, and that would have been its answer. Instead it asked Verge to work it out over all 92. Nobody wrote code for this API: Verge was given its address and one sentence about it.

## Try it

You need [Node.js](https://nodejs.org) 20 or newer.

**As a page on your computer**, with [Ollama](https://ollama.com) or any model behind an OpenAI-style address, such as OpenRouter:

```bash
npx verge-lang start
```

Nine sources that need no key are one click away: weather, sea, air, places, exchange rates, earthquakes, countries, tech news and npm. You can also paste a text, such as a contract, and ask about it.

**In Claude Code**, with the APIs that you connected on the page, also those that need a key:

```bash
claude mcp add --transport stdio verge -- npx -y verge-lang mcp
```

**In Cursor**, in `.cursor/mcp.json`:

```json
{ "mcpServers": { "verge": { "command": "npx", "args": ["-y", "verge-lang", "mcp"] } } }
```

You can also name the addresses after `mcp`, as in the first example. Then only those are used.

**In your own program:**

```ts
import { answer, connect, ollama } from "verge-lang/bridge";

const orders = await connect({ name: "orders", url: "https://api.example.com/orders" });
const reply = await answer(ollama({ model: "qwen3.5:4b" }), [orders], "How many orders are unpaid?");

reply.text;        // the answer
reply.steps;       // the requests it sent, and what came back
reply.unconfirmed; // numbers in the answer that are not in the data
```

The answer covers only what the address returns. With `?limit=20` in it, or an API that sends one page at a time, that is those 20 orders and not all of them.

## What you gain

| Without Verge | With Verge |
|---|---|
| You write a tool, a schema and a description for each API. | You paste one address that works. An OpenAPI description helps, but is not needed. |
| The second API is the same work again. | You paste a second address. |
| The model says "about 17 degrees", and you believe it or not. | Each number is looked up in what the API sent. A wrong one goes back to the model; if it stays, you are warned. |
| "It is warmer in Tivat." | It is asked to give the figures: 9.8 °C against −0.4 °C. |
| The model adds up a long list in its head. | Verge counts, adds up and finds the largest or smallest itself, over every record that came. |
| Thirty APIs in one prompt confuse a small model. | It first picks the few that fit the question, and sees only those. |
| You ask about a contract, and hope. | The passage is shown with its line. If it does not stand in the text, it is refused. |
| The model does not know, and answers anyway. | It can say that the APIs do not have it, and that counts as a good answer. |
| One order has `"seats": "3"` and one has `-4`. You find out in production. | `record 7, seats: "3" (arrived as text, not as a number)` |
| An agent with your key could also delete. | Only GET, only below the address you gave. Keys are never put in front of the model. |

It has no runtime dependencies.

## What it does not do

- **It does not write.** No orders, no changes. That is on purpose.
- **It does not prove that an answer is right.** It proves that the numbers are in the data. The model can still pick the wrong one, or have the wrong thing counted, so the data is always shown.
- **Only JSON.** For XML and GraphQL there are better tools.
- **It is not the strongest choice for a large API with a good OpenAPI description** that you also want to write to. There are MCP servers made for that.
- The model you choose sees the question, the data and the texts you paste. With Ollama on your computer, they stay there. Connect only APIs you trust: text from one could mislead a model into sending something to another.
- Keys are kept in `~/.verge/settings.json` as plain text, readable by your user only.

## More

- [Guide](docs/guide.md): data out of a text, Zod schemas from an API, cleaning tables, contracts, Next.js
- [Verge Ask](standard/README.md): a draft standard for what counts as an answer

[MIT](LICENSE) · made by Alen Vočanec in Tivat
