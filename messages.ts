export type Lang = "en" | "me";

export const USAGE = `Usage:
  verge start                       open Verge in the browser: connect APIs and an AI, and just ask
  verge mcp [address ...]           the same for Claude Code, Cursor and other MCP clients
  verge save "question" as <name>   ask once, and keep the way to the answer in verge.recipes.json
  verge run [name]                  run it without AI, on the data of this moment; without a name, list them
  verge run "<link>"                 run a recipe that somebody sent as a link
  verge share <name> [--url page]   print a link that shows the present answer to whoever opens it
  verge changed [address or name ...] [-o seen.json] [--accept]
                                    say how an API differs from the first time; exit code 1 if it can break a program
  verge ask <task.ask> <text> [--model name] [--url address] [-o out.json]
                                    ask an AI model and accept only an answer that keeps the rules
  verge ask <task.ask> <text> --show             print the request, to paste into any chat
  verge ask <task.ask> <text> --answer <file>    check an answer that you already have
  verge ask <task.ask> --test                    ask the examples and count the right answers

Contracts:
  verge build <in.vg> [-o out.js]   write JavaScript (an ES module) and .d.ts types
  verge watch <in.vg> [-o out.js]   the same, again after every change
  verge check <in.vg>               report errors only
  verge json-schema <in.vg>         print JSON Schema for the exported types
  verge ir <in.vg>                  print the intermediate code (IR)

Tables (CSV or JSON; a file, an address, or - for piped input):
  verge infer <data> [--to zod|ts|json-schema] [-o out]
                                    say what is wrong and propose a contract, or a schema in another format
  verge clean <data> [rules.vg] [-o clean.csv] [--problems problems.csv]
                                    keep the rows that fit; exit code 1 if some do not

Options:
  --lang en|me                      language of all messages, including validation (default: en)` as const;

/**
 * The English text stands directly in the code and is the key; the translations are here.
 * `{0}`, `{1}` ... are arguments. A text without a translation is a compile error.
 * Internal compiler errors (E6xx) are in English only.
 */
const me = {
  "Unterminated string (line ends before the closing quote)": "Nezatvoren string literal (novi red)",
  "Incomplete escape sequence": "Nepotpuna escape sekvenca",
  "Invalid escape sequence '\\{0}'": "Nevažeća escape sekvenca '\\{0}'",
  "Unterminated string (file ends before the closing quote)": "Nezatvoren string literal (kraj fajla)",
  "Invalid number '{0}'": "Neispravan broj '{0}'",
  "Expected '{0}', found '{1}'": "Očekivano '{0}', dobijeno '{1}'",
  "Unexpected token '{0}'": "Neočekivan token '{0}'",
  "Unclosed block '{ ... }'": "Nezatvoren blok '{ ... }'",
  "Unclosed block '{ ... }' before '{0}'": "Nezatvoren blok '{ ... }' prije '{0}'",
  "Expected ':' after key '{0}'": "Očekivano ':' iza ključa '{0}'",
  "Unsupported match pattern '{0}'": "Nepodržan match obrazac '{0}'",
  "Expected an expression, found '{0}'": "Očekivan izraz, dobijeno '{0}'",
  "Circular import of '{0}'": "Kružni import modula '{0}'",
  "Cannot import '{0}': no module resolver is configured": "Import '{0}' nije moguć: resolver nije konfigurisan",
  "Module '{0}' not found": "Modul '{0}' nije pronađen",
  "Module '{1}' has no export '{0}'": "Export '{0}' ne postoji u modulu '{1}'",
  "Duplicate export '{0}'": "Dupli export '{0}'",
  "Unknown type '{0}'": "Nepoznat tip '{0}'",
  "Duplicate field '{0}' in object type": "Duplikat polja '{0}' u objektnom tipu",
  "Unknown generic type '{0}'": "Nepoznat generički tip '{0}'",
  "Wrong number of type arguments for '{0}': expected {1}": "'{0}' zahtijeva tipskih argumenata: {1}",
  "Option<Option<T>> and Option<null> are not allowed because 'null' would be ambiguous": "Option<Option<T>> i Option<null> nisu dozvoljeni jer se 'null' ne bi mogao razlikovati",
  "Duplicate import '{0}'": "Dupli import '{0}'",
  "Type '{0}' is already declared": "Dupla deklaracija tipa '{0}'",
  "Duplicate field '{0}' in schema '{1}'": "Duplikat polja '{0}' u šemi '{1}'",
  "Duplicate variant '{0}' in '{1}'": "Duplikat varijante '{0}' u '{1}'",
  "Field '{0}' in variant '{1}' is duplicated or reserved": "Polje '{0}' u varijanti '{1}' je duplo ili rezervisano",
  "'{0}' is already declared": "Dupla deklaracija '{0}'",
  "Tag '{0}' is defined in terms of itself": "Tag '{0}' je kružno definisan",
  "The 'where' rule on '{0}' must return bool": "'where' uslov na '{0}' mora vratiti bool",
  "Duplicate parameter '{0}'": "Duplikat parametra '{0}'",
  "Missing return value of type {0}": "Nedostaje povratna vrijednost tipa {0}",
  "Expected return type {0}, found {1}": "Očekivan povratni tip {0}, dobijeno {1}",
  "Expected {0} or {1}, found {2}": "Očekivano {0} ili {1}, dobijeno {2}",
  "'{0}' is {1} and cannot hold {2}": "'{0}' je {1}, a dobija {2}",
  "The expression assigned to '{0}' has no value": "Izraz dodijeljen '{0}' nema vrijednost",
  "'{0}' is already defined in this scope": "Dupla definicija '{0}' u istom opsegu",
  "Unknown variable '{0}'": "Nepoznata varijabla '{0}'",
  "Cannot assign to '{0}': it is not declared with 'let mut'": "Varijabla '{0}' nije deklarisana sa 'let mut'",
  "'return' is not allowed inside a lambda": "'return' nije dozvoljen unutar lambda izraza",
  "'return' without a value in a function that returns {0}": "'return' bez vrijednosti u funkciji koja vraća {0}",
  "This Result is ignored; handle it or use '?'": "Result se ignoriše; obradi ga ili koristi '?'",
  "The 'if' condition must be bool, found {0}": "Uslov 'if' mora biti bool, dobijeno {0}",
  "'self' is available only in a 'where' rule": "'self' je dostupan samo u 'where' uslovu",
  "Unknown name '{0}'": "Nepoznat identifikator '{0}'",
  "'{0}' is a schema, not a value; use {0}.parse(...)": "'{0}' je šema, a ne vrijednost; koristi {0}.parse(...)",
  "Duplicate key '{0}'": "Duplikat ključa '{0}'",
  "Operator '!' requires bool": "Operator '!' zahtijeva bool",
  "Unary '-' requires int or float": "Unarni '-' zahtijeva int ili float",
  "An array index must be int": "Indeks niza mora biti int",
  "Map<K, V> cannot be indexed; use map.get(key) and map.set(key, value)": "Map<K, V> ne podržava indeksiranje; koristi map.get(key) i map.set(key, value)",
  "Type {0} cannot be indexed": "Indeksiranje nije podržano na tipu {0}",
  "Operator '?' is allowed only in a function that declares an error (-> T ! E)": "Operator '?' je dozvoljen samo u funkciji koja deklariše grešku (-> T ! E)",
  "Operator '?' passes on error {0}, but the function declares {1}": "Operator '?' prosljeđuje grešku {0}, a funkcija deklariše {1}",
  "Operator '?' requires Result<T, E>, found {0}": "Operator '?' zahtijeva Result<T, E>, dobijeno {0}",
  "Branches have incompatible types: {0} and {1}": "Grane imaju nekompatibilne tipove: {0} i {1}",
  "Array element is {0}, expected {1}": "Element niza je {0}, a očekuje se {1}",
  "A NonEmpty array cannot be empty": "NonEmpty niz ne može biti prazan",
  "The type of this empty array is unknown; declare it, e.g. let x: Array<int> = []": "Tip praznog niza nije poznat; navedi ga, npr. let x: Array<int> = []",
  "Array element is {0}, but the previous ones are {1}": "Element niza je {0}, a prethodni su {1}",
  "Operator '{0}' requires {1}, found {2} and {3}": "Operator '{0}' zahtijeva {1}, dobijeno {2} i {3}",
  "Cannot read '.{0}' from a Raw value; check it with Schema.parse(...) first": "Zabranjen direktan pristup '.{0}' na Raw vrijednosti; prvo je provjeri sa Schema.parse(...)",
  "Method '{0}' must be called: .{0}(...)": "Metoda '{0}' se mora pozvati: .{0}(...)",
  "Type {1} has no field '{0}'": "Polje '{0}' ne postoji na tipu {1}",
  "The type of this map is unknown; declare it, e.g. let m: Map<string, int> = Map()": "Tip mape nije poznat; navedi ga, npr. let m: Map<string, int> = Map()",
  "This expression is not a function and cannot be called": "Izraz nije funkcija i ne može se pozvati",
  "Expected arguments: {0}, found: {1}": "Očekivano argumenata: {0}, dobijeno: {1}",
  "Argument #{0} must be {1}, found {2}": "Argument #{0} treba biti {1}, a dobija {2}",
  "The lambda returns {0}, but {1} is declared": "Lambda vraća {0}, a deklarisano je {1}",
  "This case comes after '_' and is never reached": "Grana iza '_' se nikad ne izvršava",
  "Duplicate match pattern '{0}'": "Duplikat match obrasca '{0}'",
  "A pattern of type {0} cannot match a value of type {1}": "Obrazac tipa {0} ne odgovara vrijednosti tipa {1}",
  "'{0}' is not a variant of {1}": "'{0}' nije varijanta tipa {1}",
  "Variant '{0}' has no data to bind to '{1}'": "Varijanta '{0}' nema podatke za '{1}'",
  "This match on '{0}' does not cover: {1}": "Neiscrpan match nad '{0}': nedostaje {1}",
  "bool operands": "bool operande",
  "comparable types": "uporedive tipove",
  "two numbers or two strings": "dva broja ili dva stringa",
  "int operands": "int operande",
  "two numbers": "dva broja",
  "Unexpected value in match": "Neočekivana vrijednost u match izrazu",
  "Field '": "Polje '",
  "expected ": "očekivano ",
  "function": "funkcija",
  "array": "niz",
  "non-empty array": "neprazan niz",
  "map or object": "mapa ili objekat",
  "object": "objekat",
  "does not satisfy its 'where' rule": "ne zadovoljava uslov 'where'",
  "JSON Schema cannot express ": "JSON Schema ne podržava ",
  "a Map whose key is not a string": "Map čiji ključ nije string",
  "a Map in output": "Map u izlazu",
  "type ": "tip ",
  "Unsupported JSON Schema target: ": "Nepodržan JSON Schema format: ",
  "Invalid ": "Neispravan ",
  "Division by zero": "Dijeljenje nulom",
  "Read '.value' of an Err result": "Pristup '.value' na Err rezultatu",
  "Read '.error' of an Ok result": "Pristup '.error' na Ok rezultatu",
  "Read a field of null: ": "Čitanje polja od null: ",
  "There is no method: ": "Nema metode: ",
  "Index ": "Indeks ",
  " is outside an array of length ": " je izvan niza dužine ",
  [USAGE]: `Upotreba:
  verge start                           otvara Verge u pregledaču: poveži API-je i AI, i samo pitaj
  verge mcp [adresa ...]                isto za Claude Code, Cursor i druge MCP klijente
  verge save "pitanje" as <ime>         pita jednom i čuva put do odgovora u verge.recipes.json
  verge run [ime]                       izvršava ga bez AI-ja, na podacima ovog trenutka; bez imena ih nabraja
  verge run "<link>"                    izvršava recept koji je neko poslao kao link
  verge share <ime> [--url stranica]    ispisuje link koji svakome ko ga otvori pokaže trenutni odgovor
  verge changed [adresa ili ime ...] [-o vidjeno.json] [--accept]
                                        kaže po čemu se API razlikuje od prvog puta; izlazni kod je 1 ako to može pokvariti program
  verge ask <zadatak.ask> <tekst> [--model ime] [--url adresa] [-o izlaz.json]
                                        pita AI model i prihvata samo odgovor koji poštuje pravila
  verge ask <zadatak.ask> <tekst> --show             ispisuje pitanje, da ga zalijepiš u bilo koji chat
  verge ask <zadatak.ask> <tekst> --answer <fajl>    provjerava odgovor koji već imaš
  verge ask <zadatak.ask> --test                     pita primjere i broji tačne odgovore

Ugovori:
  verge build <ulaz.vg> [-o izlaz.js]   pravi JavaScript (ES modul) i .d.ts tipove
  verge watch <ulaz.vg> [-o izlaz.js]   isto, i ponovo poslije svake izmjene
  verge check <ulaz.vg>                 samo provjerava greške
  verge json-schema <ulaz.vg>           ispisuje JSON Schemu izvezenih tipova
  verge ir <ulaz.vg>                    ispisuje međukod (IR)

Tabele (CSV ili JSON; fajl, adresa ili - za podatke iz druge komande):
  verge infer <podaci> [--to zod|ts|json-schema] [-o izlaz]
                                        kaže šta ne valja i predlaže ugovor, ili šemu u drugom formatu
  verge clean <podaci> [pravila.vg] [-o cisto.csv] [--problems greske.csv]
                                        zadržava ispravne redove; izlazni kod je 1 ako ima neispravnih

Opcije:
  --lang en|me                          jezik svih poruka, i pri provjeri podataka (podrazumijevano: en)`,
  "An ask file has one 'ask' and one 'answer'": "Ask fajl ima jedan 'ask' i jedan 'answer'",
  "An ask file needs ask \"...\" and answer { ... }": "Ask fajl mora imati ask \"...\" i answer { ... }",
  "'from source' works with text, numbers and dates, and lists of them": "'from source' radi sa tekstom, brojevima i datumima, i njihovim spiskovima",
  "{0} is not a text file. Copy its text into a .txt file.": "{0} nije tekstualni fajl. Kopiraj njegov tekst u .txt fajl.",
  "The example does not keep the rules:": "Primjer ne poštuje pravila:",
  "There is no text in {0}": "Nema teksta u {0}",
  "There are no examples in {0}": "Nema primjera u {0}",
  "not in the source": "nema u izvoru",
  "Complete.": "Potpuno.",
  "Incomplete: the source does not have everything.": "Nepotpuno: izvor nema sve podatke.",
  "Rejected: the answer breaks the rules.": "Odbijeno: odgovor krši pravila.",
  "Right: {0} of {1}.": "Tačno: {0} od {1}.",
  "Say which model to use, e.g. --model qwen3.5:2b, or use --show to copy the request into any chat.": "Navedi model, npr. --model qwen3.5:2b, ili sa --show kopiraj pitanje u bilo koji chat.",
  "Verge is running at {0}. Press Ctrl+C to stop.": "Verge radi na {0}. Ctrl+C za kraj.",
  "Connect an API and an AI first, with verge start.": "Prvo poveži API i AI, sa verge start.",
  "{0} cannot be a name. Use letters, digits, - and _.": "{0} ne može biti ime. Koristi slova, cifre, - i _.",
  "Answer": "Odgovor",
  "Recipe": "Recept",
  "Reads {0}": "Čita {0}",
  "Not read: {0} leads into your own network ({1}), and this link is from somebody else. If it is an API of yours, connect it first with: npx verge-lang start": "Nije pročitano: {0} vodi u tvoju mrežu ({1}), a ovaj link je napravio neko drugi. Ako je to tvoj API, prvo ga poveži sa: npx verge-lang start",
  "This cannot be shared: {0}": "Ovo se ne može dijeliti: {0}",
  "The link holds the question, the address and the names of fields, but no key and no answer.": "U linku su pitanje, adresa i nazivi polja, ali nema ključa ni odgovora.",
  "This API needs a key. Others need their own, and run it with: {0}": "Ovaj API traži ključ. Drugima treba njihov, a pokreću ga sa: {0}",
  "This API cannot be read from a web page. The link works with: {0}": "Ovaj API se ne može čitati sa web stranice. Link radi sa: {0}",
  "the AI answered without calling an API": "AI je odgovorio, a nije pozvao API",
  "the AI did not write a usable recipe": "AI nije napisao upotrebljiv recept",
  "Connected: {0}. If the right one is there, ask in other words or use a stronger model.": "Povezano: {0}. Ako je pravi među njima, pitaj drugim riječima ili koristi jači model.",
  "Verge may not write here: {0}. Go to a folder of yours first, e.g. cd %USERPROFILE% or cd ~": "Verge ovdje ne smije da upisuje: {0}. Prvo pređi u svoj folder, npr. cd ~ (PowerShell) ili cd %USERPROFILE% (Command Prompt)",
  "There is no recipe for this: {0}": "Za ovo nema recepta: {0}",
  "Compare the two: Verge could not tell whether they say the same.": "Uporedi ih: Verge ne može da utvrdi da li govore isto.",
  "Saved in {0}. From now on without AI: npx verge-lang run {1}": "Sačuvano u {0}. Od sada bez AI-ja: npx verge-lang run {1}",
  "There is no recipe named {0} in {1}.": "Nema recepta sa imenom {0} u {1}.",
  "There are no recipes yet. Make one with: npx verge-lang save \"a question\" as name": "Još nema recepata. Napravi ga sa: npx verge-lang save \"pitanje\" as ime",
  "No result": "Nema rezultata",
  "No result: the API has changed, and the recipe could be wrong.": "Nema rezultata: API se promijenio i recept bi mogao da pogriješi.",
  "Ask again to renew it: npx verge-lang save \"{0}\" as {1}": "Pitaj ponovo da ga obnoviš: npx verge-lang save \"{0}\" as {1}",
  "No API is connected. Name an address, or connect one with verge start.": "Nijedan API nije povezan. Navedi adresu ili ga poveži sa verge start.",
  "There is no connected API named {0}.": "Nema povezanog API-ja sa imenom {0}.",
  "remembered. Run the same command later to see what has changed.": "zapamćeno. Pokreni istu komandu kasnije da vidiš šta se promijenilo.",
  "no change since {0}.": "nema promjena od {0}.",
  "changes since {0}:": "promjene od {0}:",
  "Remembered as the new state.": "Zapamćeno kao novo stanje.",
  "Lines with ! can break a program. If all is well, add --accept.": "Redovi sa ! mogu pokvariti program. Ako je sve u redu, dodaj --accept.",
  "File not found: {0}": "Fajl ne postoji: {0}",
  "No errors.": "Nema grešaka.",
  "Watching for changes. Press Ctrl+C to stop.": "Pratim izmjene. Ctrl+C za kraj.",
  "There are errors; the previous output was kept.": "Ima grešaka; prethodni izlaz nije mijenjan.",
  "Rows that fit: {0}. Rows that do not: {1}.": "Ispravnih redova: {0}. Neispravnih: {1}.",
  "Missing": "Nedostaje",
  "Row": "Red",
  "Column": "Kolona",
  "Value": "Vrijednost",
  "Problem": "Greška",
  "{0} more. Save them all with --problems file.csv": "Još {0}. Sačuvaj sve sa --problems fajl.csv",
  "Cannot read {0}: {1}": "Ne mogu da pročitam {0}: {1}",
  "Excel files are not supported here. Save the sheet as CSV, or use the web page.": "Excel fajlovi ovdje nisu podržani. Sačuvaj list kao CSV ili koristi web stranicu.",
  "Not sure whether 1.250 means 1250 or 1.25. Read with \"{0}\" as the decimal mark.": "Nije jasno da li je 1.250 hiljadu dvjesta pedeset ili 1,25. Pročitano sa \"{0}\" kao decimalnim znakom.",
  "Not sure whether 5/11 is in May or November. Read with the day first.": "Nije jasno da li je 5/11 u maju ili novembru. Pročitano kao dan pa mjesec.",
  "The JSON is damaged.": "JSON je oštećen.",
  "There are no rows in {0}": "Nema redova u {0}",
} as const;

export type MessageKey = keyof typeof me;
export type Translate = (key: MessageKey, ...args: unknown[]) => string;

export function translator(lang: Lang): Translate {
  return (key, ...args) => {
    const text: string = lang === "me" ? me[key] : key;
    // `{ ... }` in a text stays as it is; only numbered slots are filled.
    return text.replace(/\{(\d+)\}/g, (_, i) => String(args[Number(i)]));
  };
}
