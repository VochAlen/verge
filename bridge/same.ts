/** Most APIs are in English, and the question need not be: "Koliko je letova otkazano?" of data with `flights` and `cancelled`. */
import type { Api } from "./api.js";
import { basicForms, ourName } from "./names.js";
import { countryCode } from "./plan.js";
import { fieldsOf, textsIn, valuesOf } from "./compute.js";

const SAME: [RegExp, string[]][] = ([
  ["let(?:a|u|om|ovi|ova|ove|ovima)?", "flight"], ["narudž\\p{L}+|porudž\\p{L}+", "order"], ["kup(?:ac|ca|cu|cem|ci|aca|ce|cima)|mušterij\\p{L}+", "customer buyer client"], ["klijen\\p{L}+", "client customer"],
  ["(?:avio-?)?kompanij\\p{L}+|avioprevozni\\p{L}+|prevozni\\p{L}+", "airline carrier company"], ["avion\\p{L}*", "aircraft plane"], ["putni\\p{L}+", "passenger"], ["država|države|državi|državu|državama|zemlja|zemlje|zemlji|zemlju|zemalja|zemljama", "country"], ["grad(?:a|u|om|ovi|ova|ove|ovima)?", "city town"],
  ["iznos\\p{L}*", "amount total"], ["cijen\\p{L}+", "price"], ["količin\\p{L}+", "quantity"], ["proizvod\\p{L}*", "product"], ["artik\\p{L}+", "item product article"], ["račun\\p{L}*", "invoice bill"], ["uplat\\p{L}+", "payment"], ["korisni\\p{L}+", "user customer"], ["zaposlen\\p{L}*", "employee staff"], ["događaj\\p{L}*", "event"], ["knjig\\p{L}+", "book"],
  ["otkaz\\p{L}+", "cancelled canceled"], ["plaćen\\p{L}*", "paid"], ["isporučen\\p{L}*|dostavljen\\p{L}*", "delivered"], ["poslat\\p{L}*", "shipped sent"], ["vraćen\\p{L}*", "returned refunded"], ["završen\\p{L}*", "completed finished done"], ["zakazan\\p{L}*|planiran\\p{L}*", "scheduled planned"], ["aktivn\\p{L}+", "active"],
  ["polaz(?:ak|aka)|polask\\p{L}+", "departure"], ["dolaz(?:ak|aka)|dolask\\p{L}+", "arrival"], ["poletje\\p{L}+|polijeć\\p{L}+", "departed"], ["sletje\\p{L}+|slijeć\\p{L}+|stig\\p{L}+", "arrived landed"],
  ["kašnj\\p{L}*|kasni\\p{L}*|zakašnj\\p{L}*", "delay"], ["zemljotres\\p{L}*|potres\\p{L}*", "earthquake"], ["eur(?:o|a|e|i|ima|os)?", "eur"], ["dolar\\p{L}*|dollars?", "usd"], ["dinar\\p{L}*", "rsd"], ["vlažnost\\p{L}*|vlag\\p{L}+", "humidity moisture"], ["temperatur\\p{L}+", "temperature"], ["padavin\\p{L}+|kiš\\p{L}+", "precipitation rain"], ["blok(?:a|u|om|ovi|ova|ove|ovima)?", "block"], ["senzor\\p{L}*", "sensor"], ["stanic\\p{L}+", "station"], ["magnitud\\p{L}+", "magnitude"],
] as const).map(([ours, theirs]) => [new RegExp(`(?<!\\p{L})(?:${ours})(?!\\p{L})`, "giu"), theirs.split(" ")]);

/** "Crne Gore", "Njemačke", "Hrvatskoj": the country that is meant. */
export const countryIn = (w: string): string | undefined => { for (const f of [w, ...basicForms(w), ...w.split(" ").length > 1 ? [w.replace(/(\p{L}+)(?:e|oj|u) (\p{L}+)(?:e|i|u)$/u, "$1a $2a")] : [w.replace(/(?:e|oj|u|om)$/u, "a")]]) { const c = countryCode(f); if (c) return c; } return undefined; };
/** The other names of a word, to choose an API by it. */
export const alsoCalled = (word: string): string[] => SAME.flatMap(([ours, theirs]) => { ours.lastIndex = 0; return ours.test(word) ? theirs : []; });

/** The question with the words that the data has. Where the data has our word, or neither of them, nothing is changed. */
export function inTheirWords(question: string, api: Api, data: unknown): string {
  const split = (s: string) => s.toLowerCase().split(/[^\p{L}]+/u), plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const there = new Set([...split(api.name), ...split(api.base + " " + api.url), ...fieldsOf(data).flatMap((f) => split(f.replace(/([a-z])([A-Z])/g, "$1 $2"))), ...textsIn(data).flatMap((f) => { const v = new Set(valuesOf(data, f)); return v.size <= 25 ? [...v].flatMap((x) => (typeof x === "string" ? split(x) : [])) : []; })]);
  const all = [...there].map(plain);
  // A country by its code, whatever it is called: "iz Crne Gore" for Montenegro.
  const codes = new Map(textsIn(data).flatMap((f) => { const v = [...new Set(valuesOf(data, f))]; return v.length <= 250 ? v.flatMap((x): [string, string][] => { const c = typeof x === "string" && x.length > 3 ? countryCode(x) : undefined; return c ? [[c, x as string]] : []; }) : []; }));
  const named = codes.size === 0 ? question : question.replace(/(?<=\S\s)\p{Lu}\p{Ll}+(?:\s\p{Lu}\p{Ll}+){0,2}(?!\p{L})/gu, (w) => { const c = countryIn(w); return (c && codes.get(c)) ?? w; });
  return SAME.reduce((text, [ours, theirs]) => text.replace(ours, (w) => {
    if (all.some((t) => t.length >= 4 && t.slice(0, 5) === plain(w).slice(0, 5))) return w;
    return theirs.find((t) => there.has(t) || (t.length > 6 && all.some((x) => x.startsWith(t.slice(0, 6)))) || there.has(`${t}s`) || (t.endsWith("y") && there.has(`${t.slice(0, -1)}ies`))) ?? w;
  }), named);
}

/** Airports as the data calls them. Only those of the region, and the large ones. */
const AIRPORTS: Record<string, string> = { TIV: "Tivat", TGD: "Podgorica", BEG: "Belgrade", INI: "Niš", KVO: "Kraljevo", VIE: "Vienna", IST: "Istanbul", SAW: "Istanbul", LJU: "Ljubljana", ZAG: "Zagreb", SPU: "Split", DBV: "Dubrovnik", ZAD: "Zadar", PUY: "Pula", RJK: "Rijeka", SJJ: "Sarajevo", TZL: "Tuzla", OMO: "Mostar", BNX: "Banja Luka", SKP: "Skopje", OHD: "Ohrid", TIA: "Tirana", PRN: "Pristina", BUD: "Budapest", FCO: "Rome", CIA: "Rome", MXP: "Milan", LIN: "Milan", BGY: "Milan", VCE: "Venice", NAP: "Naples", BRI: "Bari", BLQ: "Bologna", ATH: "Athens", SKG: "Thessaloniki", SOF: "Sofia", OTP: "Bucharest", PRG: "Prague", WAW: "Warsaw", KRK: "Krakow", MUC: "Munich", FRA: "Frankfurt", BER: "Berlin", DUS: "Düsseldorf", HAM: "Hamburg", STR: "Stuttgart", CGN: "Cologne", DTM: "Dortmund", ZRH: "Zurich", GVA: "Geneva", BSL: "Basel", LHR: "London", LGW: "London", STN: "London", LTN: "London", MAN: "Manchester", EDI: "Edinburgh", DUB: "Dublin", CDG: "Paris", ORY: "Paris", LYS: "Lyon", NCE: "Nice", AMS: "Amsterdam", BRU: "Brussels", CRL: "Brussels", LUX: "Luxembourg", MAD: "Madrid", BCN: "Barcelona", LIS: "Lisbon", OSL: "Oslo", ARN: "Stockholm", CPH: "Copenhagen", HEL: "Helsinki", SVO: "Moscow", DME: "Moscow", VKO: "Moscow", LED: "Saint Petersburg", DXB: "Dubai", AUH: "Abu Dhabi", DOH: "Doha", TLV: "Tel Aviv", CAI: "Cairo", JFK: "New York", EWR: "New York", AYT: "Antalya", ESB: "Ankara" };
const FROM = /^(?:origin|from|source|dep(?:arture)?_?(?:airport|city|code)|polaz\w*|odakle)$/i, TO = /^(?:destination|to|dest|arr(?:ival)?_?(?:airport|city|code)|odredi\w*|dolaz\w*|dokle)$/i;
/** "From Tivat to Istanbul", "iz Tivta za Istanbul": which side of the way a place is on, and what the data calls it. */
export function routesIn(question: string, data: unknown): { where: string[]; rest: string } {
  const fields = textsIn(data), from = fields.find((f) => FROM.test(f.split(".").at(-1)!)), to = fields.find((f) => TO.test(f.split(".").at(-1)!)), where: string[] = [];
  if (!from || !to) return { where, rest: question };
  const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase(), values = new Set([from, to].flatMap((f) => valuesOf(data, f)).filter((v): v is string => typeof v === "string"));
  const called = (said: string): string | undefined => {
    const forms = [...basicForms(said), ourName(basicForms(said))].filter((x): x is string => !!x).map(plain), own = [...values].find((v) => forms.includes(plain(v)));
    if (own) return own;
    const codes = Object.entries(AIRPORTS).filter(([, city]) => forms.includes(plain(city))).map(([c]) => c);
    return codes.find((c) => values.has(c)) ?? codes[0];
  };
  const rest = question.replace(/(?<!\p{L})(from|iz|od|to|za|do|into|in|u)\s+(\p{Lu}[\p{L}]*(?:\s+\p{Lu}\p{L}+)*)/gu, (all, word: string, name: string, at: number) => {
    const code = called(name), before = question.slice(Math.max(0, at - 25), at), side = /^(?:from|iz|od)$/.test(word) ? from : /^(?:to|za|do|into)$/.test(word) || /(?:arriv|land|slet|slij|stig|dolaz)\p{L}*\s*$/iu.test(before) ? to : undefined;
    if (!code || !side || where.some((w) => w.startsWith(`${side} `))) return all;
    where.push(`${side} = ${code}`);
    return " ";
  });
  return { where, rest };
}

/** "Not paid", "nije plaćeno", "koje nijesu otkazane": all but one value of a field that has only a few. */
export function exceptIn(question: string, data: unknown): { where: string[]; rest: string } {
  const where: string[] = [], few = textsIn(data).map((f) => [f, [...new Set(valuesOf(data, f).filter((v): v is string => typeof v === "string" && v !== ""))]] as const).filter(([, v]) => v.length > 1 && v.length <= 12);
  const rest = question.replace(/(?<!\p{L})(?:nije|nijesu|nisu|not|aren't|isn't|wasn't|weren't|never)\s+(?:(?:yet|još|been|bila|bile|bilo|bili|uvijek)\s+)?(\p{L}+)(?!\p{L})(?!\s+(?:or|ili|and|i|nor|niti)\s)/giu, (all, word: string) => {
    const own = few.flatMap(([f, v]) => v.filter((x) => x.toLowerCase() === word.toLowerCase()).map((x) => `${f} != ${x}`));
    if (own.length !== 1) return all;
    where.push(own[0]);
    return " ";
  });
  return { where, rest };
}

/** "Orders from France", where the records have a country, and none of them is France. Then there is none, and nobody has to be asked. */
export function foreignIn(question: string, data: unknown): { where: string[]; rest: string } {
  const where: string[] = [], field = textsIn(data).find((f) => { const v = [...new Set(valuesOf(data, f).filter((x): x is string => typeof x === "string" && x !== ""))]; return v.length > 1 && v.length <= 250 && v.every((x) => countryCode(x)); });
  if (!field) return { where, rest: question };
  const there = new Set(valuesOf(data, field).map((v) => countryCode(String(v)))), short = valuesOf(data, field).every((v) => String(v).length === 2);
  const rest = question.replace(/(?<!\p{L})(iz|from|u|in)\s+(\p{Lu}\p{L}+(?:\s+\p{Lu}\p{L}+){0,2})/gu, (all, _: string, name: string) => {
    const code = countryIn(name);
    if (!code || there.has(code) || where.length > 0) return all;
    where.push(`${field} = ${short ? code : new Intl.DisplayNames(["en"], { type: "region" }).of(code)}`);
    return " ";
  });
  return { where, rest };
}

/** What people ask about a record, and what such a field would be called. */
const ASKED: [RegExp, RegExp, string, string][] = ([
  ["e-?mails?(?: address\\p{L}*)?|imejl\\p{L}*(?: adres\\p{L}*)?|mejl\\p{L}*", "mail", "e-mail address", "imejl adresa"], ["phone\\p{L}*|telefon\\p{L}*", "phone|telefon|mobile", "phone number", "broj telefona"], ["(?:home |street |postal )?address\\p{L}*|(?:kućn\\p{L}* )?adres\\p{L}*", "address|adres|street", "address", "adresa"],
  ["fuel\\p{L}*|goriv\\p{L}*|kerosin\\p{L}*", "fuel|goriv", "fuel", "gorivo"], ["ratings?|satisfaction|ocjen\\p{L}*|zadovoljstv\\p{L}*", "rating|score|satisf|ocjen", "rating", "ocjena"], ["feedback|reviews?|comments?|komentar\\p{L}*|recenzij\\p{L}*|utisa\\p{L}*", "feedback|review|comment|komentar|note", "comment", "komentar"],
  ["passengers?|putni\\p{L}*", "passenger|pax|putni", "number of passengers", "broj putnika"], ["pilots?|captains?|crew|pilot\\p{L}*|kapetan\\p{L}*|posad\\p{L}*", "pilot|captain|crew|posad", "crew", "posada"], ["gates?|izlaz\\p{L}*|gejt\\p{L}*", "gate|izlaz", "gate", "izlaz"], ["seats?|sjedišt\\p{L}*", "seat|sjedi", "seats", "sjedišta"], ["luggage|baggage|prtljag\\p{L}*", "lugg|bagg|prtljag", "baggage", "prtljag"], ["aircraft types?|tip\\p{L}* aviona|registracij\\p{L}*|(?:aircraft )?registrations?(?: numbers?)?", "aircraft|type|tail|regist", "aircraft", "avion"], ["ticket prices?|cijen\\p{L}+ kart\\p{L}*|price of (?:a|the) ticket", "price|fare|cijen|cost", "ticket price", "cijena karte"],
  ["profit\\p{L}*|dobit\\p{L}*|zarad\\p{L}*|margin\\p{L}*", "profit|margin|dobit|cost", "profit", "dobit"], ["discounts?|popust\\p{L}*", "discount|popust", "discount", "popust"], ["payment methods?|način\\p{L}* plaćanja", "payment|method|plaćanj", "way of payment", "način plaćanja"], ["products?|proizvod\\p{L}*|artik\\p{L}*|items?", "product|item|article|proizvod|artik|sku|title|name", "product", "proizvod"], ["weights?|težin\\p{L}*", "weight|tezin|težin|mass", "weight", "težina"], ["(?:how old|age)(?= (?:is|are|of))|starost\\p{L}*|koliko godina ima", "age|birth|dob|starost", "age", "starost"],
] as const).map(([a, f, en, me]) => [new RegExp(`(?<!\\p{L})(?:${a})(?!\\p{L})`, "iu"), new RegExp(f, "i"), en, me]);
/** Things that the question asks for, and that the records do not have. Then nobody can know it, and nothing has to be tried. */
export function absentIn(question: string, api: Api, data: unknown, lang: "me" | "en"): { what: string[]; fields: string[] } | undefined {
  const fields = fieldsOf(data), known = `${fields.join(" ")} ${api.name}`;
  let rest = question;
  const what = ASKED.filter(([asked, field]) => { const yes = asked.test(rest); if (yes) rest = rest.replace(asked, " "); return yes && !field.test(known); }).map(([, , en, me]) => (lang === "me" ? me : en));
  return fields.length > 0 && what.length > 0 ? { what, fields } : undefined;
}
