import type { Lang } from "../../../messages.js";
import type { Kind } from "../../../data/rules.js";
import type { Problem } from "../../../data/check.js";

const en = {
  title: "Find what is wrong in your data",
  lead: "Drop in a table. Rows that break a rule wait at the line until you fix them. The rest are ready to use.",
  choose: "Choose a file", or: "CSV, Excel or JSON. You can also drop it here or paste a table.",
  privacy: "Your data stays in this browser.",
  address: "Or load from an address", load: "Load",
  examples: "Examples:", orders: "Registrations", flights: "Flights", exampleNote: "Example data, made up for this page.",
  held: "held at the line", cleared: "ready to use", eachBlock: "Each block is {0}.", working: "Checking…",
  tidied: "{0} tidied: extra spaces, numbers and dates.",
  dropRepeats: "Leave out exact repeats ({0})",
  reading: "How the file writes", decimal: "Decimal mark", dates: "Dates with slashes", dmy: "day/month/year", mdy: "month/day/year", firstRow: "First row has the names", sheet: "Sheet",
  unsure: "The data does not show which one is right. Check this.",
  problems: "Rows to fix", noProblems: "No rows are waiting. Everything fits the rules.", all: "All", row: "Row", more: "Show more",
  same: "{0} with “{1}” in this column.", changeAll: "Change them too", undo: "Undo last fix", noColumn: "This column is not in the file. Add it to the file or remove the field from the rules.",
  rules: "Rules", rulesLead: "This is what your data looks like. Values that most rows do not share are treated as mistakes. If they are not, change the rule.",
  column: "Column", type: "Type", required: "Required", edit: "Limits", close: "Done", smallest: "Smallest", largest: "Largest", first: "First date", last: "Last date",
  choices: "Allowed texts, one per line. Empty means any.", message: "Message for people who get it wrong", keep: "Keep this column", dropped: "Left out",
  onlyRange: "Allow only {0} to {1}", asText: "Edit as text", asForm: "Back to the form", asFormNote: "Going back discards the changes made here.", contract: "Contract", contractError: "Line {0}: {1}",
  result: "Clean data", resultLead: "First rows of the result.", takeAway: "Take it with you",
  csv: "Clean rows (CSV)", json: "Clean rows (JSON)", report: "List of problems (CSV)", vg: "Rules (.vg)", zod: "Zod schema", ts: "TypeScript type", js: "Checker (JavaScript)", schema: "JSON Schema",
  vgNote: "Drop the .vg file here with next month's table, and the same rules apply.",
  copied: "Copied {0}. This page cannot save files here.", saveFailed: "The file was not saved.", passed: "Row {0} now passes.", stillWrong: "Row {0} still has a problem.",
  errors: {
    empty: "This file has no rows.", json: "This file looks like JSON, but it is damaged.", noRecords: "There is no list of records in this JSON.",
    xls: "The old .xls format cannot be read. Save it as .xlsx in Excel and try again.", excel: "This Excel file could not be read. Save it again in Excel, or export it as CSV.",
    address: "The address could not be read. Many sites block other pages. Open the address, save the data as a file and drop it here.", other: "This file could not be read.",
  },
  kinds: { string: "Text", int: "Whole number", float: "Number", bool: "Yes or no", Date: "Date", DateTime: "Date and time", email: "Email", nested: "Nested data" } satisfies Record<Kind, string>,
  wrong: { missing: "Missing", int: "Not a whole number", float: "Not a number", bool: "Not yes or no", date: "Not a real date", string: "Not text" } as Record<string, string>,
  footer: "Built with Verge, a contract language for TypeScript projects.",
};

const me: typeof en = {
  title: "Nađi šta ne valja u podacima",
  lead: "Ubaci tabelu. Redovi koji krše pravilo čekaju na liniji dok ih ne ispraviš. Ostali su spremni za upotrebu.",
  choose: "Izaberi fajl", or: "CSV, Excel ili JSON. Možeš ga i prevući ovdje ili zalijepiti tabelu.",
  privacy: "Podaci ostaju u ovom pregledaču.",
  address: "Ili učitaj sa adrese", load: "Učitaj",
  examples: "Primjeri:", orders: "Prijave", flights: "Letovi", exampleNote: "Podaci za primjer, izmišljeni za ovu stranicu.",
  held: "čeka na liniji", cleared: "spremno", eachBlock: "Svaki kvadrat je {0}.", working: "Provjeravam…",
  tidied: "Sređeno: {0} (suvišni razmaci, brojevi i datumi).",
  dropRepeats: "Izostavi redove koji se potpuno ponavljaju ({0})",
  reading: "Kako fajl zapisuje", decimal: "Decimalni znak", dates: "Datumi sa kosom crtom", dmy: "dan/mjesec/godina", mdy: "mjesec/dan/godina", firstRow: "Prvi red su nazivi", sheet: "List",
  unsure: "Iz podataka se ne vidi šta je tačno. Provjeri ovo.",
  problems: "Redovi za ispravku", noProblems: "Nijedan red ne čeka. Sve odgovara pravilima.", all: "Sve", row: "Red", more: "Prikaži još",
  same: "Još {0} sa „{1}” u ovoj koloni.", changeAll: "Promijeni i njih", undo: "Poništi ispravku", noColumn: "Ove kolone nema u fajlu. Dodaj je u fajl ili ukloni polje iz pravila.",
  rules: "Pravila", rulesLead: "Ovako izgledaju tvoji podaci. Vrijednosti koje odudaraju od većine smatraju se greškom. Ako nisu, promijeni pravilo.",
  column: "Kolona", type: "Tip", required: "Obavezno", edit: "Granice", close: "Gotovo", smallest: "Najmanje", largest: "Najviše", first: "Prvi datum", last: "Posljednji datum",
  choices: "Dozvoljeni tekstovi, po jedan u redu. Prazno znači bilo koji.", message: "Poruka za onoga ko pogriješi", keep: "Zadrži ovu kolonu", dropped: "Izostavljeno",
  onlyRange: "Dozvoli samo od {0} do {1}", asText: "Uredi kao tekst", asForm: "Nazad na formu", asFormNote: "Povratak odbacuje izmjene napravljene ovdje.", contract: "Ugovor", contractError: "Linija {0}: {1}",
  result: "Čisti podaci", resultLead: "Prvi redovi rezultata.", takeAway: "Preuzmi",
  csv: "Čisti redovi (CSV)", json: "Čisti redovi (JSON)", report: "Spisak grešaka (CSV)", vg: "Pravila (.vg)", zod: "Zod šema", ts: "TypeScript tip", js: "Provjera (JavaScript)", schema: "JSON Schema",
  vgNote: "Ubaci .vg fajl ovdje uz tabelu za sljedeći mjesec i važe ista pravila.",
  copied: "Kopirano: {0}. Ova stranica ovdje ne može da sačuva fajl.", saveFailed: "Fajl nije sačuvan.", passed: "Red {0} sada prolazi.", stillWrong: "Red {0} i dalje ima grešku.",
  errors: {
    empty: "Ovaj fajl nema redova.", json: "Ovaj fajl liči na JSON, ali je oštećen.", noRecords: "U ovom JSON-u nema spiska zapisa.",
    xls: "Stari .xls format ne mogu da pročitam. Sačuvaj ga u Excelu kao .xlsx i probaj ponovo.", excel: "Ovaj Excel fajl ne mogu da pročitam. Sačuvaj ga ponovo u Excelu ili ga izvezi kao CSV.",
    address: "Adresu ne mogu da pročitam. Mnogi sajtovi ne dozvoljavaju pristup drugim stranicama. Otvori adresu, sačuvaj podatke kao fajl i ubaci ga ovdje.", other: "Ovaj fajl ne mogu da pročitam.",
  },
  kinds: { string: "Tekst", int: "Cijeli broj", float: "Broj", bool: "Da ili ne", Date: "Datum", DateTime: "Datum i vrijeme", email: "E-mail", nested: "Ugniježđeni podaci" },
  wrong: { missing: "Nedostaje", int: "Nije cijeli broj", float: "Nije broj", bool: "Nije da ili ne", date: "Nije stvaran datum", string: "Nije tekst" },
  footer: "Napravljeno sa Verge jezikom za ugovore o podacima.",
};

export const texts: Record<Lang, typeof en> = { en, me };
export type Texts = typeof en;

export const fill = (s: string, ...args: (string | number)[]): string => s.replace(/\{(\d)\}/g, (_, i) => String(args[Number(i)]));

const plural = { en: new Intl.PluralRules("en"), me: new Intl.PluralRules("hr") };
const words = {
  en: { row: ["row", "rows", "rows"], cell: ["cell", "cells", "cells"] },
  me: { row: ["red", "reda", "redova"], cell: ["ćelija", "ćelije", "ćelija"] },
};
export const format = (n: number, lang: Lang): string => n.toLocaleString(lang === "me" ? "sr-Latn-ME" : "en");
export function counted(n: number, word: "row" | "cell", lang: Lang): string {
  const form = plural[lang].select(n);
  return `${format(n, lang)} ${words[lang][word][form === "one" ? 0 : form === "few" ? 1 : 2]}`;
}

export function wording(p: Problem, t: Texts): string {
  if (p.reason === "missing") return t.wrong.missing;
  return p.reason === "type" ? t.wrong[p.expected] ?? p.message : p.message;
}
