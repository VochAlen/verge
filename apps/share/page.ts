import { describe } from "../../data/changed.js";
import { type Recipe, RecipeError, type RunResult, hostsOf, packedIn, shortName } from "../../bridge/play.js";
import { tell } from "../../bridge/notice.js";
import { Blocked, live, open, plain } from "./answer.js";

declare const VERSION: string;
const T = {
  en: { lang: "Crnogorski", from: "Read just now from", at: "at", again: "Read again", busy: "Reading…", noAi: "The question was asked once with AI. Since then a recipe answers it, without AI, on the data of this moment.", more: "How it works this out", embed: "Put it on your page", copy: "Copy", copied: "Copied", run: "In a terminal", make: "Make your own", blocked: "This API does not allow other pages to read it, or it cannot be reached. In a terminal it still works:", changed: "No answer: the API has changed, and a figure could be wrong.", status: (s: string) => `The API answered with an error (${s}).`, none: "none", bad: "There is no answer in this link", badText: "It may have been cut off. Ask for the whole link.", homeTitle: "An answer that stays true", home: "Ask an API a question once, and send the answer as a link. Whoever opens it sees the answer of that moment.", try: "See an example", steps: "Reads", fields: { op: "Works out", field: "Field", where: "Only where", show: "Shows" }, ops: { value: "one value", count: "how many", list: "list", sum: "sum", average: "average", max: "largest", min: "smallest" } },
  me: { lang: "English", from: "Upravo pročitano sa", at: "u", again: "Pročitaj ponovo", busy: "Čitam…", noAi: "Pitanje je jednom postavljeno AI-ju. Od tada na njega odgovara recept, bez AI-ja, na podacima ovog trenutka.", more: "Kako dolazi do ovoga", embed: "Stavi na svoju stranicu", copy: "Kopiraj", copied: "Kopirano", run: "U terminalu", make: "Napravi svoj", blocked: "Ovaj API ne dozvoljava da ga čitaju druge stranice, ili nije dostupan. U terminalu ipak radi:", changed: "Nema odgovora: API se promijenio i broj bi mogao biti pogrešan.", status: (s: string) => `API je odgovorio greškom (${s}).`, none: "nema", bad: "U ovom linku nema odgovora", badText: "Možda je skraćen. Zatraži cijeli link.", homeTitle: "Odgovor koji ostaje tačan", home: "Pitaj API jednom i pošalji odgovor kao link. Ko god ga otvori, vidi odgovor tog trenutka.", try: "Pogledaj primjer", steps: "Čita", fields: { op: "Računa", field: "Polje", where: "Samo gdje je", show: "Prikazuje" }, ops: { value: "jednu vrijednost", count: "koliko ih je", list: "spisak", sum: "zbir", average: "prosjek", max: "najveće", min: "najmanje" } },
};
declare const EXAMPLE: string;
let lang: "en" | "me" = "en";
try { const kept = localStorage.getItem("lang"); lang = kept === "en" || kept === "me" ? kept : (/^(sr|hr|bs|cnr|sh|me)/i.test(navigator.language) ? "me" : "en"); } catch { /* storage may be off */ }
const main = document.querySelector("main")!, langButton = document.querySelector<HTMLButtonElement>("#lang")!;
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const code = (text: string) => {
  const t = T[lang], button = el("button", { type: "button", textContent: t.copy });
  button.onclick = () => void navigator.clipboard.writeText(text).then(() => { button.textContent = t.copied; setTimeout(() => { button.textContent = t.copy; }, 1500); });
  return el("div", { className: "code" }, el("pre", { textContent: text }), button);
};

/** A moment with a time zone, in the time of whoever looks. Without a zone it is somebody else's local time, and stays as it is. */
const nice = (v: unknown): string => (typeof v === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d+)?)?(Z|[+-]\d\d:\d\d)$/.test(v) && !Number.isNaN(Date.parse(v)) ? new Date(v).toLocaleString(lang === "me" ? "sr-Latn-ME" : "en-GB", { dateStyle: "long", timeStyle: "short" }) : plain(v));

let recipe: Recipe | undefined, result: RunResult | undefined, failure: unknown, busy = false, turn = 0, when = "";

function draw(): void {
  const t = T[lang];
  document.documentElement.lang = lang === "me" ? "sr-Latn-ME" : "en";
  langButton.textContent = t.lang;
  if (!recipe) {
    const home = !location.hash;
    document.title = "Verge";
    main.replaceChildren(el("h1", { textContent: home ? t.homeTitle : t.bad }), el("p", { className: "lead", textContent: home ? t.home : t.badText }), el("p", { className: "row" }, ...(EXAMPLE ? [el("a", { className: "main", href: EXAMPLE, textContent: t.try })] : []), el("a", { href: "https://github.com/VochAlen/verge", textContent: t.make })));
    return;
  }
  document.title = `${recipe.question} · Verge`;
  // Only the recipe itself. Whatever else stands in the address would be pasted into a terminal.
  const link = `${location.origin}${location.pathname.replace(/[^\w/.-]/g, "")}#r=${packedIn(location.hash)}`;
  const answer = el("div", { className: "answer" });
  answer.setAttribute("aria-live", "polite");
  if (busy && !result) answer.append(el("p", { className: "lead", textContent: t.busy }));
  if (failure) {
    answer.append(el("p", { className: "bad", textContent: failure instanceof Blocked ? t.blocked : failure instanceof RecipeError ? (failure.notice ? tell(failure.notice, lang) : t.changed) : t.status((failure as Error).message.slice(0, 80)) }));
    if (failure instanceof Blocked) answer.append(code(`npx -y verge-lang run "${link}"`));
    if (failure instanceof RecipeError && !failure.notice) answer.append(el("pre", { textContent: failure.changes.length ? describe(failure.changes, lang).join("\n") : failure.message }));
  } else if (result) {
    for (const p of result.parts) {
      if (result.parts.length > 1) answer.append(el("p", { className: "label", textContent: p.label }));
      const text = p.value === null ? t.none : nice(p.value);
      answer.append(el("p", { className: text.length > 24 ? "figure long" : "figure", textContent: text }));
      const rows = p.records ?? [], heads = [...new Set(rows.flatMap((r) => Object.keys(r)))].slice(0, 10);
      if (rows.length > 0) answer.append(el("div", { className: "scroll" }, el("table", {}, el("thead", {}, el("tr", {}, ...heads.map((h) => el("th", { textContent: shortName(h, heads) })))), el("tbody", {}, ...rows.map((r) => el("tr", {}, ...heads.map((h) => el("td", { textContent: nice(r[h]), title: plain(r[h]) }))))))));
    }
    for (const n of result.notices) if (n.level !== "info") answer.append(el("p", { className: n.level === "warning" ? "bad" : "note", textContent: tell(n, lang) }));
  }
  const again = el("button", { type: "button", className: "main", textContent: busy ? t.busy : t.again, disabled: busy });
  again.onclick = () => void read();
  const facts = recipe.parts.map((p) => el("dl", {}, ...[[t.steps, p.base + (p.path.startsWith("/") ? "" : "/") + p.path], [t.fields.op, t.ops[p.op]], [t.fields.field, p.field], [t.fields.where, p.where], [t.fields.show, p.show?.join(", ")]].flatMap(([k, v]) => (v ? [el("dt", { textContent: k }), el("dd", { textContent: v })] : []))));
  main.replaceChildren(
    el("h1", { textContent: recipe.question }), answer,
    el("p", { className: "source", textContent: `${t.from} ${hostsOf(recipe).join(", ")}${when ? ` ${t.at} ${when}` : ""}`, hidden: !result }), again,
    el("p", { className: "note", textContent: t.noAi }),
    el("details", {}, el("summary", { textContent: t.more }), ...facts),
    el("details", {}, el("summary", { textContent: t.embed }), code(`<script type="module" src="https://cdn.jsdelivr.net/npm/verge-lang@${VERSION}/docs/verge.js"></script>\n<verge-answer link="${link}"></verge-answer>`)),
    el("details", {}, el("summary", { textContent: t.run }), code(`npx -y verge-lang run "${link}"`)),
    el("p", {}, el("a", { href: "https://github.com/VochAlen/verge", textContent: t.make })),
  );
}

async function read(): Promise<void> {
  const mine = ++turn;
  busy = true; draw();
  try { const got = await live(recipe!); if (mine !== turn) return; result = got; failure = undefined; when = new Date().toLocaleTimeString(lang === "me" ? "sr-Latn-ME" : "en-GB"); }
  catch (e) { if (mine !== turn) return; failure = e; result = undefined; }
  busy = false; draw();
}
async function start(): Promise<void> {
  turn++; recipe = result = failure = undefined; when = "";
  if (location.hash) try { recipe = await open(location.hash); } catch { /* the page says so */ }
  if (recipe) await read(); else draw();
}
langButton.onclick = () => { lang = lang === "me" ? "en" : "me"; try { localStorage.setItem("lang", lang); } catch { /* storage may be off */ } draw(); };
addEventListener("hashchange", () => void start());
void start();
