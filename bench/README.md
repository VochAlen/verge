# What does Verge add?

A model that can see live data will do better than one that cannot. That is no merit of Verge. So this compares the same model, on the same questions and the same data, with and without it:

| Way | What the model gets |
|---|---|
| `data`, the control | the question, and what the right API returned, up to 24,000 letters |
| `verge` | the question, and Verge with 9 APIs, of which the right one has to be found |

The control has a head start: somebody has already picked the right address for it. A third way, `alone`, gives only the question; ask for it with `--ways data,verge,alone`.

## Run it

With the model that you have connected with `npx verge-lang start`, or one of Ollama:

```bash
npm install && npm run build
node bench/answers.mjs --short
node bench/answers.mjs --short --model qwen3.5:2b --ollama
node bench/answers.mjs --no-ai
```

The last one asks no model at all. A person wrote the recipes for it beforehand, and Verge only runs them. It shows whether the part that reads, counts and compares is right on its own. It says nothing about understanding a question, because a person has done that.

`--short` asks 10 questions, without it there are 22. It can be stopped with Ctrl+C, and the same command goes on. `--report` shows the table so far, `--lang me` asks in Montenegrin. All answers, with the right ones next to them, are in `bench/results/<model>.md`.

## What does not change during a round

A round begins with the first run, and is then frozen for all models:

- **The questions, the margins and the code.** If one letter of them changes, it refuses to go on.
- **The data.** Each answer of an API is read once and given again to every model and both ways. An address that nobody asked for before can only be read on the day that the round began.
- **"Now".** The moment that the round began, for all.
- **The model.** Temperature 0, long thinking off, and the same room for text in both ways, because Ollama would otherwise load the model again in between. An Ollama model that was updated in between is refused. A hosted model can change without telling anybody; that cannot be seen from here.

`--new` begins a new round and keeps the old one under its date. Do not begin a new one because you do not like the result.

## How it is judged

The right answer is worked out from the kept data with [separate code](questions.mjs), not with Verge's. The same program judges both ways.

| Verdict | Meaning |
|---|---|
| right | every part that was asked for is there, within the margin written next to the question |
| partly | only some parts, for example the magnitude but not the place |
| wrong | a figure or a name, and none of it right |
| rightly "cannot know" | it says so, and it is true: two of the short questions ask about next summer, or the control saw only a part of the data |
| gave up | it says so, or names no figure, although the answer could be known |

## Three abilities, measured apart

| | Question | How |
|---|---|---|
| **Execution accuracy** | Does the deterministic part work the data out right? | `--no-ai`: recipes that a person wrote beforehand |
| **Question interpretation accuracy** | Does the question lead to the right request and the right operation? | what was asked of Verge, whatever sentence came in the end |
| **End-to-end accuracy** | Is the final answer right, and more often than without Verge? | the answer, next to the control |

Run `--no-ai` in the same round, so that the first figure stands next to the others, for the same questions.

An interpretation counts as right [when what was requested gives the right answer](interpret.mjs): the right API, the right place and day, and where something has to be worked out, the right operation on the right field. It is the result of the model **together with** Verge, which names the API or leaves only sensible choices when a model gives up. So the report also says in how many questions Verge did not have to step in.

Below the three figures stands where the rest was lost: the wrong API, the wrong request, or all of it right and the last sentence wrong.

## The most important table

Two totals can hide that one question was mended and another spoiled. So each question is compared with itself:

| Outcome on the same question | |
|---|---|
| Not right without Verge, right with it | what Verge adds |
| Right without Verge, not right with it | what Verge breaks |
| Both right | the model did not need it |
| Both not right | Verge did not help |
| Both rightly "cannot know" | neither invented anything |

Rarer outcomes get a line of their own when they happen, so that the numbers add up. The names of the questions stand next to them. Below the table is how often chance alone would give such a difference (exact McNemar test). With 10 questions, 6 mended and none spoiled is about the least that is more than chance.

Where the program is not sure, such as when a right figure stands next to another one, the report says so. Those have to be read by a person.

## What it does not show

- 10 or 22 questions are few. One question more or less right can be chance.
- Without anything to read or to work out, there is nothing for Verge to add. The questions were chosen for live data that must be found, compared or counted. The sources are ones that Verge has ready.
- When the control sees only a part of a long answer, both the model and the lack of room show. The report counts such questions separately.
- Electricity is not measured. Calls, letters and seconds are.

There are no results here yet. When there are, good or bad, they will stand here with the model, the computer and the date.
