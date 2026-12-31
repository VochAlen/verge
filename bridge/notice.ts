/** What there is to say about a result besides the result. One form for programs, one sentence for people. */
import { type Change, describe } from "../data/changed.js";
import type { Lang } from "../messages.js";

export type Code =
  /** The API itself says that there is more than it sent. */
  | "VERGE-DATA-PARTIAL"
  /** It does not say so, but the number of records looks like the size of a page. */
  | "VERGE-DATA-SUSPECTED-PAGE"
  /** There were records when the recipe was saved, and now there are none at all. */
  | "VERGE-DATA-EMPTY"
  /** Nothing fits, and nobody can say whether these are all the records. */
  | "VERGE-NONE-UNCONFIRMED"
  /** No record has the value in the condition any more. */
  | "VERGE-VALUE-GONE"
  /** A record fits, but the field is empty in it. */
  | "VERGE-FIELD-EMPTY"
  | "VERGE-API-CHANGED"
  /** No result: nothing fits in what came, and there is more that did not come. */
  | "VERGE-NONE-IN-PART"
  /** No result: one value was to be read, and several records fit. */
  | "VERGE-SEVERAL-FIT"
  | "VERGE-TYPE-CONVERTED"
  /** A question to the AI came to no answer, and Verge ended it. */
  | "VERGE-STOPPED";
/** `time`: too long. `calls`: too many calls to the model. `stuck`: several in a row brought nothing new. */
export type Why = "time" | "calls" | "stuck";
export interface Notice {
  code: Code;
  /** `error`: there is no result. `warning`: it may be wrong. `note`: it holds, but know this. `info`: only for the record. */
  level: "error" | "warning" | "note" | "info";
  /** The part of the recipe, where there are several. */
  part?: string;
  field?: string;
  /** How many records came. */
  records?: number;
  /** How many there are, as the API says. */
  total?: number;
  /** How many fit. */
  fitted?: number;
  /** The value that is gone. */
  value?: string;
  /** The values that are there now, when they are few. */
  values?: string[];
  /** How many texts were read as numbers. */
  converted?: number;
  change?: Change;
  why?: Why;
  /** Calls to the model so far, and seconds. */
  calls?: number;
  seconds?: number;
}

const quoted = (list: string[]) => list.map((v) => JSON.stringify(v)).join(", ");
const SAY: Record<Lang, Record<Code, (n: Notice) => string>> = {
  en: {
    "VERGE-DATA-PARTIAL": (n) => `The API has more records than it sent${n.total ? ` (${n.records} of ${n.total})` : ""}. This covers only those that came.`,
    "VERGE-DATA-SUSPECTED-PAGE": (n) => `Exactly ${n.records} records came. That may be only the first page.`,
    "VERGE-DATA-EMPTY": () => "The list is empty now. It had records when the recipe was saved.",
    "VERGE-NONE-UNCONFIRMED": () => "None among the records that came. The API does not say whether these are all.",
    "VERGE-VALUE-GONE": (n) => `No record has ${JSON.stringify(n.value)} in ${n.field} any more.${n.values?.length ? ` There is now: ${quoted(n.values)}.` : ""}`,
    "VERGE-FIELD-EMPTY": (n) => `The record is there, but ${n.field} is empty in it.`,
    "VERGE-API-CHANGED": (n) => describe([n.change!]).join("").trim(),
    "VERGE-NONE-IN-PART": (n) => `Nothing fits in the ${n.records} records that came, but the API has more${n.total ? ` (${n.total})` : ""}. What you look for may be among those.`,
    "VERGE-SEVERAL-FIT": (n) => `${n.fitted} records fit now, and it cannot be known which one is meant.`,
    "VERGE-STOPPED": (n) => `Verge stopped, because ${n.why === "time" ? `there was no answer after ${n.seconds} seconds` : n.why === "calls" ? `${n.calls} calls to the AI brought no answer` : "the AI was not getting any further"}. Ask in other words, or use a stronger model.`,
    "VERGE-TYPE-CONVERTED": (n) => `${n.converted} numbers came as text and were read as numbers.`,
  },
  me: {
    "VERGE-DATA-PARTIAL": (n) => `API ima više zapisa nego što je poslao${n.total ? ` (${n.records} od ${n.total})` : ""}. Ovo važi samo za one koji su stigli.`,
    "VERGE-DATA-SUSPECTED-PAGE": (n) => `Stiglo je tačno ${n.records} zapisa. Možda je to samo prva stranica.`,
    "VERGE-DATA-EMPTY": () => "Lista je sada prazna. Kad je recept sačuvan, u njoj je bilo zapisa.",
    "VERGE-NONE-UNCONFIRMED": () => "Nema među primljenim zapisima. API ne kaže da li su to svi.",
    "VERGE-VALUE-GONE": (n) => `Nijedan zapis u polju ${n.field} više nema ${JSON.stringify(n.value)}.${n.values?.length ? ` Sada postoji: ${quoted(n.values)}.` : ""}`,
    "VERGE-FIELD-EMPTY": (n) => `Zapis postoji, ali je polje ${n.field} u njemu prazno.`,
    "VERGE-API-CHANGED": (n) => describe([n.change!], "me").join("").trim(),
    "VERGE-NONE-IN-PART": (n) => `Nijedan od ${n.records} primljenih zapisa ne odgovara, ali API ih ima još${n.total ? ` (ukupno ${n.total})` : ""}. Traženi je možda među njima.`,
    "VERGE-SEVERAL-FIT": (n) => `Broj zapisa koji sada odgovaraju je ${n.fitted}, pa se ne zna na koji se misli.`,
    "VERGE-STOPPED": (n) => `Verge je stao, jer ${n.why === "time" ? `ni poslije ${n.seconds} s nema odgovora` : n.why === "calls" ? `ni poslije ${n.calls} poziva AI-ja nema odgovora` : "AI više nije napredovao"}. Pitaj drugim riječima, ili uzmi jači model.`,
    "VERGE-TYPE-CONVERTED": (n) => `Broj zapisa u kojima je broj stigao kao tekst, a pročitan je kao broj: ${n.converted}.`,
  },
};
/** One sentence for a person. */
export const tell = (n: Notice, lang: Lang = "en"): string => `${n.part ? `${n.part}: ` : ""}${SAY[lang][n.code](n)}`;
