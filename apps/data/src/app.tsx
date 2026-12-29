import { useEffect, useMemo, useRef, useState } from "react";
import { runtimes } from "virtual:verge-runtime";
import type { Lang } from "../../../messages.js";
import { loadContract } from "../../../data/check.js";
import { type Rule, proposeRules, writeContract } from "../../../data/rules.js";
import type { Table } from "../../../data/table.js";
import { type Detected, detectFormats } from "../../../data/tidy.js";
import { Line } from "./line";
import { Problems } from "./problems";
import { OpenError, type FailReason, type Source, openAddress, openFile, toTable } from "./read";
import { Results } from "./results";
import { Rules } from "./rules";
import { type SampleName, samples } from "./samples";
import { counted, fill, texts } from "./text";
import { useCheck } from "./use-check";

const firstLang = (): Lang => (/^(sr|hr|bs|me|cnr|sh)\b/i.test(navigator.language) ? "me" : "en");
const DEFAULTS: Detected = { decimal: ".", dates: "dmy", unsure: { decimal: false, dates: false } };

export function App() {
  const [lang, setLang] = useState<Lang>(firstLang);
  const t = texts[lang];
  const [source, setSource] = useState<Source | null>(null);
  const [sample, setSample] = useState<SampleName | null>(null);
  const [header, setHeader] = useState(true);
  const [sheet, setSheet] = useState(0);
  const [table, setTable] = useState<Table | null>(null);
  const [history, setHistory] = useState<Table[]>([]);
  const [formats, setFormats] = useState<Detected>(DEFAULTS);
  const [rules, setRules] = useState<Rule[]>([]);
  /** The contract as edited by hand; null while the form is in charge. */
  const [ownText, setOwnText] = useState<string | null>(null);
  const [dropRepeats, setDropRepeats] = useState(false);
  const [failed, setFailed] = useState<FailReason | null>(null);
  const [over, setOver] = useState(false);
  const picker = useRef<HTMLInputElement>(null);

  useEffect(() => { document.documentElement.lang = lang === "me" ? "sr-Latn-ME" : "en"; }, [lang]);

  /** Reads the source again and, unless the rules were written by hand, proposes new ones. */
  function show(from: Source, options: { header?: boolean; sheet?: number; sample?: SampleName | null; keepText?: boolean } = {}) {
    const next = { header: options.header ?? true, sheet: options.sheet ?? 0 };
    try {
      const read = toTable(from, next.header, next.sheet);
      const found = detectFormats(read);
      const proposed = proposeRules(read, found);
      setSource(from); setHeader(next.header); setSheet(next.sheet); setSample(options.sample ?? null);
      setTable(read); setHistory([]); setFormats(found); setFailed(null); setDropRepeats(false);
      setRules(options.sample ? samples[options.sample].adjust(proposed) : proposed);
      if (!options.keepText) setOwnText(null);
    } catch (e) { setFailed(e instanceof OpenError ? e.reason : "other"); }
  }
  const showSample = (name: SampleName, l = lang) => show({ name: samples[name].file, text: samples[name].text(l) }, { sample: name });
  useEffect(() => showSample("orders"), []); // eslint-disable-line react-hooks/exhaustive-deps

  async function open(files: Iterable<File>) {
    const all = [...files];
    const rulesFile = all.find((f) => /\.vg$/i.test(f.name));
    const data = all.find((f) => f !== rulesFile);
    const text = await rulesFile?.text();
    if (text !== undefined) setOwnText(text);
    if (!data) return;
    // Rules opened earlier stay for the next table, which is what they were saved for.
    try { show(await openFile(data), { keepText: text !== undefined || (ownText !== null && !sample) }); } catch (e) { setFailed(e instanceof OpenError ? e.reason : "other"); }
  }

  const written = useMemo(() => ownText ?? writeContract(rules, lang), [ownText, rules, lang]);
  const loaded = useMemo(() => loadContract(written, lang, runtimes[lang]), [written, lang]);
  const contract = "contract" in loaded ? loaded.contract : null;
  const { results, busy } = useCheck(table, contract, formats);

  const repeats = useMemo(() => {
    const seen = new Set<string>();
    const found = new Set<number>();
    table?.rows.forEach((r, i) => { const key = JSON.stringify(r); if (seen.has(key)) found.add(i); else seen.add(key); });
    return found;
  }, [table]);
  const skip = dropRepeats ? repeats : null;

  function change(edits: { row: number; column: number; value: unknown }[]) {
    if (!table) return;
    const rows = [...table.rows];
    for (const e of edits) rows[e.row] = rows[e.row].with(e.column, e.value);
    setHistory((h) => [...h.slice(-49), table]);
    setTable({ ...table, rows });
  }

  const totals = useMemo(() => {
    let held = 0, cleared = 0, tidied = 0;
    results?.checked.forEach((c, i) => { if (skip?.has(i)) return; if (c.problems.length > 0) held++; else cleared++; tidied += c.tidied; });
    return { held, cleared, tidied };
  }, [results, skip]);

  const hasSlashes = useMemo(() => table?.kind !== "json" && table?.rows.some((r) => r.some((c) => typeof c === "string" && /^\d{1,2}\/\d{1,2}\/\d{4}/.test(c.trim()))), [table]);
  const hasMarks = useMemo(() => table?.rows.some((r) => r.some((c) => typeof c === "string" && /^\D{0,3}\d[\d.,\s]*[.,]\d+\D{0,4}$/.test(c.trim()))), [table]);

  return (
    <div
      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false); }}
      onDrop={(e) => { e.preventDefault(); setOver(false); void open(e.dataTransfer.files); }}
      onPaste={(e) => {
        if ((e.target as HTMLElement).closest("input, textarea")) return;
        if (e.clipboardData.files.length > 0) void open(e.clipboardData.files);
        else { const text = e.clipboardData.getData("text"); if (text.trim() !== "") show({ name: "pasted", text }); }
      }}
    >
      <header className={over ? "top over" : "top"}>
        <div className="bar">
          <Logo />
          <div className="langs" role="group" aria-label="Language">
            {(["en", "me"] as const).map((l) => (
              <button key={l} aria-pressed={lang === l} lang={l === "me" ? "sr-Latn-ME" : "en"} onClick={() => { setLang(l); if (sample && history.length === 0 && ownText === null) showSample(sample, l); }}>
                {l === "en" ? "English" : "Crnogorski"}
              </button>
            ))}
          </div>
        </div>
        <div className="intro">
          <div>
            <h1>{t.title}</h1>
            <p>{t.lead}</p>
          </div>
          <div className="open">
            <button className="main" onClick={() => picker.current?.click()}>{t.choose}</button>
            <input ref={picker} id="file" type="file" hidden multiple accept=".csv,.tsv,.txt,.json,.jsonl,.ndjson,.xlsx,.xls,.vg" onChange={(e) => { void open(e.target.files ?? []); e.target.value = ""; }} />
            <p>{t.or} <strong>{t.privacy}</strong></p>
            {!window.claude && (
              <form onSubmit={(e) => {
                e.preventDefault();
                const address = String(new FormData(e.currentTarget).get("address"));
                openAddress(address).then((s) => show(s), (x: unknown) => setFailed(x instanceof OpenError ? x.reason : "other"));
              }}>
                <label htmlFor="address">{t.address}</label>
                <div><input id="address" name="address" type="url" required placeholder="https://" /><button>{t.load}</button></div>
              </form>
            )}
            <p className="examples">{t.examples} {(["orders", "flights"] as const).map((n) => <button key={n} className="link" aria-pressed={sample === n} onClick={() => showSample(n)}>{t[n]}</button>)}</p>
            {failed && <p className="failed" role="alert">{t.errors[failed]}</p>}
          </div>
        </div>
        {table && source && (
          <Line held={results && totals.held} cleared={results && totals.cleared} name={source.name} note={sample ? t.exampleNote : ""} busy={busy} t={t} lang={lang} />
        )}
      </header>

      {table && source && (
        <main>
          <section className="reading">
            {totals.tidied > 0 && <p>{fill(t.tidied, counted(totals.tidied, "cell", lang))}</p>}
            {repeats.size > 0 && <label className="check"><input type="checkbox" id="repeats" checked={dropRepeats} onChange={(e) => setDropRepeats(e.target.checked)} /> {fill(t.dropRepeats, counted(repeats.size, "row", lang))}</label>}
            <div className="settings">
              {"sheets" in source && source.sheets.length > 1 && (
                <label>{t.sheet} <select id="sheet" value={sheet} onChange={(e) => show(source, { header, sheet: Number(e.target.value) })}>{source.sheets.map((s, i) => <option key={i} value={i}>{s.name}</option>)}</select></label>
              )}
              {hasMarks && (
                <label>{t.decimal} <select id="decimal" value={formats.decimal} onChange={(e) => setFormats({ ...formats, decimal: e.target.value as "." | ",", unsure: { ...formats.unsure, decimal: false } })}>
                  <option value=",">1.250,50</option><option value=".">1,250.50</option>
                </select>{formats.unsure.decimal && <em>{t.unsure}</em>}</label>
              )}
              {hasSlashes && (
                <label>{t.dates} <select id="dates" value={formats.dates} onChange={(e) => setFormats({ ...formats, dates: e.target.value as "dmy" | "mdy", unsure: { ...formats.unsure, dates: false } })}>
                  <option value="dmy">{t.dmy}</option><option value="mdy">{t.mdy}</option>
                </select>{formats.unsure.dates && <em>{t.unsure}</em>}</label>
              )}
              {table.kind !== "json" && <label className="check"><input id="header" type="checkbox" checked={header} onChange={(e) => show(source, { header: e.target.checked, sheet })} /> {t.firstRow}</label>}
            </div>
          </section>
          {results && (
            <Problems results={results} skip={skip} t={t} lang={lang} change={change} undo={history.length > 0 ? () => { setTable(history.at(-1)!); setHistory(history.slice(0, -1)); } : null} />
          )}
          <Rules table={table} rules={rules} setRules={setRules} ownText={ownText} setOwnText={setOwnText} errors={"errors" in loaded ? loaded.errors : []} results={results} formats={formats} t={t} lang={lang} />
          {results && contract && (
            <Results results={results} skip={skip} contract={contract} written={written} rules={ownText === null ? rules : null} formats={formats} name={source.name} t={t} lang={lang} />
          )}
        </main>
      )}
      <footer><p>{t.footer}</p></footer>
    </div>
  );
}

function Logo() {
  return (
    <p className="logo">
      <svg viewBox="0 0 69 70" aria-hidden="true"><path fill="currentColor" d="M0 0H16.5L42.5 70H26ZM52 0H68.5L61.8 18H45.3ZM42.7 25H59.2L52.9 42H36.4Z" /></svg>
      <span><span className="sr">V</span>erge Data</span>
    </p>
  );
}
