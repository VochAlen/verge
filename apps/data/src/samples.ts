import type { Lang } from "../../../messages.js";
import type { Rule } from "../../../data/rules.js";

const people = [
  "Ana Perović|ana.perovic@example.com|2|50,00|03.11.2026", "Marko Vuković|marko@example.com|1|25,00|03.11.2026", "Jelena Radulović|jelena.r@example.com|4|100,00|04.11.2026",
  "  Ivan Kovač |ivan.kovac@example.com|2|50,00 €|2026-11-04", "Sara Nikolić|sara.example.com|1|25,00|05.11.2026", "Luka Đurović|luka@example.com|3|75,00|05.11.2026",
  "Milica Popović|milica@example.com|dva|50,00|06.11.2026", "Petar Babić|petar@example.com|2|50,00|06.11.2026", "Nina Horvat|nina.h@example.com|1|25,00|2026-11-07",
  "Stefan Ilić|stefan@example.com|10|250,00|07.11.2026", "Maja Knežević|maja@example.com|2|50,00|08.11.2026", "Tomislav Jurić|tomo@example.com|1|25,00|08.11.2026",
  "|info@example.com|2|50,00|09.11.2026", "Dina Hadžić|dina@example.com|2|50,00|09.11.2026", "Filip Marković|filip@example.com|6|1.150,00 €|10.11.2026",
  "Lejla Begić|lejla@example.com|1|25,00|10.11.2026", "Vuk Savić|vuk@example.com|-1|25,00|11.11.2026", "Tea Marić|tea@example.com|2|50,00|31.11.2026",
  "Bojan Stanić|bojan@example.com|1|25,00|12.11.2026", "Ema Novak|ema@example.com|3|75,00|12.11.2026", "Ema Novak|ema@example.com|3|75,00|12.11.2026",
  "Goran Lazić|goran@example.com|2|50,00|13.11.2026", "Iva Šarić|iva @example.com|1|25,00|13.11.2026", "Danilo Bošković|danilo@example.com|2|50,00|14.11.2026",
  "Hana Osmić|hana@example.com|1|25,00|14.11.2026", "Andrej Tomić|andrej@example.com|5|125,00|15.11.2026", "Katarina Vujović|kaca@example.com|2|50,00|15.11.2026", "Nikola Rakić|nikola@example.com|1|25,00|16.11.2026",
];
const HEAD = { en: "Full name;Email;Tickets;Paid;Registered on;Status;Phone", me: "Ime i prezime;E-mail;Broj karata;Uplaćeno;Datum prijave;Status;Telefon" };
const STATUS = { en: ["confirmed", "waiting", "confimed"], me: ["potvrđeno", "čeka", "potvrdeno"] };

function orders(lang: Lang): string {
  const [yes, wait, typo] = STATUS[lang];
  return [HEAD[lang], ...people.map((p, i) => `${p.split("|").join(";")};${i === 7 || i === 23 ? typo : i % 5 === 1 ? wait : yes};067 555 ${String(i === 20 ? 119 : 100 + i)}`)].join("\r\n");
}

function flights(): string {
  const list = "JU180|Belgrade|06:10|3|departed,W64822|Vienna|06:45|5|departed,BA2681|London|07:20|8|departed,JU182|Belgrade|08:05|2|departed,LX1799|Zurich|08:40|4|departed,TK1085|Istanbul|09:15|7|departed,U28352|Manchester|09:50|9|boarding,JU184|Belgrade|10:25|1|boarding,FZ1741|Dubai|10:55|61|boarding,OS731|Vienna|11:30||scheduled,W64824|Budapest|12:05|5|scheduled,LS1892|Leeds|25:40|6|scheduled,JU186|Belgrade|13:10|3|scheduled,EW2966|Dusseldorf|13:45|8|shceduled,TO3622|Paris|14:20|4|scheduled,JU188|Belgrade|14:55|2|delayed,BA2683|London|15:30|A7|scheduled,LX1801|Geneva|16:05|9|scheduled,|Oslo|16:40|10|scheduled,TK1087|Istanbul|17:15|7|delayed,W64826|Milan|17:50|5|scheduled,JU190|Belgrade|18:25|1|scheduled,U28354|London|19:00|11|delayed,OS733|Vienna|19:35|4|scheduled";
  return JSON.stringify({ airport: "EXAMPLE", updated: "2026-12-28T05:50:00Z", flights: list.split(",").map((f) => {
    const [flight, to, time, gate, status] = f.split("|");
    return { flight: flight || null, to, scheduled: `28.12.2026 ${time}`, gate: gate === "" ? null : /^\d+$/.test(gate) ? Number(gate) : gate, status };
  }) }, null, 2);
}

/** The data alone cannot show these limits, so the examples set them the way a person would. */
const limit = (field: RegExp, min: string, max: string) => (rules: Rule[]): Rule[] => rules.map((r) => (field.test(r.field) ? { ...r, min, max } : r));

export type SampleName = "orders" | "flights";
export const samples: Record<SampleName, { text: (lang: Lang) => string; file: string; adjust: (rules: Rule[]) => Rule[] }> = {
  orders: { text: orders, file: "registrations.csv", adjust: limit(/^(Tickets|broj_karata)$/, "1", "9") },
  flights: { text: flights, file: "flights.json", adjust: limit(/^gate$/, "1", "11") },
};
