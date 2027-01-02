<img src="assets/logo.svg" alt="" width="64">

# Verge

[Crnogorski](README.me.md)

**AI understands. Verge verifies.**

Connect an AI, also a small one on your own computer, to a JSON API, and ask in plain words. There is no tool, schema or description to write. Verge reads the data, does the counting and comparing, and checks that the numbers in the answer are really in the data. A question that worked is remembered: the next time it is answered from new data, without AI. And where Verge cannot do something yet, [it says so](#what-it-can-do-today).

```bash
npx verge-lang start
```

That opens a page on your computer with nine ready sources, such as weather, exchange rates and earthquakes. You need [Node.js](https://nodejs.org) 20 or newer. Verge has no runtime dependencies.

## Why Verge exists

AI models are good at understanding a question. Working reliably with data is something else: they miscount records, miss a condition, take the wrong field, or give a number that looks right and stands nowhere in the source.

So the work is shared:

| Work | Who does it |
|---|---|
| Understanding the question | the AI, and a small one often can |
| Choosing the source | Verge, where the words are clear. Otherwise the AI |
| The facts | the API, as of this moment |
| Reading, filtering, counting, comparing | Verge, for [the kinds of questions below](#what-it-can-do-today) |
| Checking the numbers in the answer | Verge, [as far as that can be checked](#what-it-does-not-do) |
| The same question tomorrow | Verge, by the way it remembers, or a recipe, without AI |

**Let the AI interpret. Let ordinary software calculate. Let the data support the answer.**

## What it can do today

| | For example |
|---|---|
| **Look something up** in the nine ready sources | What will the highest temperature in Tivat be tomorrow? |
| **Several things at once** about weather, sea, air, places and countries | How warm is the sea near Budva, and will the waves get higher tomorrow? |
| **Change money, and measure distances** | How much is 250 USD in dinars? How far is Belgrade from Tivat? |
| **Count, add up, average, largest and smallest** over the records of your own API, with conditions, a span of time, or for each group | How many flights from Tivat to Belgrade were cancelled between May and August 2025? |
| **Say that there is none**, or that the data does not hold it | How much fuel did they use? |
| **Ask in Montenegrin, Serbian, Bosnian or Croatian** about data in English | Koliko je narudžbi otkazano? |

**What it cannot do yet.** Percentages of a group, medians, and tables with several figures for each country or customer. Such a question about a long list gets "I cannot do that yet" when you use a small model. A large model gets all the tools, and often finds a way, but nobody has worked out the way for it. One general way to calculate over tables is what comes next.

If a small model reads something out of the data by itself, the page says so. Then Verge has checked that the figures are there, and **not** that the right ones were chosen.

## Will it work with my API?

| | |
|---|---|
| **Yes** | It answers a GET request with JSON, without a key or with a fixed one: Bearer, a header, or in the address. |
| **Only in part** | It sends one page at a time. Then an answer covers **only what the address returned**. Verge says so when the API shows it, but not every API does. |
| **No** | Signing in through OAuth, tokens that renew themselves, GraphQL, XML, POST, or anything that writes. |

This is on purpose: only GET, only JSON, only what the address returns. Nothing can be changed or deleted by mistake.

## How an answer comes about

1. Verge reads in the words of the question what they say for sure: the source, the days, the conditions, and what has to be worked out. The AI says the rest, such as which town is meant.
2. Verge requests the data, only from the server that you gave.
3. Verge counts, adds up or compares over all records that came. Where the words are not clear, the AI decides what to work out, and Verge still does the work.
4. Each number of the answer has to stand in the data that it was made from, with its own unit. One that does not goes back to the AI. If it stays, you are warned, or you get no answer.
5. You see the answer, the addresses, the data, and what Verge worked out.

![Two real answers, one in Montenegrin and one in English, to the question: What was the strongest earthquake this week? Magnitude 5.8, 216 km southeast of Lorengau, Papua New Guinea, on 27 December 2026 at 21:29 UTC. Source: earthquake.usgs.gov](assets/example.png)

The address returned 92 earthquakes, and the model, a free one, was shown the first 6. The strongest of those was 5.3. It asked Verge to work it out over all 92, and that gave 5.8. This is one example, not proof; [the measurements are below](#how-reliable-is-it).

## Ask once, then run it without AI

On the page this happens by itself. What the AI decided for a question is remembered, and asked again, also for another day or a town that was met before, it is answered without AI, from data read at that moment. Neither the answer nor the question is stored, and one button forgets it all.

In a script, keep the way under a name:

```bash
npx verge-lang save "How many orders are unpaid?" as unpaid
npx verge-lang run unpaid
```

```
13
```

Tomorrow the same command says `10`, if three were paid. A recipe keeps the way, not the answer. Each run reads the API anew, costs nothing, and works it out the same way each time.

**And if the API changes?** Then you get the reason instead of a number, or a number with a warning:

```
0
! No record has "unpaid" in status any more. There is now: "open", "paid".
```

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

<details>
<summary><b>Every change, and what <code>run</code> does then</b></summary>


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

</details>

## Where you can use it

### 1. While you program

Claude Code or Cursor sees what your API really returns, instead of guessing the names of fields:

```bash
claude mcp add --transport stdio verge -- npx -y verge-lang mcp https://api.example.com/orders https://api.other.com/v1/stock
```

Then ask, without copying JSON into a chat: "Which orders have no price?", "Write a TypeScript type for this answer.", "Which items were ordered, but are not in stock?"

<details><summary>Cursor</summary>

In `.cursor/mcp.json`:

```json
{ "mcpServers": { "verge": { "command": "npx", "args": ["-y", "verge-lang", "mcp", "https://api.example.com/orders"] } } }
```

</details>

### 2. In your own app

Add one "Ask" field to a screen full of filters. With Next.js, this is the whole server side:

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

A question usually takes one to four calls to the model, and some take none. With `ollama({ model: "qwen3.5:4b" })` in place of `openai(...)`, the question and the data are not sent to any outside model.

A saved recipe needs no model at all:

```ts
import { run } from "verge-lang/bridge";
import recipes from "./verge.recipes.json" with { type: "json" };

const { value, notices } = await run(recipes.unpaid);
```

### 3. Send the answer as a link

```bash
npx verge-lang share unpaid
```

Whoever opens it sees the answer **of that moment**, not a copy of yours: no AI, no installation, no account. **[Open one: the strongest earthquake of the past 7 days](https://vochalen.github.io/verge/#r=rZLbbtQwEIZfJfqvXSdZARG-4aIXPECLkFitkNNMDm0Su57JbpdV3h05pexSqrKVkGzJnn_m8xx8wJYCd26EyRXuJ2JZLvjaWkl2lhNpKWEJbmyIJSEbpL2f7B0lrl40b1mSIqnsnj9Bge2WKhisstWHi3x1sfp4nWcmi0tnWfYNCj_cSDD4cn0JBW-DMMz6gN6W1MPgpcegYH0Xg64-X0GhtBwRrYhnk6ZHRz1xw7px2wUtLQxOVE5roird5jpLeRoGG_bpO_3--47oTjfkbtmNUHAeBoN9gELdUR_L8cF5CtIR68E2sc7W7WDWp4Lv7U3M9MQk3UDYKIgt-5hwTVamQPxE5meIR_Z5TCYaYQ5_DHDXRttrzf_V7wPidvUS5QMxjbKc667v4wBzBdl7WlxdeUs3UZ5nBf27hvMBfcd_ha83T4DiBFAcAcULGRTPEPrYl_9LWyZxPnGchpLC68THUZ7PFHr4R47LT3g7UKF2YYBBZYUSO1bJAprned7MPwE)**

The recipe stands in the link, so there is no server behind it. [Put the same figure on any page, and more about links](docs/examples.md#9-send-an-answer-that-stays-true)

### 4. When an API that is not yours changes

```bash
npx verge-lang changed https://api.example.com/orders
```

```
  ! orders[].price  gone, maybe renamed to orders[].total
    orders[].total  new field
```

The first run remembers, the next ones compare. It can [run every morning in GitHub Actions](docs/examples.md#3-hear-about-it-before-your-users-do) and tell you before your users do.

### 5. Without any AI

A Zod schema out of a live API, and what is wrong with its data:

```bash
npx verge-lang infer https://api.example.com/orders --to zod
```

**[Nine examples from practice](docs/examples.md)**, each with what you type and what you get.

## How reliable is it?

We ask the same model the same questions about the same data, with and without Verge, and publish what comes out, also when it is not flattering:

| What was measured | Result |
|---|---|
| Verge alone, with recipes that a person wrote, on live data, on two days | 19 of 19 right, both times |
| A large model (Nemotron 3.5 Super VL) on Verge 1.23, 9 questions | 9 of 9 right or rightly "cannot know", **with and without Verge** |
| A very small model (LFM3 1.7B) on a laptop, 24 everyday questions it was not made to fit | 14 right **with** Verge, 15 without. Wrong: 2 with, 6 without |
| The same model, 20 questions with several parts | 1 right **with** Verge, 5 without |
| The same model, 20 questions for an analyst | 0 right **with** Verge, 1 without |
| The same 20 again, now with "I cannot do that yet" built in | 0 right both ways. Wrong: 0 with, 5 without. In 18 Verge said that it cannot do it, or could not do it reliably |

The three before the last were measured on trial versions of 1.25, each with questions that nobody had seen while Verge was made, and each showed what was missing. What they asked for was then built in. On the same twenty questions with several parts, the next version had all of them right, but that proves nothing: it had been mended with them.

So this does **not** show that Verge makes a model more accurate. It shows that Verge calculates correctly once the way is right, and that it now rather says "I cannot do that yet" than something wrong. All questions, all answers and the faults we found in our own judge are published. [How it is measured, and how to run it with your own model](bench/README.md)

## Security

- **It only reads.** Every request is a GET, to the server that you connected, and nowhere else. With an OpenAPI description, only below the address that it names; if that is another server, Verge asks first when you gave a key or when it lies in your own network. With a plain address, the model may read **other addresses of the same server** too, with the key you gave. So give a key that can read only what may be read.
- **Keys** are never shown to the model, and never stand in a recipe or a link. They are in `~/.verge/settings.json` as plain text, readable only by you (Windows does not enforce that). A redirect never takes the key to another server, and an OpenAPI description that points to one needs your consent first.
- **Every question ends:** at most 8 calls to the AI and 120 seconds (600 with a model on your own computer), and sooner if it gets no further.
- **The local page** listens on `127.0.0.1` only, and refuses requests with another host name or without its token.
- **A link from a stranger** may only read public addresses. A name is looked up once, and the connection goes to exactly that address, so it cannot turn into one in your own network afterwards (SSRF, DNS rebinding).
- **Not covered by that:** recipes from a file and addresses that you connect yourself, because those are your decision. The page that opens a shared link in a browser cannot look up names, so there the browser's own rules apply.

Found something? Please report it [privately on GitHub](https://github.com/VochAlen/verge/security/advisories/new).

## What it does not do

- **It does not prove that an answer is right.** It checks that the numbers are in the data. The model can still pick the wrong one, or have the wrong thing counted. So the data is always shown.
- **A model may still count a short list itself.** What Verge worked out is marked "worked out by Verge" in the steps. If it is not marked, the model did it.
- **What was decided wrongly once can be remembered.** Verge keeps nothing that does not fit the question, but it cannot see every mistake. "Ask the AI all the same" decides anew.
- **The model you choose sees** the question, the data and the texts you paste. With Ollama on your computer, they stay there. Connect only APIs you trust: text from one could mislead a model.
- Advice, writing and reasoning still need a model that is good at them. And for a large API that you also want to write to, there are MCP servers made for that.

## More

- [Examples from practice](docs/examples.md)
- [Guide](docs/guide.md): data out of a text, Zod schemas from an API, cleaning tables, contracts, Next.js
- [What changed in each version](CHANGELOG.md)
- [Verge Ask](standard/README.md): a draft standard for what counts as an answer

[MIT](LICENSE) · made by Alen Vočanec in Tivat
