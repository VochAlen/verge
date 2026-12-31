<img src="assets/logo.svg" alt="" width="64">

# Verge

[Crnogorski](README.me.md)

**Lets an AI read your APIs. You give it an address, and you can ask about the data in plain words.**

**In short:**

1. Paste the address of any JSON API and ask. There is no tool, schema or description to write.
2. The AI only finds the way. Verge reads, counts and compares, and checks the numbers in the answer against what the API sent.
3. A question that worked can be kept as a recipe: after that it runs without AI, or opens as a link.

> **You:** Which orders have no price, and what is the largest one?\
> **Verge:** finds out what the API returns → lets the AI write the request → counts and compares over all records → checks the answer

## Will it work with my API?

| | |
|---|---|
| **Yes** | It answers a GET request with JSON, without a key or with a fixed one: Bearer, a header, or in the address. |
| **Only in part** | It sends one page at a time. Then an answer, also a count or a largest, covers **only what the address returned**, and Verge does not go on to the next page. It says so when the API shows it, but not every API does. Ask for a larger page, if the API allows it. |
| **No** | Signing in through OAuth, tokens that renew themselves, GraphQL, XML, POST, or anything that writes. |

This is on purpose: only GET, only JSON, only what the address returns. So nothing can be changed or deleted by mistake, and you can always see what an answer rests on.

## Let a small model do it

Verge is not a small AI. It is what lets a small one answer questions about live data that usually go to a large one, because the work is shared:

| Work | Who does it |
|---|---|
| Understands the question | the AI, and a small one can |
| Knows the facts | the API, up to this moment |
| Counts and checks | Verge, exactly |
| Does it again tomorrow | a recipe, without AI |

A large model also spends power on what it need not do: remembering facts, and arithmetic in its head. And what repeats costs nothing more: if a thousand people open an answer that you sent as a link, the model has worked once.

An example from an ordinary computer: asked for the strongest earthquake of the week, a model of 3 GB (`qwen3.5:2b`) refused, although the API was connected. Now Verge leaves such a model only the choices that make sense, and the same one led to the right answer: 5.8, near Lorengau. In its sentence it still got a direction wrong. The recipe, which Verge works out from the data, did not. One example is not a measurement, so there is [a test](bench/README.md) that asks the same model the same questions about the same data, with and without Verge. You can run it with your own.

It works for what an API holds and what can be read, counted or compared. Advice, writing and reasoning still need a model that is good at them.

## Where you can use it

### 1. While you program

Claude Code or Cursor sees what your API really returns, instead of guessing the names of fields. Install it in Claude Code with one command, and check with `claude mcp list`:

```bash
claude mcp add --transport stdio verge -- npx -y verge-lang mcp https://api.example.com/orders https://api.other.com/v1/stock
```

Then ask, without copying JSON into a chat:

- "Which orders have no price?"
- "Write a TypeScript type for this answer."
- "Why does the total on this page not match the API?"
- "Which items were ordered, but are not in stock?" That one needs both APIs.

It also points out records that do not fit the others: `record 7, seats: "3" (arrived as text, not as a number)`.

<details><summary>Cursor</summary>

In `.cursor/mcp.json`:

```json
{ "mcpServers": { "verge": { "command": "npx", "args": ["-y", "verge-lang", "mcp", "https://api.example.com/orders"] } } }
```

</details>

### 2. In your own app

Most apps have an API and screens full of filters. Add one "Ask" field to them. With Next.js, this is the whole server side:

```bash
npm install verge-lang
```

```ts
// app/api/ask/route.ts
import { answer, connect, openai } from "verge-lang/bridge";

const model = openai({
  url: "https://openrouter.ai/api/v1",
  model: "the-name-of-a-model",
  key: process.env.OPENROUTER_KEY,
});

export async function POST(request: Request) {
  const { question } = await request.json();
  const orders = await connect({
    name: "orders",
    url: "https://my-app.com/api/orders",
    // The signed-in user's own token, so that nobody can ask about someone else's data.
    key: { as: "bearer", value: request.headers.get("authorization")?.replace("Bearer ", "") ?? "" },
  });
  const reply = await answer(model, [orders], question);
  return Response.json({ text: reply.text, unconfirmed: reply.unconfirmed }); // numbers that are not in the data
}
```

"Which tenders for IT equipment close this week, and which is the largest?" becomes one sentence instead of five filters. A question usually takes two to four calls to the model, so an answer takes seconds. With `ollama({ model: "qwen3.5:4b" })` in place of `openai(...)`, the question and the data are not sent to any outside model.

An answer covers only what the address returns. If the API sends one page at a time, that is one page and not everything.

### 3. Ask once, then run it without AI

Most questions come back every day. Let the AI find the way once, and keep it:

```bash
npx verge-lang save "How many orders are unpaid?" as unpaid
npx verge-lang run unpaid
```

```
13
```

Tomorrow the same command says `10`, if three were paid. What is kept is the way, not the number: each run reads the API anew. It costs nothing, needs no key for a model, and works it out the same way each time. In your app:

```ts
import { run } from "verge-lang/bridge";
import recipes from "./verge.recipes.json" with { type: "json" };

const { value } = await run(recipes.unpaid);
```

The recipes are in one small file, without keys, that you can read and commit. [More about recipes](docs/examples.md#8-the-same-question-every-day)

<details>
<summary><b>What a recipe looks like</b></summary>

It is data, not code. It says what to read and what to count:

```json
{
 "version": 1,
 "question": "How many orders are unpaid this month?",
 "saved": "2026-12-29T10:00:00.000Z",
 "zone": "Europe/Podgorica",
 "parts": [
  {
   "label": "unpaid",
   "api": "shop",
   "base": "https://api.example.com",
   "path": "/orders?from={month_start}",
   "op": "count",
   "where": "status = 'unpaid'",
   "table": "",
   "fields": ["status"],
   "had": { "records": 30, "fitted": 20 },
   "seen": {
    "version": 1,
    "when": "2026-12-29T10:00:00.000Z",
    "parts": {
     "[].status": { "of": 30, "present": 30, "filled": 30, "types": { "text": 30 }, "choices": ["paid", "unpaid"] }
    }
   }
  }
 ]
}
```

`{month_start}` becomes the first day of the present month at every run. `had` is how many records there were and how many fitted, and `seen` is how the data looked when the recipe was saved; the other fields are left out here. It holds no records and no answer, but it does hold the few values that keep repeating in a field, such as `paid` and `unpaid`. Look at them before you publish the file.

</details>

#### When the API changes

| What changed | What `run` does | Exit code |
|---|---|---|
| A field that the recipe uses is gone or renamed | No number, only the reason | 1 |
| Something in the condition has another type, or dates are written in another way | No number, only the reason | 1 |
| One value was to be read, and several records fit now | No number, only the reason | 1 |
| Nothing fits, but the API says that it has more than it sent | No number, only the reason | 1 |
| The value in the condition no longer exists, such as `open` instead of `unpaid` | `0` **and a warning** that names the values there are now | 0 |
| The list used to have records, and is empty | `0` **and a warning** | 0 |
| The API has more records than it sent, or exactly a round number came, such as 100 | The number **and a warning** that it may cover only one page | 0 |
| Nothing fits, and the API does not say whether these are all | `0` or `none`, and a note that says so | 0 |
| Numbers arrive as text | The number. How many were converted stands in `notices` | 0 |
| A new field that the recipe does not use | The number, as before | 0 |
| The API does not answer, or refuses | No number, only the reason | 2 |

It looks like this:

```
0
! No record has "unpaid" in status any more. There is now: "open", "paid".
```

The number goes to stdout and everything else to stderr, so a script that reads the number gets nothing but the number. In your app, `run` throws a `RecipeError` where there is no number. Otherwise `notices` holds a list with a fixed `code` such as `VERGE-DATA-PARTIAL`, and `parts[0].completeness.status` is `complete`, `partial` or `unknown`. `unknown` is common, because most APIs do not say.

### 4. Send the answer as a link

```bash
npx verge-lang share unpaid
```

Whoever opens the link sees the answer **of that moment**, not a copy of yours: no AI, no installation, no account. **[Open one: the strongest earthquake of the past 7 days](https://vochalen.github.io/verge/#r=rZLbbtQwEIZfJfqvXSdZARG-4aIXPECLkFitkNNMDm0Su57JbpdV3h05pexSqrKVkGzJnn_m8xx8wJYCd26EyRXuJ2JZLvjaWkl2lhNpKWEJbmyIJSEbpL2f7B0lrl40b1mSIqnsnj9Bge2WKhisstWHi3x1sfp4nWcmi0tnWfYNCj_cSDD4cn0JBW-DMMz6gN6W1MPgpcegYH0Xg64-X0GhtBwRrYhnk6ZHRz1xw7px2wUtLQxOVE5roird5jpLeRoGG_bpO_3--47oTjfkbtmNUHAeBoN9gELdUR_L8cF5CtIR68E2sc7W7WDWp4Lv7U3M9MQk3UDYKIgt-5hwTVamQPxE5meIR_Z5TCYaYQ5_DHDXRttrzf_V7wPidvUS5QMxjbKc667v4wBzBdl7WlxdeUs3UZ5nBf27hvMBfcd_ha83T4DiBFAcAcULGRTPEPrYl_9LWyZxPnGchpLC68THUZ7PFHr4R47LT3g7UKF2YYBBZYUSO1bJAprned7MPwE)**

The whole recipe stands in the link, so there is no server behind it. It is data and not code: it can only read one address and count. Put the same figure on any page, always fresh:

```html
<script type="module" src="https://cdn.jsdelivr.net/npm/verge-lang@1.24.0/docs/verge.js"></script>
<verge-answer link="https://vochalen.github.io/verge/#r=…" every="60"></verge-answer>
```

Verge does not make a link for an address in your own network or one with a key in it. Some APIs do not let other pages read them; the link then works with `npx verge-lang run "<link>"`. [More about links](docs/examples.md#9-send-an-answer-that-stays-true)

### 5. Without programming

```bash
npx verge-lang start
```

This opens a page on your computer, where you connect APIs and ask. Nine sources that need no key are one click away: weather, sea, air, places, exchange rates, earthquakes, countries, tech news and npm. You can also paste a text, such as a contract, and ask about it. It works with [Ollama](https://ollama.com), or any model behind an OpenAI-style address, such as OpenRouter.

APIs that you connect here, also those that need a key, are there in your editor too: use `verge-lang mcp` without addresses.

### 6. When an API that is not yours changes

Run this once while everything works, and again when something does not:

```bash
npx verge-lang changed https://api.example.com/orders
```

```
  ! orders[].price  gone, maybe renamed to orders[].total
    orders[].total  new field
```

Lines with `!` can break a program, and make the command fail. So it can also [run every morning in GitHub Actions](docs/examples.md#3-hear-about-it-before-your-users-do) and tell you before your users do.

### 7. Without any AI

A schema out of a live API, and what is wrong with its data:

```bash
npx verge-lang infer https://api.example.com/orders --to zod
```

**[Nine examples from practice](docs/examples.md)**, each with what you type and what you get.

You need [Node.js](https://nodejs.org) 20 or newer. Verge has no runtime dependencies.

## A real answer

![Two real answers, one in Montenegrin and one in English, to the question: What was the strongest earthquake this week? Magnitude 5.8, 216 km southeast of Lorengau, Papua New Guinea, on 27 December 2026 at 21:29 UTC. Source: earthquake.usgs.gov](assets/example.png)

The address returned 92 earthquakes. The model, a free one, was shown the first 6; the strongest of those was 5.3, and that would have been its answer. Instead it asked Verge to work it out over all 92. Nobody wrote code for this API: Verge was given its address and one sentence about it.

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
| The same question costs a call to the model every day. | It is asked once. After that, the recipe runs without AI. |
| The model does not know, and answers anyway. | It can say that the APIs do not have it, and that counts as a good answer. |
| One order has `"seats": "3"` and one has `-4`. You find out in production. | `record 7, seats: "3" (arrived as text, not as a number)` |
| An agent with your key could also delete. | Only GET, only below the address you gave. Keys are never put in front of the model. |

## Security

**What Verge does**

- **It only reads.** Every request to an API is a GET, and it stays below the address that you connected. The model cannot send it anywhere else.
- **Redirects:** followed at most three times, and only on the same origin. To another one it stops, says where it was sent, and the key does not go along.
- **Keys** are never shown to the model, and are never in a recipe or a link. They are in `~/.verge/settings.json` as plain text.
- **A link from a stranger** is data and not code. Each part of it is checked, `run` prints which host it reads, and it gets a key only if you connected that same address yourself.
- **The local page** listens on `127.0.0.1` only. It refuses requests with another host name, which is what DNS rebinding needs, and those without its token.
- An answer over 5 MB or slower than 20 seconds is cut off.
- **A question ends.** At most 8 calls to the AI and 120 seconds (600 with a model on your own computer), and sooner if three turns bring nothing new. Then Verge says so, and does not go on spending.

- **An OpenAPI description** may send requests to another server. With a key, Verge then asks you first, and sends nothing until you agree.

**What it does not do yet**

- **There is no SSRF protection for outgoing requests.** Verge reads the address that it is given, also `localhost` and your own network, because your own APIs are often there. `share` refuses to make a link to such an address, but **`run` does not refuse one that somebody else made**. It says where it reads, and does not wait for your consent.
- **It does not protect outgoing requests from DNS rebinding:** a name that looks public may lead into your network.

So do not run links from strangers on a server, or on a machine that reaches things which others should not. On such a machine, let a firewall limit where Verge can go.

Found something? Please report it [privately on GitHub](https://github.com/VochAlen/verge/security/advisories/new), or open an issue without the details.

## What else it does not do

- **It does not prove that an answer is right.** It proves that the numbers are in the data. The model can still pick the wrong one, or have the wrong thing counted, so the data is always shown.
- **It is not the strongest choice for a large API with a good OpenAPI description** that you also want to write to. There are MCP servers made for that.
- The model you choose sees the question, the data and the texts you paste. With Ollama on your computer, they stay there. Connect only APIs you trust: text from one could mislead a model into sending something to another.

## More

- [Examples from practice](docs/examples.md)
- [Guide](docs/guide.md): data out of a text, Zod schemas from an API, cleaning tables, contracts, Next.js
- [Verge Ask](standard/README.md): a draft standard for what counts as an answer

[MIT](LICENSE) · made by Alen Vočanec in Tivat
