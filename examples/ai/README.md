# Verge + a local AI model

Turns a free-text message into checked data with [Ollama](https://ollama.com). Everything runs on your computer.

```bash
# in the repository root
npm install && npm run build
node dist/cli.js build examples/ai/delay.vg

ollama pull qwen3.5:2b
node examples/ai/extract.mjs "Let JU682 za Beograd kasni oko 40 minuta zbog magle."
```

Use another model with `MODEL=name` and another address with `OLLAMA_URL=http://host:11434`.

## What happens

1. `delay.vg` becomes JSON Schema, which tells the model what to answer.
2. The answer is checked against all the rules, including those that JSON Schema cannot express.
3. `verify` checks that the flight really appears in the message.
4. If something is wrong, the model gets the reasons and tries again, at most twice.

The model can still misread the number of minutes. If a wrong value matters, compare it with a source you trust in `verify`.
