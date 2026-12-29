# Vodič za Verge

[English](guide.md) · [Na početak](../README.me.md)

Sve ostalo što Verge može: da izvuče podatke iz teksta, napravi šemu od API-ja ili tabele, očisti tabelu i piše ugovore od kojih nastaju brze provjere.

## Pitaj o jednom tekstu

Traži od AI modela podatke iz nekog teksta i znaj da li si ih zaista dobio.

Jednom zapišeš šta hoćeš nazad:

```text
// Šta hoćemo da znamo iz računa, ko god da ga je pisao.
ask "Pročitaj ovaj račun."

answer {
  prodavac: string from source
  broj: string from source
  datum: Date from source
  iznos: float from source where self > 0 else "iznos za uplatu sa PDV-om, veći od nule"
  rok: Option<Date> from source
}
```

```bash
npx verge-lang ask racun.ask racun.txt --model qwen3.5:2b --lang me
```

Odgovor je **potpun**, **nepotpun** ili **odbijen**, a nikad „valjda je dobro“:

- Ono čega u izvoru nema ostaje prazno. Model smije reći „ne znam“ i niko ga ne tjera da pogađa.
- Ono što je označeno sa `from source` mora stajati u izvoru. Ako na računu piše `248,05`, a model odgovori `284.05`, odgovor se vraća.
- Uz svaku prihvaćenu vrijednost stoji i red u kojem je nađena, pa je provjeriš jednim pogledom.

Radi sa [Ollama](https://ollama.com) modelima na tvom računaru, sa svakim serverom koji ima OpenAI interfejs (`--url http://localhost:1234/v1`, ključ u `VERGE_KEY`), i sa bilo kojim chatom: `--show` ispiše pitanje da ga zalijepiš, a `--answer odgovor.txt` provjeri šta si dobio. Dodaj primjere u fajl, i `--test` će izbrojati koliko ih tvoj model pogodi.

Model i dalje može prepisati pogrešan broj iz pravog dokumenta. Verge pokaže red; gdje je greška skupa, pogledaj ga.

Pravila su otvoren standard koji može da slijedi svaki program: **[Verge Ask 0.1](../standard/README.md)** (na engleskom). Da vidiš pomaže li tvom modelu, u ovom folderu pokreni `node bench/ask/run.mjs --model qwen3.5:2b`: istih 20 računa, pitanih na tri načina.

## Od API-ja ili tabele do šeme

Usmjeri ga na API ili CSV fajl. Dobiješ Zod šemu i spisak onoga što u podacima već ne valja.

```bash
npx verge-lang infer https://api.example.com/orders --to zod --lang me
```

Generatori obično vjeruju uzorku na riječ: jedno `"3"` među brojevima i tip postaje `string | number`. Verge to smatra onim što najvjerovatnije i jeste, greškom, i kaže ti.

Ovo je njegov odgovor za [`examples/orders.json`](../examples/orders.json), deset narudžbi kakve bi API mogao poslati:

```ts
import * as z from "zod"; // version 4

export const Row = z.object({
  // Cijeli broj, od 1041 do 1050.
  id: z.int().min(0),
  // Tekst, sve vrijednosti su različite.
  customer: z.string().min(1),
  // E-mail adresa, sve vrijednosti su različite. Nedostaje u 1 redu.
  email: z.email(),
  // Cijeli broj, od 1 do 9. Ne odgovara: “-6”.
  // Sometimes arrives as text: "3". This refuses it.
  seats: z.int().min(0),
  // Tekst, broj različitih vrijednosti: 2.
  status: z.string().min(1),
  // Datum i vrijeme, od 2026-11-03 08:12 do 2026-11-08 09:18. Ne odgovara: “2026-11-31T08:00:00Z”.
  created: z.iso.datetime({ offset: true, local: true }),
  // Tekst, uvijek “FALL”. Prazno u 8 redova, što je dozvoljeno.
  coupon: z.string().min(1).nullish(),
});
export type Row = z.infer<typeof Row>;

// The whole answer. One wrong row refuses all of it.
export const Body = z.object({ count: z.int(), orders: z.array(Row) });
export type Body = z.infer<typeof Body>;
```

Ne moraš ništa da učiš ni da zadržiš: kopiraj šemu u projekat i zatvori terminal. `--to ts` piše TypeScript tip, a `--to json-schema` JSON Schemu.

Da vidiš svaki neispravan zapis i sačuvaš ispravne:

```text
$ npx verge-lang clean examples/orders.json --lang me
Red 4, email: Nedostaje
Red 7, created: Mora biti stvaran datum (2026-11-31T08:00:00Z)
Red 9, seats: Mora biti cijeli broj, 0 ili više (-6)
```

Radi sa svakim API-jem koji odgovara u JSON-u: običan spisak, spisak umotan kao `{ data: { items: [...] } }` ili jedan objekat. `Row` opisuje jedan zapis, a `Body` cijeli odgovor, pa ti je u kodu dovoljno `Body.parse(await response.json())`. Isprobaj na jednom javnom:

```bash
npx verge-lang infer "https://registry.npmjs.org/-/v1/search?text=schema&size=100" --to zod --lang me
```

Ono što je rijetko, ali se ponavlja, ne prijavljuje se kao greška. Prijedlog je i dalje pretpostavka na osnovu uzorka, pa ga pročitaj prije upotrebe.

Ako API traži ključ, proslijedi odgovor iz druge komande:

```bash
curl -H "Authorization: Bearer $TOKEN" https://api.example.com/orders | npx verge-lang infer - --to zod
```

## Zadrži pravila

Bez `--to` Verge piše ugovor: kratak `.vg` fajl koji ljudi mogu da čitaju, a svaki alat da koristi.

```bash
npx verge-lang infer podaci/orders.csv -o podaci/orders.vg
npx verge-lang clean podaci/orders.csv podaci/orders.vg      # izlazni kod je 1 ako neki red ne odgovara
```

Izlazni kod zaustavlja build ili spajanje kad neko doda neispravne podatke. [`examples/check-data.yml`](../examples/check-data.yml) je gotov primjer za GitHub Actions.

Od istog ugovora nastaje veoma brza provjera sa TypeScript tipovima, za server i forme:

```bash
npm install --save-dev verge-lang
npx verge build podaci/orders.vg -o src/orders.js
```

Ručno napisan ugovor izgleda ovako:

```
schema type Booking {
  email: string where self.length >= 3
  seats: int where self >= 1 && self <= 9 else "Izaberite 1 do 9 sjedišta"
}

fn seats(input: Raw) -> int ! string {
  let b = Booking.parse(input)?   // greška se prosljeđuje pozivaocu
  b.seats
}
```

Podatak spolja ima tip `Raw`. `input.seats` prije `parse` je greška pri kompajliranju, a ne iznenađenje u produkciji.

| Komanda | Šta radi |
|---|---|
| `verge start` | otvara posrednika u pregledaču |
| `verge ask zadatak.ask tekst [--model ime]` | pita AI model i prihvata samo odgovor koji poštuje pravila |
| `verge infer podaci [--to zod\|ts\|json-schema]` | kaže šta ne valja i predlaže ugovor ili šemu |
| `verge clean podaci [pravila.vg]` | zadržava ispravne redove i ispisuje ostale |
| `verge build ulaz.vg [-o izlaz.js]` | pravi jedan ES modul bez zavisnosti i njegov `.d.ts` |
| `verge watch ulaz.vg [-o izlaz.js]` | isto, i ponovo poslije svake izmjene |
| `verge check ulaz.vg` | prijavljuje greške u ugovoru |
| `verge json-schema ulaz.vg` | ispisuje JSON Schemu |
| `verge ir ulaz.vg` | ispisuje međukod |

`podaci` je CSV ili JSON fajl, adresa, ili `-` za podatke iz druge komande. Poruke su podrazumijevano na engleskom, a `--lang me` ih prebacuje na crnogorski, i u generisanom modulu. Iz koda se jezik bira sa `compileVerge(kod, { lang: "me" })`. Potreban je Node.js 20 ili noviji.

## Šta dobijaš

- **Greške običnim riječima.** Red, kolona i razlog, a ne tehnički ispis.
- **Početak bez praznog papira.** Pravila predlaže na osnovu tvojih podataka.
- **Sređene vrijednosti.** ` Ana `, `1.250,00 €` i `5.11.2026` postaju `Ana`, `1250` i `2026-11-05`.
- **Ništa se ne gubi u tišini.** Ono što se ne može pročitati vidiš, nikad se ne briše.
- **Ista pravila svuda.** Isti `.vg` fajl provjerava tabelu, formu u pregledaču, API na serveru i odgovor AI modela.
- **Privatnost.** Sve radi na tvom računaru. Web stranica nikome ne šalje podatke.
- **Brzina.** Milioni provjera u sekundi, vidi [ispod](#brzina).

### Kada ga koristiti

| Situacija | Preporuka |
|---|---|
| Dobio si API ili CSV i treba ti šema za njega | **Verge**, `infer --to zod` |
| Provjera ili čišćenje tabele | **Verge**, bez koda |
| Tipovi za više jezika iz urednog JSON-a | quicktype |
| Isti ugovor za TypeScript i druge jezike | **Verge**: tipovi, provjera i JSON Schema iz jednog fajla |
| Pravila treba da čitaju i ljudi van tima | **Verge** |
| Provjera odgovora AI modela | **Verge** sa `verge-lang/ai`, ili Zod ako ga već koristiš |
| Nekoliko šema unutar jednog TypeScript projekta | Zod ili Valibot: nema kompajliranja |
| Opis cijelog HTTP ili gRPC API-ja | TypeSpec |

Verge ne zamjenjuje TypeScript, niti traži da napustiš Zod. Šeme podržavaju [Standard Schema](https://standardschema.dev), pa rade u alatima koji ga prihvataju, kao što su tRPC i Hono.

## Bez programiranja

![Web stranica: 9 redova čeka na liniji, a 19 je spremno](../assets/data-page.png)

1. Izaberi fajl, prevuci ga ili zalijepi tabelu.
2. Pročitaj šta koja kolona sadrži i šta odudara.
3. Ispravi redove koji čekaju na žutoj liniji. Ista greška u više redova je jedan klik.
4. Sačuvaj čistu tabelu, i pravila za sljedeći put.

Za pokretanje na svom računaru treba ti [Node.js](https://nodejs.org) 22 ili noviji:

```bash
npm install
cd apps/data
npm install && npm run dev
```

Stranica se može i besplatno objaviti na bilo kom statičkom hostingu; vidi [`apps/data`](../apps/data).

## Brzina

Verge za svaki ugovor piše posebnu provjeru, umjesto da opis tumači dok program radi. Narudžba sa tri stavke, u milionima provjera u sekundi:

| Biblioteka | Ispravno | Neispravno |
|---|---|---|
| **Verge** | **27** | 0.5 |
| Zod 4.6, `z.compile()` | 25 | 0.7 |
| Zod 4.6 | 1.8 | 0.7 |
| Valibot 1.6 | 1.1 | 0.8 |

Verge i kompajlirani Zod su praktično jednaki; redosljed se mijenja od mjerenja do mjerenja. Sve četiri vraćaju novi objekat samo sa poznatim poljima. Biblioteke koje samo pregledaju ulaz rade manje: ArkType 2.2 postiže 24, a Ajv 8 8.7. Ajv je mnogo brži na neispravnim podacima (7.8), jer se Verge tada vraća da sakupi sve greške sa putanjama.

Mjereno sa Node.js 22 na malom serveru. Tvoji brojevi će se razlikovati, pa izmjeri: `cd bench && npm install && npm start`.

`verge clean` na istom serveru obradi tabelu od milion redova (52 MB) za oko 6 sekundi.

## TypeScript i Next.js

Uz svaki `.js` fajl kompajler pravi i `.d.ts`, pa editor i `tsc` znaju tipove iz Verge šema.

Cijela aplikacija je u [`examples/nextjs`](../examples/nextjs): forma i API ruta koje dijele isti ugovor. Za svoj projekat uradi sljedeće.

U Next.js projektu instaliraj kompajler:

```bash
npm install --save-dev verge-lang concurrently
```

Dodaj skripte u `package.json`. `prebuild` i `predev` se pokreću sami prije `build` i `dev`:

```json
{
  "scripts": {
    "verge": "verge build verge/booking.vg -o generated/booking.js",
    "verge:watch": "verge watch verge/booking.vg -o generated/booking.js",
    "predev": "npm run verge",
    "prebuild": "npm run verge",
    "dev": "concurrently -k npm:verge:watch \"next dev\"",
    "build": "next build"
  }
}
```

`npm run dev` sada pokreće Next.js i Verge zajedno: kad sačuvaš `.vg` fajl, stranica i tipovi se osvježe. Ako u Verge kodu ima grešaka, ispišu se u terminalu, a aplikacija nastavlja da radi sa posljednjom ispravnom verzijom.

Zatim koristi šemu, npr. u `app/api/booking/route.ts`:

```ts
import { Booking } from "@/generated/booking";

export async function POST(request: Request) {
  const result = Booking.check(await request.json());
  if (!result.ok) return Response.json({ error: result.error }, { status: 400 });

  const { id, seats } = result.value; // id: BookingId, seats: number
  return Response.json({ id, seats });
}
```

U Vergeu se piše `Booking.parse(...)`, a u JavaScriptu `Booking.check(...)`. Imena se razlikuju namjerno: alati koji poznaju Zod očekuju da `parse` baci grešku, a ovdje se vraća `Result`.

Šema i njen tip imaju isto ime, pa `Booking` može stajati i kao tip: `function show(b: Booking)`.

| Verge | TypeScript |
|---|---|
| `int`, `float` | `number` |
| `Raw` | `unknown` |
| `Option<T>` | `T \| null` |
| `NonEmpty<T>` | `[T, ...T[]]` |
| `Result<T, E>` | `{ ok: true; value: T }` ili `{ ok: false; error: E }` |
| `schema type` | `interface` sa `readonly` poljima |
| unija | unija objekata koja se sužava preko `_tag` |
| `tag` | označen tip: običan `string` nije `BookingId`, pravi se sa `BookingId("...")` |

Tipovi ne vide `where` uslove ni razliku između `int` i `float`. Zato podatke spolja uvijek propusti kroz `check`. Tag čija osnova dozvoljava `null` ili `void` u TypeScriptu nije označen.

### Tekstovi i zbirovi

```ts
import { answer, compute, ollama } from "verge-lang/bridge";

const reply = await answer(ollama({ model: "qwen3.5:4b" }), [], "Kolika je kirija?", {
  texts: [{ name: "ugovor", text }],
});
reply.quote; // { name, line, text }

// Bez AI-ja: po svim zapisima koje adresa vrati
compute(await (await fetch("https://api.example.com/orders")).json(), { op: "sum", field: "price", where: "status = paid" });
```

`op` je `count` (broj), `sum` (zbir), `average` (prosjek), `max` ili `min`. Zapisi bez broja u tom polju se preskaču, a `counted` kaže koliko ih je uzeto.

### AI modeli

Ask fajlovi rade i iz koda: `import { loadTask, runTask, ollama } from "verge-lang/ask"`. Za punu kontrolu, sa ugovorom i svojim pitanjem, služi `verge-lang/ai`.

I odgovor modela je podatak spolja. `verge-lang/ai` šalje modelu ugovor kao JSON Schemu, provjerava odgovor i pri grešci vraća razloge da pokuša ponovo:

```ts
import { ask, ollama } from "verge-lang/ai";

const model = ollama({ model: "qwen3.5:2b", think: false });
const answer = await ask(model, Delay, `Izvuci kašnjenje: ${text}`, {
  verify: (d) => (text.includes(d.flight) ? undefined : "taj let nije u poruci"),
});

if (answer.ok) console.log(answer.value.minutes);
```

- Model vidi tekst iza `else` iz ugovora, pa ga piši kao uputstvo.
- `verify` služi za ono što ugovor ne može znati. Ispravan odgovor i dalje može biti netačan.
- `retries` je 2 ako ga ne promijeniš. Mrežne greške se bacaju i ne ponavljaju.
- Može i drugi model: umjesto `ollama(...)` proslijedi funkciju `({ messages, schema, signal }) => Promise<string>`.

Cijeli primjer je u [`examples/ai`](../examples/ai).

### VS Code

U folderu [`editors/vscode`](../editors/vscode) je ekstenzija sa bojama, greškama dok kucaš i šablonima. Kompajler je ugrađen. Instalacija iz koda:

```bash
cd editors/vscode
npm install && npm run package
code --install-extension verge-language.vsix
```

Za poruke na crnogorskom postavi `verge.language` na `me`.

### Drugi alati

Svaka šema, unija i tag nosi `~standard`, pa se direktno prosljeđuje:

```ts
t.procedure.input(Booking).query(({ input }) => input.seats);       // tRPC
app.post("/", sValidator("json", Booking), (c) => c.text("ok"));    // Hono, @hono/standard-validator
Booking["~standard"].jsonSchema.input({ target: "draft-2020-12" }); // JSON Schema
```

Provjera vraća sve greške odjednom (najviše 100), svaku sa putanjom polja, pa ih forma može prikazati pored pravog unosa.

U JSON Schemu ulaze `where` uslovi oblika `self >= 1`, `self.length <= 9` i njihove kombinacije sa `&&`. Složeniji uslovi ostaju samo u provjeri.

## Jezik

### Funkcije i varijable

Posljednji izraz je povratna vrijednost. Tačka-zarez nije obavezan.

```
fn total(price: float, count: int) -> float {
  let mut sum = price * count
  if count > 5 { sum = sum * 0.9 }
  sum
}
```

`let` je nepromjenljiv, a `let mut` promjenljiv. `if` i `match` su izrazi, pa mogu dati vrijednost: `let x = if a { 1 } else { 2 }`.

### Tipovi

| Tip | Opis |
|---|---|
| `int`, `float`, `string`, `bool`, `null`, `void` | osnovni tipovi; `int` se može koristiti kao `float` |
| `Array<T>`, `NonEmpty<T>` | niz i niz sa bar jednim elementom |
| `Map<K, V>` | mapa; prazna se pravi sa `let m: Map<string, int> = Map()` |
| `Option<T>` | vrijednost tipa `T` ili `null` |
| `Result<T, E>` | `Ok(vrijednost)` ili `Err(greška)` |
| `(A, B) -> C` | funkcija |
| `Raw` | neprovjeren podatak; može se samo proslijediti u `parse` |
| `any` | isključuje provjeru tipova |

### Šeme

`schema type` opisuje podatak i pravi funkciju `parse(Raw) -> Result<T, string>` (u JavaScriptu `check`). Uslov `where` dobija vrijednost polja kao `self`. Iza `else` ide poruka za korisnika: važi kad god je samo polje neispravno, i kad vrijednost nedostaje ili je pogrešnog tipa. Greške dublje u objektu ili nizu zadržavaju svoje poruke. Bez `else` Verge ispisuje svoju poruku, npr. `expected int`. Polja kojih nema u šemi se odbacuju, a rezultat je novi objekat.

### Tagovi

Tag razlikuje vrijednosti istog osnovnog tipa, npr. ID leta i ID putnika:

```
tag FlightId = string
tag PassengerId = string

fn gate(id: FlightId) -> string { "Gate za " + id.value }
```

`gate(PassengerId("x"))` je greška pri kompajliranju. U JavaScriptu je tag obična vrijednost, pa JSON i `===` rade normalno.

### Unije i `match`

```
type Status =
  | Confirmed
  | Waitlisted(position: int)
  | Cancelled(reason: string, by: string)

fn label(s: Status) -> string {
  match s {
    Confirmed => "potvrđeno",
    Waitlisted(p) => "mjesto " + p.toString(),
    Cancelled(c) => c.reason + " / " + c.by
  }
}
```

Varijanta sa jednim poljem daje samu vrijednost, a sa više polja objekat. Ako neka varijanta nedostaje, kompajler javlja E406. Vrijednost se pravi sa `Status.Waitlisted(3)`, a u JSON-u izgleda ovako: `{ "_tag": "Waitlisted", "position": 3 }`.

### Greške kao vrijednosti

`-> T ! E` znači da funkcija vraća `Result<T, E>`. Obična vrijednost se sama umotava u `Ok`, a `?` izlazi iz funkcije kad naiđe na `Err`.

```
fn half(a: int) -> int ! string {
  if a % 2 != 0 { return Err("neparan broj") }
  a / 2
}

fn quarter(a: int) -> int ! string { half(half(a)?)? }
```

### Lambde i pipe

```
fn double(x: int) -> int { x * 2 }
fn f(xs: Array<int>) -> Array<int> { xs.filter(x => x > 0).map(double) }
fn g(a: int) -> int { a |> double |> double }
```

### Ugrađene metode

| Tip | Članovi |
|---|---|
| `string` | `length`, `toUpperCase()`, `toLowerCase()`, `trim()`, `slice(a, b)`, `includes(s)`, `startsWith(s)`, `endsWith(s)` |
| `int`, `float`, `bool` | `toString()` |
| `Array`, `NonEmpty` | `length`, `map`, `filter`, `forEach`, `push`, `at`, `join` |
| `Map` | `size`, `get`, `set`, `has`, `keys`, `values` |
| `Option` | `isSome`, `isNone`, `map`, `unwrapOr` |
| `Result` | `ok`, `value`, `error`, `map`, `mapErr`, `unwrapOr` |

### Moduli

```
import { Money, total } from "./money"
```

Vidljiva su samo uvezena imena. Generisani fajl izvozi deklaracije ulaznog modula i ono što on proslijedi iz drugih:

```
export { Money } from "./money"
```

Tako jedan ulazni fajl može okupiti šeme iz cijelog projekta. `export ... from` ne uvodi ime u sam modul; ako ga i koristiš, dodaj i `import`.

### Dobro je znati

- `int / int` daje cijeli broj: `7 / 2` je `3`. Za decimalni rezultat jedan operand mora biti `float`.
- Dijeljenje `int` brojeva nulom, indeks izvan niza i `.value` na `Err` bacaju JavaScript grešku. Za siguran pristup koristi `at(i)`, `unwrapOr` i `?`.
- `==` poredi nizove, objekte i mape po sadržaju.
- `(` i `[` u novom redu započinju novi iskaz.
- Parametri funkcija se ne provjeravaju kad ih zove JavaScript. Za podatke iz JS-a koristi parametar tipa `Raw` i u Vergeu ga propusti kroz `parse`.

## Kako kompajler radi

```
izvorni kod → lexer → parser → resolver → checker → IR → validator → JavaScript
```

| Fajl | Uloga |
|---|---|
| `lexer.ts`, `parser.ts`, `ast.ts` | tekst u sintaksno stablo |
| `resolver.ts` | učitavanje modula i kružni importi |
| `checker.ts`, `types.ts`, `scope.ts` | provjera tipova |
| `ir/` | međukod: izgradnja, validacija, ispis i interpreter |
| `backend/javascript.ts` | generisanje JavaScripta |
| `backend/fast.ts` | brza provjera napisana posebno za svaku šemu |
| `backend/dts.ts` | generisanje `.d.ts` tipova |
| `runtime/runtime.ts` | pomoćne funkcije ugrađene u izlaz |
| `driver.ts`, `cli.ts` | API i komandna linija |
| `ai.ts` | `verge-lang/ai`: pitanja AI modelu i provjera odgovora |
| `bridge/`, `app/` | `verge-lang/bridge`: posrednik između čovjeka, AI modela i API-ja, i njegova stranica |
| `ask/` | `verge-lang/ask`: ask fajlovi, provjera po izvoru i ishod odgovora |
| `data/` | čitanje tabela, sređivanje vrijednosti i predlaganje ugovora |
| `messages.ts` | poruke na engleskom i prevodi |

Testovi izvršavaju svaki program dva puta, kao generisani JavaScript i kroz IR interpreter, i očekuju isti rezultat. Generisane tipove provjerava TypeScript kompajler.

## Kodovi grešaka

| Kodovi | Oblast |
|---|---|
| E101–E109 | sintaksa |
| E201–E205 | nepoznati ili neispravni tipovi |
| E301–E302 | izmjena bez `mut`, pristup `Raw` podatku |
| E401–E415 | provjera tipova, `match`, `?` |
| E501–E504 | moduli |
| A101–A102 | ask fajl |
| E601–E606 | interna greška kompajlera, molim prijavi je |
| W001 | ignorisan `Result` (upozorenje) |

## Šta još nedostaje

- čitanje Excela iz komandne linije (web stranica to radi)
- pravila koja porede dvije kolone ili dvije tabele
- pozivanje JavaScript i npm funkcija iz Verge koda
- petlje, `async`, generičke korisničke funkcije i `match` nad `Option` i `Result`

**Status:** eksperimentalni projekat. Jezik se još može mijenjati.

## Licenca

[MIT](../LICENSE)
