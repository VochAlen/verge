# Is a small model enough?

20 questions about live data: earthquakes, weather, the sea, exchange rates, countries, air. Each is asked in three ways, of the same model:

| Way | What the model gets |
|---|---|
| `alone` | the question |
| `data` | the question, and the first 8000 letters of what the right API returns. This is how it is usually done by hand. |
| `verge` | the question, and Verge with 9 APIs, of which the right one has to be found |

Run it with the model that you have connected with `npx verge-lang start`, or name one of Ollama:

```bash
npm install && npm run build
node bench/answers.mjs --model qwen3.5:2b
```

On an ordinary computer without a graphics card this can take an hour or more. It can be stopped with Ctrl+C, and the same command goes on from there, also on another day. `--report` shows the table so far, `--lang me` asks in Montenegrin, and `--only quake-max,usd` asks a few.

## How it is judged

The right answer is worked out from the API with [separate code](questions.mjs), not with Verge's, just before the question is asked. An answer is right when it names that figure, within a margin that is written next to each question: a place has no single coordinate, and a rate is rounded. An answer without any figure is counted apart from a wrong one, because "I do not know" is better than an invented number.

## What it does not show

- `alone` cannot know live data. It is there to show how often a model invents a figure instead of saying so.
- All sources are ones that Verge has ready, and all questions ask for one figure. With your own APIs it can be better or worse.
- An answer that names several figures is right if one of them is. All answers are saved in `results/`, so that you can read them.
- Electricity is not measured. The table shows calls, letters and seconds.

There are no results here yet. When there are, they will stand here with the model, the computer and the date.
