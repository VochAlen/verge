# Verge in practice

[Crnogorski](examples.me.md) · [Back to the start](../README.md)

Each example is a situation, what you type, and what you get. The API is a made-up shop, but the outputs are real. Put your own address in place of `https://api.example.com/orders`.

| When | Use |
|---|---|
| [You start on an API that you do not know](#1-you-start-on-an-api-that-you-do-not-know) | Claude Code or Cursor |
| [The page shows `undefined`, and it worked yesterday](#2-it-worked-yesterday) | `changed` |
| [You want to hear about it before your users do](#3-hear-about-it-before-your-users-do) | `changed` in GitHub Actions |
| [You need types or a Zod schema](#4-types-or-a-zod-schema) | `infer` |
| [The data looks odd](#5-the-data-looks-odd) | two lines of code, no AI |
| [Two systems do not agree](#6-two-systems-do-not-agree) | Claude Code with two addresses |
| [Users ask for one more filter](#7-users-ask-for-one-more-filter) | an "Ask" field in your app |
| [The same question every day](#8-the-same-question-every-day) | `save` and `run` |
| [Somebody asks you for a figure](#9-send-an-answer-that-stays-true) | `share` |

## Install it in Claude Code

In the folder of your project:

```bash
claude mcp add --transport stdio verge -- npx -y verge-lang mcp https://api.example.com/orders
claude mcp list
```

The second line should say `verge: … Connected`. Then start `claude` and just ask. More addresses go one after another, with a space between them.

- For all your projects, add `--scope user` before `verge`. For your whole team, `--scope project`.
- If the API needs a key, connect it once on the page (`npx verge-lang start`), and leave the addresses out of the command. The key stays on your computer, and Claude does not see it.
- To take it out: `claude mcp remove verge`

## 1. You start on an API that you do not know

In Claude Code:

> Look at the orders API and write a React table for it. Which fields can be empty?

Claude sees what really comes back, and that `price` is sometimes empty, before it writes the first line:

```
orders: Array<{ id: number; item: string; price?: number | null; status: string; … }>
```

It also gets this warning, which you would otherwise find in production:

```
record 12, seats: "3" (arrived as text, not as a number)
```

## 2. It worked yesterday

Let Verge remember how the API looks, once, while everything works:

```bash
npx verge-lang changed https://api.example.com/orders
```

Later, the same command says what is different:

```
api.example.com: changes since 2026-12-29:
  ! orders[].price  gone, maybe renamed to orders[].total
    orders[].total  new field
Lines with ! can break a program. If all is well, add --accept.
```

It tells you about fields that are gone or new, a number that now comes as text, another way of writing dates, a new status, and a field that was always filled and now is not. Other values or more records are not a change. In Claude Code you can ask "Has the orders API changed?", and it uses the same memory.

Without an address, it looks at all the APIs that you connected on the page.

## 3. Hear about it before your users do

Keep what was remembered in the project, and commit the file:

```bash
npx verge-lang changed https://api.example.com/orders -o api.seen.json
```

Then let GitHub look every morning. If something can break, the job fails and GitHub sends you an email:

```yaml
# .github/workflows/api.yml
name: Has the API changed?
on:
  schedule: [{ cron: "0 5 * * *" }]
  workflow_dispatch:
jobs:
  look:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 22 }
      - run: npx -y verge-lang changed https://api.example.com/orders -o api.seen.json
        env:
          VERGE_KEY: ${{ secrets.API_KEY }} # only if the API needs one; sent as a Bearer token
```

When you have dealt with a change, run the command with `--accept` and commit the file again. It holds the names of fields and short texts that keep repeating, such as statuses. It holds no key and no address.

## 4. Types or a Zod schema

```bash
npx verge-lang infer https://api.example.com/orders --to ts
```

```ts
export interface Row {
  // Whole number, from 1 to 40.
  id: number;
  // Whole number, from 10 to 49. Missing in 1 row.
  price: number;
  // Text, one of open, paid, sent.
  status: "open" | "paid" | "sent";
  // Sometimes arrives as text: "3". This refuses it.
  seats: number;
}
```

`--to zod` gives a schema that checks the data as well. It is made from what came back now, so look through it before you rely on it.

## 5. The data looks odd

After an import, or in a test. No AI, so it is quick and free:

```ts
import { compute, warnings } from "verge-lang/bridge";

const data = await (await fetch("https://api.example.com/orders")).json();

warnings(data); // [ 'record 12, seats: "3" (arrived as text, not as a number)' ]
compute(data, { op: "sum", field: "price", where: "status = paid" }).result; // 377
```

## 6. Two systems do not agree

```bash
claude mcp add --transport stdio verge -- npx -y verge-lang mcp https://api.example.com/orders https://warehouse.example.com/v1/stock
```

> Which items were ordered, but are not in stock?

The two may name things differently: `item` in one, `sku` in the other. That is what the AI is for. Counting is left to Verge.

The same works for test and production: give both addresses and ask what is different.

## 7. Users ask for one more filter

One field, "Ask", in place of the next five filters. The whole server side is in the [README](../README.md#2-in-your-own-app). Questions it suits:

- "Which orders from last week are still not paid?"
- "Who ordered the most honey this month?"
- "Which tenders for IT equipment close by Friday?"

It is not for a screen that must open at once: an answer takes seconds. It answers from what the address returns, so give it an address that returns everything the user may ask about.

## 8. The same question every day

Connect the API and an AI once on the page (`npx verge-lang start`). Then:

```
> npx verge-lang save "How many orders are unpaid?" as unpaid
Answer: 13 orders are unpaid.
Recipe: 13
Saved in verge.recipes.json. From now on without AI: npx verge-lang run unpaid
```

Verge shows the answer of the AI next to the result of the recipe, and says so if it cannot tell whether they agree. In Claude Code, just say: "Save this question as unpaid."

- `npx verge-lang run unpaid` prints `13`, and later `10`, or `0`. Without a name it lists the recipes.
- Days move along. "This week" is always the present week, because the recipe says `{week_start}` and not a date.
- For an API with a key, `run` takes the key that you connected on the page. On a server, set `VERGE_KEY`, or in code: `run(recipes.unpaid, { keys: { orders: { as: "bearer", value: token } } })`.

When the API no longer has what the recipe rests on, there is no number, and the exit code is 1:

```
No result: the API has changed, and the recipe could be wrong.
! orders[].status  gone
Ask again to renew it: npx verge-lang save "How many orders are unpaid?" as unpaid
```

A recipe can count, list, add up, find an average, the largest or the smallest, or read one value. It cannot match the records of two APIs with each other, use the present hour, or judge. For those, ask the AI each time.

## 9. Send an answer that stays true

A figure in a message is old as soon as something changes. Send the recipe instead:

```bash
npx verge-lang share unpaid
```

- In a bug report: "It fails when this is above 100", with the link to the present figure.
- In a README, or in a chat with your team.
- In what an AI writes: a link that anybody can open and check. In Claude Code, `save_recipe` gives the link as well.

On your own page, `<verge-answer>` writes the figure as plain text, so it looks like the text around it. `every` is in seconds, at least 10. When the API cannot be read or has changed, it shows "–" and not the old figure, and it has the attribute `failed`, which CSS can use.

```html
<script type="module" src="https://cdn.jsdelivr.net/npm/verge-lang@1.23.0/docs/verge.js"></script>
<verge-answer link="https://vochalen.github.io/verge/#r=…" every="60"></verge-answer>
```

**What is in the link:** the question, the address, the names of the used fields, and for fields in the condition a short list of values that repeat, such as statuses. No key, and no answer. Whoever has the link can read this, so do not send one that nobody should see.

**An API with a key** does not work on the page. Others can run the link with their own key, once they have connected the API with `npx verge-lang start`. A link never gets a key that was not connected for that address.

**Your own page for links:** put the files `index.html` and `page.js` from `docs/` on any static host, and use `--url https://example.com/answers/`.
