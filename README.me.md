<img src="assets/logo.svg" alt="" width="64">

# Verge

[English](README.md)

**AI razumije. Verge provjerava.**

Poveži AI, i mali na svom računaru, sa JSON API-jem i pitaj običnim riječima. Ne pišeš ni alat, ni šemu, ni opis. Verge čita podatke, broji i poredi, i provjerava da li brojevi iz odgovora zaista stoje u podacima. Pitanje koje je uspjelo se pamti: sljedeći put na njega odgovara bez AI-ja, iz novih podataka. A kad Verge nešto još ne umije, [to i kaže](#šta-umije-danas).

```bash
npx verge-lang start
```

To otvara stranicu na tvom računaru sa devet gotovih izvora, kao što su vrijeme, kursna lista i zemljotresi. Treba ti [Node.js](https://nodejs.org) 20 ili noviji. Verge ne povlači nijedan drugi paket.

## Zašto Verge postoji

AI modeli dobro razumiju pitanje. Pouzdan rad sa podacima je nešto drugo: pogrešno prebroje zapise, preskoče uslov, uzmu pogrešno polje, ili daju broj koji djeluje tačno, a ne stoji nigdje u izvoru.

Zato je posao podijeljen:

| Posao | Ko ga radi |
|---|---|
| Razumijevanje pitanja | AI, a često je dovoljan i mali |
| Izbor izvora | Verge, kad su riječi jasne. Inače AI |
| Činjenice | API, stanje ovog trenutka |
| Čitanje, filtriranje, brojanje, poređenje | Verge, za [vrste pitanja koje su niže](#šta-umije-danas) |
| Provjera brojeva u odgovoru | Verge, [koliko se to može provjeriti](#šta-ne-radi) |
| Isto pitanje sjutra | Verge, putem koji pamti, ili recept, bez AI-ja |

**Neka AI tumači. Neka običan program računa. Neka podaci potvrde odgovor.**

## Šta umije danas

| | Na primjer |
|---|---|
| **Da nađe podatak** u devet gotovih izvora | Kolika će biti najviša temperatura sjutra u Tivtu? |
| **Više stvari odjednom** o vremenu, moru, vazduhu, mjestima i državama | Kolika je temperatura mora kod Budve i hoće li talasi sjutra biti viši? |
| **Da preračuna novac i izmjeri razdaljinu** | Koliko je 250 USD u dinarima? Koliko je Beograd udaljen od Tivta? |
| **Da izbroji, sabere, nađe prosjek, najveće i najmanje** nad zapisima tvog API-ja, uz uslove, za neki period ili po grupama | Koliko je letova iz Tivta za Beograd otkazano od maja do avgusta 2025? |
| **Da kaže da takvih nema**, ili da tog podatka nema | Koliko su goriva potrošili? |
| **Da razumije naš jezik** i kad su podaci na engleskom | Koliko je narudžbi otkazano? |

**Šta još ne umije.** Procente unutar grupe, medijanu i tabele sa više podataka za svaku državu ili kupca. Na takvo pitanje o dugoj listi, uz mali model dobiješ „Ovo još ne umijem“. Veliki model dobija sve alate i često nađe put, ali taj put mu niko nije pripremio. Jedan opšti način računanja nad tabelama je ono što slijedi.

Ako mali model nešto sam pročita iz podataka, stranica to kaže. Tada je Verge provjerio da ti brojevi postoje, a **ne** i da su izabrani pravi.

## Radi li sa mojim API-jem?

| | |
|---|---|
| **Da** | Na GET zahtjev odgovara JSON-om, bez ključa ili sa stalnim ključem: Bearer, u zaglavlju ili u adresi. |
| **Samo djelimično** | Šalje stranicu po stranicu. Tada odgovor važi **samo za ono što je adresa vratila**. Verge to kaže kad API pokaže, ali ne pokaže svaki. |
| **Ne** | Prijava preko OAuth-a, tokeni koji se sami obnavljaju, GraphQL, XML, POST, ili bilo šta što upisuje. |

To je namjerno: samo GET, samo JSON, samo ono što adresa vrati. Ništa se ne može greškom promijeniti ili obrisati.

## Kako nastaje odgovor

1. Verge iz riječi pitanja pročita ono što one sigurno kažu: izvor, dane, uslove i šta treba izračunati. Ostalo kaže AI, na primjer na koje se mjesto misli.
2. Verge zatraži podatke, i to samo sa servera koji si dao.
3. Verge broji, sabira ili poredi nad svim zapisima koji su stigli. Kad riječi nijesu jasne, AI odluči šta treba izračunati, a račun i tada radi Verge.
4. Svaki broj iz odgovora mora stajati u podacima od kojih je odgovor napravljen, i to sa svojom jedinicom. Ako ne stoji, vraća se AI-ju. Ako i dalje ostane, dobiješ upozorenje, ili ne dobiješ odgovor.
5. Vidiš odgovor, adrese, podatke i ono što je Verge izračunao.

![Dva stvarna odgovora, jedan na crnogorskom i jedan na engleskom, na pitanje koji je bio najjači zemljotres ove sedmice: jačina 5,8, 216 km jugoistočno od Lorengaua, Papua Nova Gvineja, 27. decembra 2026. Izvor: earthquake.usgs.gov](assets/example.png)

Adresa je vratila 92 zemljotresa, a modelu, jednom besplatnom, pokazano je prvih 6. Najjači među njima bio je 5,3. On je zatražio da Verge računa nad sva 92, i izašlo je 5,8. To je jedan primjer, a ne dokaz; [mjerenja su niže](#koliko-je-pouzdan).

## Pitaj jednom, poslije bez AI-ja

Na stranici se to dešava samo. Pamti se ono što je AI odlučio za neko pitanje. Kad ga opet postaviš, i za drugi dan ili mjesto koje je već upoznao, odgovor stiže bez AI-ja, iz podataka pročitanih u tom trenutku. Ne čuvaju se ni odgovor ni pitanje, a jedno dugme sve zaboravi.

U skripti put sačuvaj pod imenom:

```bash
npx verge-lang save "Koliko narudžbi nije plaćeno?" as neplacene
npx verge-lang run neplacene
```

```
13
```

Sjutra ista komanda kaže `10`, ako su tri plaćene. Recept čuva put, a ne odgovor. Svako pokretanje iznova čita API, ne košta ništa i uvijek računa na isti način.

**A ako se API promijeni?** Tada umjesto broja dobiješ razlog, ili broj sa upozorenjem:

```
0
! Nijedan zapis u polju status više nema "unpaid". Sada postoji: "open", "paid".
```

<details>
<summary><b>Kako izgleda recept</b></summary>


To su podaci, a ne kod. Piše šta da se pročita i šta da se izbroji:

```json
{
 "version": 1,
 "question": "Koliko narudžbi ovog mjeseca nije plaćeno?",
 "saved": "2026-12-29T10:00:00.000Z",
 "zone": "Europe/Podgorica",
 "parts": [
  {
   "label": "unpaid",
   "api": "shop",
   "base": "https://api.example.com",
   "path": "/orders?from={month_start}",
   "op": "count",
   "where": "status = 'unpaid'",
   "table": "",
   "fields": ["status"],
   "had": { "records": 30, "fitted": 20 },
   "seen": {
    "version": 1,
    "when": "2026-12-29T10:00:00.000Z",
    "parts": {
     "[].status": { "of": 30, "present": 30, "filled": 30, "types": { "text": 30 }, "choices": ["paid", "unpaid"] }
    }
   }
  }
 ]
}
```

`{month_start}` pri svakom pokretanju postaje prvi dan tekućeg mjeseca. `had` govori koliko je zapisa bilo i koliko ih je odgovaralo, a `seen` kako su podaci izgledali kad je recept sačuvan; ostala polja su ovdje izostavljena. U njemu nema zapisa ni odgovora, ali ima onih nekoliko vrijednosti koje se u polju ponavljaju, kao što su `paid` i `unpaid`. Pogledaj ih prije nego što fajl objaviš.

</details>

<details>
<summary><b>Svaka promjena, i šta tada uradi <code>run</code></b></summary>


| Šta se promijenilo | Šta uradi `run` | Izlazni kod |
|---|---|---|
| Polja koje recept koristi više nema, ili je preimenovano | Nema broja, samo razlog | 1 |
| Nešto u uslovu je druge vrste, ili se datumi pišu drugačije | Nema broja, samo razlog | 1 |
| Trebalo je pročitati jednu vrijednost, a sada odgovara više zapisa | Nema broja, samo razlog | 1 |
| Ništa ne odgovara, a API kaže da ima više nego što je poslao | Nema broja, samo razlog | 1 |
| Vrijednosti iz uslova više nema, npr. `open` umjesto `unpaid` | `0` **i upozorenje** koje navodi vrijednosti koje sada postoje | 0 |
| U listi je ranije bilo zapisa, a sada je prazna | `0` **i upozorenje** | 0 |
| API ima više zapisa nego što je poslao, ili je stigao tačno okrugao broj, npr. 100 | Broj **i upozorenje** da možda važi samo za jednu stranicu | 0 |
| Ništa ne odgovara, a API ne kaže da li su to svi zapisi | `0` ili `nema`, uz napomenu o tome | 0 |
| Brojevi stižu kao tekst | Broj. Koliko ih je pretvoreno, piše u `notices` | 0 |
| Novo polje koje recept ne koristi | Broj, kao i prije | 0 |
| API ne odgovara ili odbija | Nema broja, samo razlog | 2 |

Izgleda ovako:

```
0
! Nijedan zapis u polju status više nema "unpaid". Sada postoji: "open", "paid".
```

Broj ide na stdout, a sve ostalo na stderr, pa program koji čita broj dobije samo broj. U tvojoj aplikaciji `run` baca `RecipeError` tamo gdje nema broja. Inače je u `notices` lista sa stalnim kodom, npr. `VERGE-DATA-PARTIAL`, a `parts[0].completeness.status` je `complete`, `partial` ili `unknown`. `unknown` je čest, jer većina API-ja to ne kaže.

</details>

## Gdje ga možeš koristiti

### 1. Dok programiraš

Claude Code ili Cursor vidi šta tvoj API stvarno vraća, umjesto da pogađa imena polja:

```bash
claude mcp add --transport stdio verge -- npx -y verge-lang mcp https://api.example.com/orders https://api.other.com/v1/stock
```

Zatim pitaj, bez kopiranja JSON-a u razgovor: „Koje narudžbe nemaju cijenu?“, „Napiši TypeScript tip za ovaj odgovor.“, „Šta je naručeno, a nema ga na stanju?“

<details><summary>Cursor</summary>

U `.cursor/mcp.json`:

```json
{ "mcpServers": { "verge": { "command": "npx", "args": ["-y", "verge-lang", "mcp", "https://api.example.com/orders"] } } }
```

</details>

### 2. U svojoj aplikaciji

Dodaj jedno polje „Pitaj“ na ekran pun filtera. Sa Next.js-om je ovo cijela serverska strana:

```bash
npm install verge-lang
```

```ts
// app/api/ask/route.ts
import { answer, connect, openai } from "verge-lang/bridge";

const model = openai({
  url: "https://openrouter.ai/api/v1",
  model: "naziv-modela",
  key: process.env.OPENROUTER_KEY,
});

export async function POST(request: Request) {
  const { question } = await request.json();
  const orders = await connect({
    name: "orders",
    url: "https://my-app.com/api/orders",
    // Token prijavljenog korisnika, da niko ne može pitati o tuđim podacima.
    key: { as: "bearer", value: request.headers.get("authorization")?.replace("Bearer ", "") ?? "" },
  });
  const reply = await answer(model, [orders], question, { lang: "me" });
  return Response.json({ text: reply.text, unconfirmed: reply.unconfirmed }); // brojevi kojih nema u podacima
}
```

Jedno pitanje obično traži jedan do četiri poziva modelu, a neka ne traže nijedan. Sa `ollama({ model: "qwen3.5:4b" })` umjesto `openai(...)`, pitanje i podaci ne idu nijednom spoljnom modelu.

Sačuvanom receptu model uopšte ne treba:

```ts
import { run } from "verge-lang/bridge";
import recipes from "./verge.recipes.json" with { type: "json" };

const { value, notices } = await run(recipes.neplacene);
```

### 3. Pošalji odgovor kao link

```bash
npx verge-lang share neplacene
```

Ko ga otvori, vidi odgovor **tog trenutka**, a ne tvoju kopiju: bez AI-ja, bez instalacije, bez naloga. **[Otvori jedan: najjači zemljotres u posljednjih 7 dana](https://vochalen.github.io/verge/#r=rZLbbtQwEIZfJfqvXSdZARG-4aIXPECLkFitkNNMDm0Su57JbpdV3h05pexSqrKVkGzJnn_m8xx8wJYCd26EyRXuJ2JZLvjaWkl2lhNpKWEJbmyIJSEbpL2f7B0lrl40b1mSIqnsnj9Bge2WKhisstWHi3x1sfp4nWcmi0tnWfYNCj_cSDD4cn0JBW-DMMz6gN6W1MPgpcegYH0Xg64-X0GhtBwRrYhnk6ZHRz1xw7px2wUtLQxOVE5roird5jpLeRoGG_bpO_3--47oTjfkbtmNUHAeBoN9gELdUR_L8cF5CtIR68E2sc7W7WDWp4Lv7U3M9MQk3UDYKIgt-5hwTVamQPxE5meIR_Z5TCYaYQ5_DHDXRttrzf_V7wPidvUS5QMxjbKc667v4wBzBdl7WlxdeUs3UZ5nBf27hvMBfcd_ha83T4DiBFAcAcULGRTPEPrYl_9LWyZxPnGchpLC68THUZ7PFHr4R47LT3g7UKF2YYBBZYUSO1bJAprned7MPwE)**

Recept stoji u samom linku, pa iza njega nema servera. [Stavi isti broj na bilo koju stranicu, i još o linkovima](docs/examples.me.md#9-pošalji-odgovor-koji-ostaje-tačan)

### 4. Kad se promijeni API koji nije tvoj

```bash
npx verge-lang changed https://api.example.com/orders
```

```
  ! orders[].price  nema ga više, možda je sada orders[].total
    orders[].total  novo polje
```

Prvo pokretanje pamti, sljedeća porede. Može da [radi svakog jutra u GitHub Actions](docs/examples.me.md#3-saznaj-prije-korisnika) i da ti javi prije nego što korisnici primijete.

### 5. Bez ikakvog AI-ja

Zod šema iz živog API-ja, i šta u podacima nije u redu:

```bash
npx verge-lang infer https://api.example.com/orders --to zod
```

**[Devet primjera iz prakse](docs/examples.me.md)**, svaki sa onim što kucaš i što dobiješ.

## Koliko je pouzdan?

Istom modelu postavljamo ista pitanja o istim podacima, sa Verge-om i bez njega, i objavljujemo šta ispadne, i kad nije laskavo:

| Šta je mjereno | Rezultat |
|---|---|
| Sam Verge, sa receptima koje je napisao čovjek, na živim podacima, dva dana | 19 od 19 tačno, oba puta |
| Veliki model (Nemotron 3.5 Super VL) na Verge-u 1.23, 9 pitanja | 9 od 9 tačno ili opravdano „ne može se znati“, **i sa Verge-om i bez njega** |
| Vrlo mali model (LFM3 1.7B) na laptopu, 24 svakodnevna pitanja po kojima Verge nije pravljen | **Sa** Verge-om 14 tačno, bez njega 15. Pogrešno: sa njim 2, bez njega 6 |
| Isti model, 20 pitanja iz više dijelova | **Sa** Verge-om 1 tačno, bez njega 5 |
| Isti model, 20 pitanja za analitičara | **Sa** Verge-om 0 tačno, bez njega 1 |
| Istih 20 ponovo, kad je ugrađeno „Ovo još ne umijem“ | Tačno 0 i sa njim i bez njega. Pogrešno: sa Verge-om 0, bez njega 5. Na 18 je Verge rekao da to ne umije, ili ne umije pouzdano |

Tri mjerenja prije posljednjeg rađena su na probnim verzijama 1.25, svaki put pitanjima koja niko nije vidio dok je Verge pravljen, i svako je pokazalo šta nedostaje. To je zatim ugrađeno. Na istih dvadeset pitanja iz više dijelova sljedeća verzija je odgovorila tačno na sva, ali to ništa ne dokazuje: popravljana je gledajući ih.

Zato ovo **ne** pokazuje da Verge čini model tačnijim. Pokazuje da Verge tačno računa kad je put ispravan, i da sada radije kaže „Ovo još ne umijem“ nego nešto pogrešno. Objavljena su sva pitanja, svi odgovori i greške koje smo našli u sopstvenom ocjenjivanju. [Kako se mjeri, i kako da probaš sa svojim modelom](bench/README.md)

## Bezbjednost

- **Samo čita.** Svaki zahtjev je GET, na server koji si povezao, i nigdje drugo. Uz OpenAPI opis, samo ispod adrese koju on navodi; ako je to drugi server, Verge prvo pita kad si dao ključ ili kad je taj server u tvojoj mreži. Uz običnu adresu, model može čitati i **druge adrese istog servera**, sa ključem koji si dao. Zato daj ključ koji može da čita samo ono što smije.
- **Ključevi** se nikad ne pokazuju modelu i nikad nijesu u receptu ni u linku. Nalaze se u `~/.verge/settings.json`, kao običan tekst koji možeš čitati samo ti (Windows to ne sprovodi). Preusmjeravanje nikad ne nosi ključ na drugi server, a za OpenAPI opis koji vodi na drugi server prvo te pita.
- **Svako pitanje ima kraj:** najviše 8 poziva AI-ju i 120 sekundi (600 ako model radi na tvom računaru), a i ranije ako ne napreduje.
- **Lokalna stranica** sluša samo na `127.0.0.1` i odbija zahtjeve sa drugim imenom servera ili bez njenog tokena.
- **Link od nepoznatog** smije čitati samo javne adrese. Ime se provjeri jednom i veza ide baš na tu adresu, pa se poslije ne može pretvoriti u adresu iz tvoje mreže (SSRF, DNS rebinding).
- **To ne važi za** recepte iz fajla i adrese koje sam povežeš, jer su one tvoja odluka. Stranica koja u pregledaču otvara podijeljeni link ne može da provjeri imena, pa tu važe pravila samog pregledača.

Našao si propust? Javi ga [privatno na GitHubu](https://github.com/VochAlen/verge/security/advisories/new).

## Šta ne radi

- **Ne dokazuje da je odgovor tačan.** Provjerava da su brojevi u podacima. Model i dalje može uzeti pogrešan, ili dati da se izbroji pogrešna stvar. Zato se podaci uvijek vide.
- **Model još može sam da prebroji kratku listu.** Ono što je izračunao Verge, u koracima je označeno sa „izračunao Verge“. Ako te oznake nema, uradio je model.
- **Može se zapamtiti i ono što je jednom pogrešno odlučeno.** Verge ne pamti ništa što se ne slaže sa pitanjem, ali ne može vidjeti svaku grešku. „Ipak pitaj AI“ odlučuje iznova.
- **Model koji izabereš vidi** pitanje, podatke i tekst koji zalijepiš. Uz Ollamu na tvom računaru, sve ostaje kod tebe. Poveži samo API-je kojima vjeruješ: tekst iz nekog od njih može zavesti model.
- Za savjete, pisanje i zaključivanje i dalje treba model koji je u tome dobar. A za veliki API u koji hoćeš i da upisuješ postoje MCP serveri napravljeni za to.

## Još

- [Primjeri iz prakse](docs/examples.me.md)
- [Vodič](docs/guide.me.md): podaci iz teksta, Zod šeme iz API-ja, čišćenje tabela, ugovori, Next.js
- [Šta je novo u svakoj verziji](CHANGELOG.md)
- [Verge Ask](standard/README.md): nacrt standarda za to šta se računa kao odgovor

[MIT](LICENSE) · napravio Alen Vočanec u Tivtu
