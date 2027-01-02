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

## The second set

`--set 2` asks ten questions that somebody else wrote: a programmer who took no part in making Verge, though he knew what it is for. Of his 65 questions ten were drawn by lot, one or two from each group, and none was exchanged afterwards. The group with many pages is not in it, because those questions alone need more requests than a free model allows in a day. Orders and flights are [made by a fixed rule](fixtures2.mjs), so everybody gets the same. Verge has no way to group records or to subtract one time from another, so two of the ten are beyond it today, and that counts against it.

```bash
node bench/answers.mjs --set 2 --no-ai
node bench/answers.mjs --set 2
```

If a daily limit is reached, the same command goes on the next day.

## The third set

`--set 3` is the one that counts for version 1.25.0. Verge was improved with the answers to the first and the second set in front of us, so a good result there proves little. The third set holds all everyday questions and all questions about orders and flights of the same author that had not been used: 26, of which two were left out beforehand, because one asks for something that none of the sources holds (a capital), and one names no place. The part of Verge that answers was frozen before, and has this fingerprint:

```bash
find bridge ai.ts data -name "*.ts" | sort | xargs sha256sum | sha256sum
# 9e52229ab6aeb81593372c1564854fb38caf7cdb88c30205a041a29861fa496a
```

```bash
node bench/answers.mjs --set 3 --lang en --model lfm3:1.7b --ollama
```

## The fourth set

`--set 4` was written for the version that is published as 1.25.0. The third set showed what was missing, and Verge was mended with it in front of us, so it proves no more. These twenty questions, ten in Montenegrin and ten in English, were written by somebody from a list of subjects and of what the fixed data holds, without having seen how Verge was made to answer. The answering part was frozen first (1.25.0-proba.10):

```bash
find bridge ai.ts data -name "*.ts" | sort | xargs sha256sum | sha256sum
# dcfe3021e36fb16a383186aed139691fd173c4fe2d70eb0fb9cc094f459f9cd6
```

They are harder than all before: most ask for two or more things at once. For three of them (K05, K16, K18) there is nothing to find, and for three (K10, K19, K20) the data does not hold the answer. Every answer is read by a person. Nothing that is remembered from earlier questions is used.

```bash
node bench/answers.mjs --set 4 --model lfm3:1.7b --ollama
```

## The fifth set

`--set 5`: twenty new questions, in the same way, after Verge had been mended with the fourth set in front of us. The answering part was frozen first (1.25.0-proba.11):

```bash
find bridge ai.ts data -name "*.ts" | sort | xargs sha256sum | sha256sum
# 35fd7185da2fe7f08a896550f68a1b7998b005f454b8c2538185b80589d2d097
```

They are much harder again, and not what people ask every day: rates of cancellation, medians, differences of averages, tables by country and currency. None was exchanged for that. Two of them had been marked as not answerable, and are (L10, L15); that was settled before the measurement.

```bash
node bench/answers.mjs --set 5 --model lfm3:1.7b --ollama
```

If a source answers slowly or now and then, as the World Bank did on those days, `bench/patient.mjs` with the same options reads what is missing and goes on.

Everything that the model and Verge answered in the third, fourth and fifth set stands in [rounds](rounds), as the program wrote it down. Where a person judged differently, it says so here.

## Results so far

**The fifth set again, 2 January 2027, Verge 1.25.0-proba.12, LFM3 1.7B (Q4, without thinking) in Ollama on a laptop.** Not an unseen set any more. It was to show one thing only: whether the new floor for small models keeps Verge from making things worse. No way was added for these questions.

| | Right | Partly | Wrong | Rightly "cannot know" | No answer, or "I cannot do that yet" | Seconds | Tokens read and written |
|---|---|---|---|---|---|---|---|
| Without Verge | 0 of 20 | 5 | 5 | 1 | 9 | 974 | 147,086 |
| With Verge | 0 of 20 | 1 | 0 | 1 | 18 | 238 | 12,566 |

Read by a person. The program had counted 3 right for the control: in L02 the waves at Bar are missing and the place with the highest waves is called the calmest; in L04 a product is wrong (1,525 and not 1,531 EUR), and with it the total; L11 never came to an answer. It had called the percentages that the control made up in L09 "rightly cannot know". And it had called "I cannot do that yet" wrong in three places, because the number of records stands in that sentence; that is mended now.

- **Nothing wrong came through,** where the version before had 5 wrong answers, and the control had 5 now.
- **Nothing right came either.** These questions ask for calculations over tables that Verge does not do yet. It says so, in a quarter of the time.
- **The floor is strict.** In L06 and L07 the model had read at least most of the figures rightly, and its text was turned down all the same. In the first 600 letters that were kept, nothing is wrong.
- In 14 of the 20 the control saw only the first 24,000 letters of the data.
- A first try on 1 January stopped after five questions, because the World Bank did not answer. There one wrong answer came through the floor: 60 at 18:00 for the worst air in Podgorica, where it was 68 at 19:00. Both figures stand in the data, and that is all that Verge can check there.

After this measurement one thing was mended before 1.25.0 was published: a town that the model calls by its English name (Belgrade for "Beograd") is found in the question.


**The fifth set, 1 January 2027, Verge 1.25.0-proba.11, LFM3 1.7B (Q4, without thinking) in Ollama on a laptop.** Work for an analyst, and Verge failed at it.

| | Right | Partly | Wrong | Rightly "cannot know" | No answer | Seconds | Tokens read |
|---|---|---|---|---|---|---|---|
| Without Verge | 1 of 20 | 4 | 4 | 5 | 6 | 1,216 | 135,824 |
| With Verge | 0 of 20 | 2 | 5 | 0 | 13 | 1,484 | 248,686 |

Read by a person. The program had counted 5 and 1; long texts that never came to an answer were counted as none, and so were figures without the choice that was asked for. We had expected 2 to 4 right with Verge. That was wrong again.

An hour before, the same Verge had all twenty of the fourth set right. It had been mended with them. What that shows is not how good it is, but how little such a result means. Where Verge has no way of its own, the model has to work with a menu of actions, and a model of this size does worse with it than with the plain data.


**The fourth set, 1 January 2027, Verge 1.25.0-proba.10, LFM3 1.7B (Q4, without thinking) in Ollama on a laptop.** Here Verge made this model worse.

| | Right | Partly | Wrong | Rightly "cannot know" | No answer | Seconds | Tokens read |
|---|---|---|---|---|---|---|---|
| Without Verge | 5 of 20 | 3 | 2 | 5 | 5 | 627 | 95,821 |
| With Verge | 1 of 20 | 5 | 6 | 2 | 6 | 1,226 | 181,715 |

Read by a person. The program had counted 5 and 2. Corrected against Verge: "0 earthquakes" was right only by chance, because it was counted for January 2026 (K05); and "the API does not allow to filter" is no answer where the right one is that there is no such flight (K16). Five long texts of the control that never came to an answer, or stopped in the middle, are counted as no answer. We had written down beforehand that we expected 5 to 7 right with Verge and as many without. That was wrong.

Most of these questions ask for several things, or for a span such as "between January and October 2025". Verge has a short way only for one thing at a time, and leaves the rest to the model, which a model of this size does not manage. Two figures that stood nowhere (26 °C for the sea at Tivat, 0% for rain in Podgorica) passed the check. Once (K15) the model had the right product, and Verge turned it down, because it does not stand in the data.

The control has somebody who picked the right address for it. With Verge, the address has to be found.

Since then Verge was mended with these twenty questions in front of us. They prove nothing any more, and the next version needs new ones.


**The third set, 1 January 2027, Verge 1.25.0-proba.3, LFM3 1.7B (Q4, without thinking) in Ollama on a laptop.** This is the one that Verge was not made to fit.

| | Right | Partly | Wrong | Rightly "cannot know" | No answer |
|---|---|---|---|---|---|
| Without Verge | 15 of 24 | 1 | 6 | 2 | 0 |
| With Verge | 14 of 24 | 1 | 2 | 0 | 7 |
| Verge alone, recipes by a person | 19 of 19 | | | | |

The program counted 16 and 15. Read by a person, three judgements were corrected, one against Verge and two against the control: for "the temperature in Tokyo" Verge gave the highest and lowest of the day and not the present one; the control gave 33.5 km for Podgorica to Tivat, and was taken as right because of a coordinate in the same sentence; and it said that no flight was cancelled, which is wrong and not "cannot know".

- **Verge did not make this model more accurate.** It mended two questions (orders in January, the sum of delivered orders) and lost three.
- **Where the words made the way clear,** in 13 of the 24, it was right in 12 and the control in 13. It took a third of the text (17,000 letters, not 54,000) and about half of the time (67 seconds, not 123).
- **Where they did not,** in the other 11, both were right in 2, and Verge took more than twice the text and nearly twice the time (799 seconds, not 421). There the control gets the right data into its hands, and with Verge the model has to find it.
- The prediction, written down before: 14 with Verge, 15 without.

| Round | Model | Questions | Without Verge | With Verge |
|---|---|---|---|---|
| 30 December 2026, 1.23.0 | none, recipes by a person, in Montenegrin | 19 | | 19 right |
| 31 December 2026, 1.23.0 | none, recipes by a person, in English | 19 | | 19 right |
| 30 December 2026, 1.23.0 | Nemotron 3.5 Super VL, free, on OpenRouter | 9 of 10, then the daily limit | 7 right, 2 rightly "cannot know" | 8 right, 1 rightly "cannot know" |
| 31 December 2026, 1.23.0 | LFM3 1.7B, free, on OpenRouter | 1 of 10, then stopped | 1 right | no answer |

What that says:

- **Verge did not make the large model more accurate.** It mended none and spoiled none. In one question the list was too long for the control, which said so honestly, and Verge counted it.
- **It cost more:** on the same nine questions 39 calls instead of 9, 200,000 letters instead of 74,000, and 277 seconds instead of 128. Version 1.24.0 needs fewer. A recipe needs none at all.
- **The small model showed a fault in Verge.** It named the right API and the right address, and then sent blanks in place of the closing bracket. Verge 1.23.0 did not understand that and sent the blanks back to it, 13 times, 1.7 million letters. 1.24.0 reads such an answer. One question says nothing about what Verge does for small models; that round will be repeated.
