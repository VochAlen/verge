# Verge guide

[Crnogorski](guide.me.md) · [Back to the start](../README.md)

Everything else that Verge can do: take data out of a text, make schemas from an API or a table, clean tables, and write contracts that compile to fast checks.

## Ask about one text

Ask an AI model for data from a text, and know whether you got it.

You write down once what you want back:

```text
// What we want to know from an invoice, whoever wrote it.
ask "Read this invoice."

answer {
  seller: string from source
  number: string from source
  date: Date from source
  total: float from source where self > 0 else "the amount to pay, tax included, above zero"
  due: Option<Date> from source
  kind: string where self == "goods" || self == "service" else "goods or service"
}
```

```bash
npx verge-lang ask invoice.ask invoice.txt --model qwen3.5:2b
```

The answer is **complete**, **incomplete** or **rejected**, never "probably fine":

- What the source does not say stays empty. The model may say "I don't know" and is not pressed to guess.
- What is marked `from source` must stand in the source. If the invoice says `248,05` and the model answers `284.05`, the answer goes back.
- Every accepted value comes with its line, so that you can check it at a glance.

```text
total: 284.05 is not in the source
Rejected: the answer breaks the rules.
```

It works with [Ollama](https://ollama.com) on your own computer, with any server that has the OpenAI interface (`--url http://localhost:1234/v1`, the key in `VERGE_KEY`), and with any chat: `--show` prints the request to paste, and `--answer reply.txt` checks what came back. Add examples to the file, and `--test` counts how many your model gets right.

A model can still copy the wrong number out of the right document. Verge shows the line; where a mistake is costly, look at it.

The rules are an open standard that any program can follow: **[Verge Ask 0.1](../standard/README.md)**. To see whether it helps your model, run `node bench/ask/run.mjs --model qwen3.5:2b` in this repository: the same 20 invoices, asked in three ways.

## From an API or a table to a schema

Point it at an API or a CSV file. Get a Zod schema, and the list of what is already wrong in the data.

```bash
npx verge-lang infer https://api.example.com/orders --to zod
```

Generators usually take a sample at its word: one `"3"` among the numbers, and the type becomes `string | number`. Verge treats it as what it most likely is, a mistake, and tells you.

This is its answer for [`examples/orders.json`](../examples/orders.json), ten orders as an API might send them:

```ts
import * as z from "zod"; // version 4

export const Row = z.object({
  // Whole number, from 1041 to 1050.
  id: z.int().min(0),
  // Text, every value is different.
  customer: z.string().min(1),
  // Email address, every value is different. Missing in 1 row.
  email: z.email(),
  // Whole number, from 1 to 9. Does not fit: “-6”.
  // Sometimes arrives as text: "3". This refuses it.
  seats: z.int().min(0),
  // Text, 2 different values.
  status: z.string().min(1),
  // Date and time, from 2026-11-03 08:12 to 2026-11-08 09:18. Does not fit: “2026-11-31T08:00:00Z”.
  created: z.iso.datetime({ offset: true, local: true }),
  // Text, always “FALL”. Empty in 8 rows, which is allowed.
  coupon: z.string().min(1).nullish(),
});
export type Row = z.infer<typeof Row>;

// The whole answer. One wrong row refuses all of it.
export const Body = z.object({ count: z.int(), orders: z.array(Row) });
export type Body = z.infer<typeof Body>;
```

There is nothing to learn and nothing to keep: copy the schema into your project and close the terminal. `--to ts` writes a TypeScript type and `--to json-schema` writes JSON Schema.

To see every bad record, and save the good ones:

```text
$ npx verge-lang clean examples/orders.json
Row 4, email: Missing
Row 7, created: Must be a real date (2026-11-31T08:00:00Z)
Row 9, seats: Must be a whole number, 0 or more (-6)
```

Any API that answers in JSON will do: a bare list, a list wrapped as in `{ data: { items: [...] } }`, or a single object. `Row` describes one record and `Body` the whole answer, so `Body.parse(await response.json())` is all your code needs. Try it on a public one:

```bash
npx verge-lang infer "https://registry.npmjs.org/-/v1/search?text=schema&size=100" --to zod
```

What is rare is not reported as a mistake if it keeps coming back. A proposal is still a guess from a sample, so read it before you use it.

For an API that needs a key, pipe the answer in:

```bash
curl -H "Authorization: Bearer $TOKEN" https://api.example.com/orders | npx verge-lang infer - --to zod
```

## Keep the rules

Without `--to`, Verge writes a contract: a short `.vg` file that people can read and every tool can use.

```bash
npx verge-lang infer data/orders.csv -o data/orders.vg
npx verge-lang clean data/orders.csv data/orders.vg      # exit code 1 if a row does not fit
```

The exit code stops a build or a merge when someone adds bad data. [`examples/check-data.yml`](../examples/check-data.yml) is a ready GitHub Actions workflow.

The same contract compiles to a very fast checker with TypeScript types, for your server and your forms:

```bash
npm install --save-dev verge-lang
npx verge build data/orders.vg -o src/orders.js
```

A contract by hand looks like this:

```
schema type Booking {
  email: string where self.length >= 3
  seats: int where self >= 1 && self <= 9 else "Choose 1 to 9 seats"
  note: Option<string>
}

fn seats(input: Raw) -> int ! string {
  let b = Booking.parse(input)?   // on failure, the error goes to the caller
  b.seats
}
```

Data from outside has the type `Raw`. Writing `input.seats` before `parse` is a compile error, not a production surprise.

| Command | What it does |
|---|---|
| `verge start` | opens the go-between in the browser |
| `verge ask task.ask text [--model name]` | asks an AI model and accepts only an answer that keeps the rules |
| `verge infer data [--to zod\|ts\|json-schema]` | says what is wrong, and proposes a contract or schema |
| `verge clean data [rules.vg]` | keeps the rows that fit and lists the others |
| `verge build in.vg [-o out.js]` | writes one ES module without dependencies, and its `.d.ts` |
| `verge watch in.vg [-o out.js]` | the same, again after every change |
| `verge check in.vg` | reports errors in the contract |
| `verge json-schema in.vg` | prints JSON Schema |

`data` is a CSV or JSON file, an address, or `-` for piped input. `--lang me` switches all messages to Montenegrin. Requires Node.js 20 or newer.

## What you get

- **Mistakes in plain words.** The row, the column and the reason, not a stack trace.
- **A start without a blank page.** The rules are proposed from your own data.
- **Tidy values.** ` Ana `, `1.250,00 €` and `5.11.2026` become `Ana`, `1250` and `2026-11-05`.
- **Nothing lost in silence.** What cannot be read is shown to you, never dropped.
- **One set of rules everywhere.** The same `.vg` file checks a spreadsheet, a form in the browser, an API on the server and the answer of an AI model.
- **Privacy.** Everything runs on your computer. The web page sends your data nowhere.
- **Speed.** Millions of checks per second, see [below](#speed).

### When to use it

| Situation | Recommendation |
|---|---|
| You got an API or a CSV and need a schema for it | **Verge**, `infer --to zod` |
| Checking or cleaning a table | **Verge**, no code needed |
| Types for many languages from clean JSON | quicktype |
| One contract shared by TypeScript and other languages | **Verge**: types, checker and JSON Schema from one file |
| Rules that people outside the team should be able to read | **Verge** |
| Checking what an AI model returns | **Verge** with `verge-lang/ai`, or Zod if you already use it |
| A few schemas inside one TypeScript project | Zod or Valibot: no compile step |
| Describing a whole HTTP or gRPC API | TypeSpec |

Verge does not replace TypeScript and does not ask you to drop Zod. Its schemas implement [Standard Schema](https://standardschema.dev), so they plug into tools that accept it, such as tRPC and Hono.

## Without programming

![The web page: 9 rows wait at the line and 19 are ready to use](../assets/data-page.png)

1. Choose a file, drop it in, or paste a table.
2. Read what each column holds and what stands out.
3. Fix the rows that wait at the yellow line. The same mistake in many rows is one click.
4. Save the clean table, and the rules for next time.

To run the page on your computer you need [Node.js](https://nodejs.org) 22 or newer:

```bash
npm install
cd apps/data
npm install && npm run dev
```

The page can also be published for free on any static host; see [`apps/data`](../apps/data).

## Speed

Verge writes a checker made for each contract instead of interpreting a description at run time. An order with three items, in million checks per second:

| Library | Valid | Invalid |
|---|---|---|
| **Verge** | **27** | 0.5 |
| Zod 4.6, `z.compile()` | 25 | 0.7 |
| Zod 4.6 | 1.8 | 0.7 |
| Valibot 1.6 | 1.1 | 0.8 |

Verge and compiled Zod are about equal; the order changes from run to run. All four return a new object with only the known fields. Libraries that check the input as it is do less work: ArkType 2.2 reaches 24 and Ajv 8 reaches 8.7. Ajv is much faster on invalid data (7.8), because Verge then goes back to collect every problem with its path.

Measured with Node.js 22 on a small cloud server. Your numbers will differ, so run it yourself: `cd bench && npm install && npm start`.

`verge clean` handles a table with a million rows (52 MB) in about 6 seconds on the same server.

## Use it from TypeScript

```ts
import { Booking } from "./generated/booking.js";

const result = Booking.check(await request.json());
if (!result.ok) return Response.json({ error: result.error }, { status: 400 });

result.value.seats; // number
```

An error reads like this: `Booking: Field 'seats': Choose 1 to 9 seats`.

The text after `else` is what the user sees when the field is wrong in any way, a missing value included. Without `else`, Verge writes its own message, such as `expected int`. Problems inside a nested object or array keep their own messages.

`Booking` is also a type: `function show(b: Booking)`.

The method is `parse` in Verge and `check` in JavaScript. This is deliberate: tools that know Zod expect `parse` to throw, while Verge returns a `Result`.

Schemas, unions and tags work directly with Standard Schema tools:

```ts
t.procedure.input(Booking).query(({ input }) => input.seats);       // tRPC
app.post("/", sValidator("json", Booking), (c) => c.text("ok"));    // Hono, @hono/standard-validator
Booking["~standard"].jsonSchema.input({ target: "draft-2020-12" }); // JSON Schema
```

Validation reports every problem at once (up to 100), each with its field path.

JSON Schema includes simple `where` rules: `self >= 1`, `self.length <= 9`, and combinations with `&&`. More complex rules are enforced only by the validator.

### Texts and sums

```ts
import { answer, compute, ollama } from "verge-lang/bridge";

const reply = await answer(ollama({ model: "qwen3.5:4b" }), [], "How much is the rent?", {
  texts: [{ name: "contract", text }],
});
reply.quote; // { name, line, text }

// Without any AI: over all records that the address returns
compute(await (await fetch("https://api.example.com/orders")).json(), { op: "sum", field: "price", where: "status = paid" });
```

`op` is `count`, `sum`, `average`, `max` or `min`. A field with no number in some records is skipped there; `counted` says how many were used.

### AI models

Ask files work in code too: `import { loadTask, runTask, ollama } from "verge-lang/ask"`. For full control, with a contract and your own prompt, there is `verge-lang/ai`.

A model's answer is outside data too. `verge-lang/ai` sends the contract to the model as JSON Schema, checks the answer, and on a mistake sends the reasons back for another try:

```ts
import { ask, ollama } from "verge-lang/ai";

const model = ollama({ model: "qwen3.5:2b", think: false });
const answer = await ask(model, Delay, `Extract the delay: ${text}`, {
  verify: (d) => (text.includes(d.flight) ? undefined : "that flight is not in the message"),
});

if (answer.ok) console.log(answer.value.minutes);
```

- The texts after `else` in the contract are what the model sees, so write them as instructions.
- `verify` is for facts the contract cannot know. A valid answer can still be wrong.
- `retries` is 2 unless you change it. Network errors are thrown, not retried.
- Any model works: pass a function `({ messages, schema, signal }) => Promise<string>` instead of `ollama(...)`.

A complete example is in [`examples/ai`](../examples/ai).

### Next.js

A complete app is in [`examples/nextjs`](../examples/nextjs): a booking form and an API route that share one contract. To add Verge to your own project:

In your Next.js project run `npm install --save-dev verge-lang concurrently` and add:

```json
{
  "scripts": {
    "verge": "verge build verge/booking.vg -o generated/booking.js",
    "verge:watch": "verge watch verge/booking.vg -o generated/booking.js",
    "predev": "npm run verge",
    "prebuild": "npm run verge",
    "dev": "concurrently -k npm:verge:watch \"next dev\"",
    "build": "next build"
  }
}
```

Saving a `.vg` file now refreshes the app and its types. If the file has errors, the last working output stays in place.

## VS Code

[`editors/vscode`](../editors/vscode) has syntax colors, errors as you type and snippets. The compiler is built in. To install it from source:

```bash
cd editors/vscode
npm install && npm run package
code --install-extension verge-language.vsix
```

## The language in five minutes

```
tag FlightId = string              // not interchangeable with other strings

type Status =                      // tagged union; JSON uses "_tag"
  | Confirmed
  | Waitlisted(position: int)
  | Cancelled(reason: string, by: string)

fn label(s: Status) -> string {
  match s {                        // a missing case is a compile error
    Confirmed => "confirmed",
    Waitlisted(p) => "number " + p.toString(),
    Cancelled(c) => c.reason + " / " + c.by
  }
}

fn half(a: int) -> int ! string {  // returns Result<int, string>
  if a % 2 != 0 { return Err("odd number") }
  a / 2
}

fn quarter(a: int) -> int ! string { half(half(a)?)? }

fn double(x: int) -> int { x * 2 }
fn positives(xs: Array<int>) -> Array<int> { xs.filter(x => x > 0).map(double) }
```

Types: `int`, `float`, `string`, `bool`, `null`, `void`, `Raw`, `any`, `Array<T>`, `NonEmpty<T>`, `Map<K, V>`, `Option<T>`, `Result<T, E>` and functions.

Modules use `import { Money } from "./money"`. An entry file can gather schemas from several modules with `export { Money } from "./money"`.

Good to know:

- `7 / 2` is `3`. Use a `float` operand for a decimal result.
- Integer division by zero, an array index out of range and `.value` on an `Err` throw.
- TypeScript does not see `where` rules or the difference between `int` and `float`, so always pass outside data through `check`.

The [Montenegrin README](guide.me.md) has the full reference: built-in methods, type mapping, compiler structure and error codes.

## Not there yet

- reading Excel on the command line (the web page does it)
- rules that compare two columns, or two tables
- calling JavaScript and npm functions from Verge
- loops, `async`, generic user functions, `match` on `Option` and `Result`

**Status:** experimental. The language may change.

## Development

`npm test` type-checks the project and runs every test program twice, as generated JavaScript and through the IR interpreter. The TypeScript compiler checks the generated types. The VS Code extension has its own `npm test`.

Messages live in `messages.ts`: the English text is the key, so a message without a translation does not compile.

## License

[MIT](../LICENSE)
