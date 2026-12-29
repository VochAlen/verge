# Verge Data

A web page that finds and helps fix what is wrong in a table. It reads CSV, Excel (`.xlsx`) and JSON, in English and Montenegrin.

```bash
# in the repository root, once
npm install

cd apps/data
npm install
npm run dev
```

`npm run build` writes a static site to `dist/`. Any web host can serve it, and `.github/workflows/pages.yml` publishes it to GitHub Pages. `npm run build -- --mode single` writes one HTML file to `dist-single/`.

## How it works

1. **Read.** The delimiter, text encoding, and decimal and date style are recognised. If the data does not settle one of them, the page says so.
2. **Propose.** Each column gets a type and rules that most values follow. A value that most rows do not share is treated as a mistake.
3. **Tidy.** Spaces, `1.250,00 €`, `5.11.2026` and `da` become plain text, numbers, ISO dates and booleans. What cannot be read is never dropped; it is held for you to fix.
4. **Check.** The rules are a Verge contract, run by the same compiler as everywhere else.
5. **Take away.** Clean rows, the list of problems, the contract, a JavaScript checker and JSON Schema.

The data never leaves the browser. Loading from an address is a request from the browser to that address.

## Limits

One table at a time. No joins, charts or formulas. The old `.xls` format is not supported.

The reading, tidying and proposing live in [`../../data`](../../data) and do not depend on the page.
