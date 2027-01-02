# Verge u praksi

[English](examples.md) · [Nazad na početak](../README.me.md)

Svaki primjer je situacija, šta kucaš i šta dobiješ. API je izmišljena prodavnica, ali su izlazi stvarni. Umjesto `https://api.example.com/orders` stavi svoju adresu.

| Kada | Šta koristiš |
|---|---|
| [Počinješ sa API-jem koji ne poznaješ](#1-počinješ-sa-api-jem-koji-ne-poznaješ) | Claude Code ili Cursor |
| [Stranica pokazuje `undefined`, a juče je radila](#2-juče-je-radilo) | `changed` |
| [Hoćeš da saznaš prije korisnika](#3-saznaj-prije-korisnika) | `changed` u GitHub Actions |
| [Trebaju ti tipovi ili Zod šema](#4-tipovi-ili-zod-šema) | `infer` |
| [Podaci izgledaju čudno](#5-podaci-izgledaju-čudno) | dva reda koda, bez AI-ja |
| [Dva sistema se ne slažu](#6-dva-sistema-se-ne-slažu) | Claude Code sa dvije adrese |
| [Korisnici traže još jedan filter](#7-korisnici-traže-još-jedan-filter) | polje „Pitaj“ u tvojoj aplikaciji |
| [Isto pitanje svakog dana](#8-isto-pitanje-svakog-dana) | `save` i `run` |
| [Neko te pita za neki broj](#9-pošalji-odgovor-koji-ostaje-tačan) | `share` |

## Instalacija u Claude Code

U folderu svog projekta:

```bash
claude mcp add --transport stdio verge -- npx -y verge-lang mcp https://api.example.com/orders
claude mcp list
```

Druga komanda treba da ispiše `verge: … Connected`. Zatim pokreni `claude` i samo pitaj. Još adresa dodaješ jednu za drugom, sa razmakom između.

- Za sve tvoje projekte dodaj `--scope user` ispred `verge`. Za cijeli tim `--scope project`.
- Ako API traži ključ, poveži ga jednom na stranici (`npx verge-lang start`) i izostavi adrese iz komande. Ključ ostaje na tvom računaru i Claude ga ne vidi.
- Uklanjanje: `claude mcp remove verge`

## 1. Počinješ sa API-jem koji ne poznaješ

U Claude Code-u:

> Pogledaj API za narudžbe i napiši React tabelu za njega. Koja polja mogu biti prazna?

Claude vidi šta stvarno stiže, i da `price` ponekad nedostaje, prije nego što napiše prvi red:

```
orders: Array<{ id: number; item: string; price?: number | null; status: string; … }>
```

Dobije i upozorenje koje bi inače našao tek u produkciji:

```
record 12, seats: "3" (arrived as text, not as a number)
```

## 2. Juče je radilo

Neka Verge jednom zapamti kako API izgleda, dok sve radi:

```bash
npx verge-lang changed https://api.example.com/orders --lang me
```

Kasnije ista komanda kaže šta je drugačije:

```
api.example.com: promjene od 2026-12-29:
  ! orders[].price  nema ga više, možda je sada orders[].total
    orders[].total  novo polje
Redovi sa ! mogu pokvariti program. Ako je sve u redu, dodaj --accept.
```

Javlja polja koja su nestala ili su nova, broj koji sada stiže kao tekst, drugačije pisanje datuma, nov status i polje koje je uvijek bilo popunjeno, a sada nije. Druge vrijednosti ili više zapisa nisu promjena. U Claude Code-u možeš pitati „Da li se API za narudžbe promijenio?“ i koristi se isto pamćenje.

Bez adrese gleda sve API-je koje si povezao na stranici.

## 3. Saznaj prije korisnika

Čuvaj zapamćeno stanje u projektu i dodaj fajl u Git:

```bash
npx verge-lang changed https://api.example.com/orders -o api.seen.json
```

Zatim neka GitHub pogleda svakog jutra. Ako nešto može pokvariti program, posao pada i GitHub ti šalje mejl:

```yaml
# .github/workflows/api.yml
name: Da li se API promijenio?
on:
  schedule: [{ cron: "0 5 * * *" }]
  workflow_dispatch:
jobs:
  look:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 22 }
      - run: npx -y verge-lang changed https://api.example.com/orders -o api.seen.json
        env:
          VERGE_KEY: ${{ secrets.API_KEY }} # samo ako API traži ključ; šalje se kao Bearer token
```

Kad riješiš promjenu, pokreni komandu sa `--accept` i ponovo sačuvaj fajl u Git. U njemu su nazivi polja i kratki tekstovi koji se stalno ponavljaju, npr. statusi. Nema ključa ni adrese.

## 4. Tipovi ili Zod šema

```bash
npx verge-lang infer https://api.example.com/orders --to ts
```

```ts
export interface Row {
  // Whole number, from 1 to 40.
  id: number;
  // Whole number, from 10 to 49. Missing in 1 row.
  price: number;
  // Text, one of open, paid, sent.
  status: "open" | "paid" | "sent";
  // Sometimes arrives as text: "3". This refuses it.
  seats: number;
}
```

`--to zod` daje šemu koja i provjerava podatke. Napravljena je od onoga što je sada stiglo, pa je pregledaj prije nego što se osloniš na nju.

## 5. Podaci izgledaju čudno

Poslije uvoza, ili u testu. Bez AI-ja, pa je brzo i besplatno:

```ts
import { compute, warnings } from "verge-lang/bridge";

const data = await (await fetch("https://api.example.com/orders")).json();

warnings(data, "me"); // [ 'zapis 12, seats: "3" (stigao kao tekst, a ne kao broj)' ]
compute(data, { op: "sum", field: "price", where: "status = paid" }).result; // 377
```

## 6. Dva sistema se ne slažu

```bash
claude mcp add --transport stdio verge -- npx -y verge-lang mcp https://api.example.com/orders https://warehouse.example.com/v1/stock
```

> Šta je naručeno, a nema ga na zalihama?

Isti podatak se može različito zvati: `item` u jednom, `sku` u drugom. Za to služi AI, a brojanje se prepušta Verge-u.

Isto važi za testno i produkciono okruženje: daj obje adrese i pitaj u čemu je razlika.

## 7. Korisnici traže još jedan filter

Jedno polje „Pitaj“ umjesto sljedećih pet filtera. Cijela serverska strana je u [README-u](../README.me.md#2-u-svojoj-aplikaciji). Pitanja kojima odgovara:

- „Koje narudžbe od prošle sedmice još nisu plaćene?“
- „Ko je ovog mjeseca naručio najviše meda?“
- „Koji tenderi za IT opremu ističu do petka?“

Nije za ekran koji mora da se otvori odmah: odgovor traje nekoliko sekundi. Odgovara iz onoga što adresa vrati, pa mu daj adresu koja vraća sve o čemu korisnik može pitati.

## 8. Isto pitanje svakog dana

Jednom poveži API i AI na stranici (`npx verge-lang start`). Zatim:

```
> npx verge-lang save "Koliko narudžbi nije plaćeno?" as neplacene --lang me
Odgovor: Nije plaćeno 13 narudžbi.
Recept: 13
Sačuvano u verge.recipes.json. Od sada bez AI-ja: npx verge-lang run neplacene
```

Verge pokaže odgovor AI-ja pored rezultata recepta, i kaže ako ne može da utvrdi da li se slažu. U Claude Code-u samo reci: „Sačuvaj ovo pitanje kao neplacene.“

- `npx verge-lang run neplacene` ispiše `13`, a kasnije `10` ili `0`. Bez imena nabraja recepte.
- Dani se pomjeraju. „Ove sedmice“ je uvijek tekuća sedmica, jer u receptu piše `{week_start}`, a ne datum.
- Za API sa ključem `run` uzima ključ koji si povezao na stranici. Na serveru postavi `VERGE_KEY`, ili u kodu: `run(recepti.neplacene, { keys: { orders: { as: "bearer", value: token } } })`.

Kad API više nema ono na čemu recept počiva, nema ni broja, a izlazni kod je 1:

```
Nema rezultata: API se promijenio i recept bi mogao da pogriješi.
! orders[].status  nema ga više
Pitaj ponovo da ga obnoviš: npx verge-lang save "Koliko narudžbi nije plaćeno?" as neplacene
```

Recept može da broji, izlista, sabere, nađe prosjek, najveće ili najmanje, ili pročita jednu vrijednost. Ne može da upari zapise iz dva API-ja, da koristi trenutni sat, niti da procjenjuje. Za to svaki put pitaj AI.

## 9. Pošalji odgovor koji ostaje tačan

Broj u poruci zastari čim se nešto promijeni. Umjesto njega pošalji recept:

```bash
npx verge-lang share neplacene --lang me
```

- U prijavi greške: „Pada kad je ovo iznad 100“, sa linkom na trenutni broj.
- U README-u, ili u razgovoru sa timom.
- U tekstu koji piše AI: link koji svako može otvoriti i provjeriti. U Claude Code-u `save_recipe` vrati i link.

Na tvojoj stranici `<verge-answer>` ispiše broj kao običan tekst, pa izgleda kao tekst oko njega. `every` je u sekundama, najmanje 10. Kad se API ne može pročitati ili se promijenio, pokazuje „–“ a ne stari broj, i dobije atribut `failed`, koji možeš iskoristiti u CSS-u.

```html
<script type="module" src="https://cdn.jsdelivr.net/npm/verge-lang@1.25.0/docs/verge.js"></script>
<verge-answer link="https://vochalen.github.io/verge/#r=…" every="60"></verge-answer>
```

**Šta je u linku:** pitanje, adresa, nazivi korišćenih polja, a za polja iz uslova i kratak spisak vrijednosti koje se ponavljaju, npr. statusi. Nema ključa ni odgovora. Ko ima link može ovo da pročita, pa ne šalji ono što niko ne treba da vidi.

**API sa ključem** ne radi na stranici. Drugi mogu da pokrenu link sa svojim ključem, kad povežu taj API sa `npx verge-lang start`. Link nikad ne dobije ključ koji nije povezan baš za tu adresu.

**Tvoja stranica za linkove:** stavi fajlove `index.html` i `page.js` iz `docs/` na bilo koji statički hosting i koristi `--url https://primjer.me/odgovori/`.
