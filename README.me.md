<img src="assets/logo.svg" alt="" width="64">

# Verge

[English](README.md)

**Omogućava da AI čita tvoje API-je. Daš mu adresu i o podacima pitaš običnim riječima.**

Ne pišeš alat, šemu i opis za svaki API. Zalijepiš jednu adresu, zatim potpuno drugačiju, i AI zna da koristi obje, čak i u istom odgovoru. Verge samo čita, a brojeve iz odgovora provjerava prema onome što je API poslao.

> **Ti:** Koje narudžbe nemaju cijenu i koja je najveća?\
> **Verge:** sazna šta API vraća → pusti AI da napiše zahtjev → broji i poredi po svim zapisima → provjeri odgovor

## Prepusti to malom modelu

Verge nije mali AI. On omogućava da mali AI odgovori na pitanja o živim podacima koja se inače šalju velikom, jer je posao podijeljen:

| Posao | Ko ga radi |
|---|---|
| Razumije pitanje | AI, može i mali |
| Zna činjenice | API, do ovog trenutka |
| Broji i provjerava | Verge, tačno |
| Ponavlja sjutra | recept, bez AI-ja |

Veliki model troši snagu i na ono što ne mora: da pamti činjenice i računa napamet. A ono što se ponavlja ne košta više ništa: ako hiljadu ljudi otvori odgovor koji si poslao kao link, model je radio jednom.

Primjer sa običnog računara: na pitanje o najjačem zemljotresu sedmice, model od 3 GB (`qwen3.5:2b`) je odustao, iako je API bio povezan. Sada Verge takvom modelu ostavlja samo izbore koji imaju smisla, i isti model je doveo do tačnog odgovora: 5,8, kod Lorengaua. U svojoj rečenici je i dalje pogriješio stranu svijeta. Recept, koji Verge računa iz podataka, nije. Jedan primjer nije mjerenje, zato postoji [test od 20 pitanja](bench/README.md) koji možeš pokrenuti sa svojim modelom.

Važi za ono što postoji u nekom API-ju i što se može pročitati, izbrojati ili uporediti. Za savjet, pisanje i razmišljanje i dalje treba model koji je u tome dobar.

## Gdje možeš da ga koristiš

### 1. Dok programiraš

Claude Code ili Cursor vidi šta tvoj API stvarno vraća, umjesto da pogađa nazive polja. U Claude Code se instalira jednom komandom, a provjerava sa `claude mcp list`:

```bash
claude mcp add --transport stdio verge -- npx -y verge-lang mcp https://api.example.com/orders https://api.other.com/v1/stock
```

Zatim pitaj, bez kopiranja JSON-a u chat:

- „Koje narudžbe nemaju cijenu?“
- „Napiši TypeScript tip za ovaj odgovor.“
- „Zašto se zbir na ovoj stranici ne slaže sa API-jem?“
- „Šta je naručeno, a nema ga na zalihama?“ Za ovo su potrebna oba API-ja.

Usput prijavi i zapise koji odskaču od ostalih: `zapis 7, seats: "3" (stigao kao tekst, a ne kao broj)`.

<details><summary>Cursor</summary>

U `.cursor/mcp.json`:

```json
{ "mcpServers": { "verge": { "command": "npx", "args": ["-y", "verge-lang", "mcp", "https://api.example.com/orders"] } } }
```

</details>

### 2. U svojoj aplikaciji

Većina aplikacija ima API i ekrane pune filtera. Dodaj im jedno polje „Pitaj“. Uz Next.js, ovo je cijela serverska strana:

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

„Koji tenderi za IT opremu ističu ove sedmice i koji je najveći?“ postaje jedna rečenica umjesto pet filtera. Jedno pitanje je obično dva do četiri poziva modela, pa odgovor traje nekoliko sekundi. Ako umjesto `openai(...)` staviš `ollama({ model: "qwen3.5:4b" })`, pitanje i podaci ne idu nijednom modelu sa strane.

Odgovor važi samo za ono što adresa vrati. Ako API šalje stranicu po stranicu, to je jedna stranica, a ne sve.

### 3. Pitaj jednom, poslije radi bez AI-ja

Većina pitanja se ponavlja svakog dana. Neka AI jednom nađe put, a Verge ga zapamti:

```bash
npx verge-lang save "Koliko narudžbi nije plaćeno?" as neplacene --lang me
npx verge-lang run neplacene
```

```
13
```

Ako sjutra tri budu plaćene, ista komanda kaže `10`. Pamti se put, a ne broj: svaki put se API čita iznova. Ne košta ništa, ne treba ključ za model i svaki put računa na isti način. U tvojoj aplikaciji:

```ts
import { run } from "verge-lang/bridge";
import recepti from "./verge.recipes.json" with { type: "json" };

const { value } = await run(recepti.neplacene);
```

Ako se API promijeni tako da bi broj mogao biti pogrešan, dobiješ razlog, a ne broj. Recepti su u jednom malom fajlu, bez ključeva, koji možeš pročitati i čuvati u Gitu. [Više o receptima](docs/examples.me.md#8-isto-pitanje-svakog-dana)

### 4. Pošalji odgovor kao link

```bash
npx verge-lang share neplacene --lang me
```

Ko god otvori link, vidi odgovor **tog trenutka**, a ne kopiju tvog: bez AI-ja, bez instalacije i bez naloga. **[Otvori jedan: najjači zemljotres u posljednjih 7 dana](https://vochalen.github.io/verge/#r=rZLbbtQwEIZfJfqvXSdZARG-4aIXPECLkFitkNNMDm0Su57JbpdV3h05pexSqrKVkGzJnn_m8xx8wJYCd26EyRXuJ2JZLvjaWkl2lhNpKWEJbmyIJSEbpL2f7B0lrl40b1mSIqnsnj9Bge2WKhisstWHi3x1sfp4nWcmi0tnWfYNCj_cSDD4cn0JBW-DMMz6gN6W1MPgpcegYH0Xg64-X0GhtBwRrYhnk6ZHRz1xw7px2wUtLQxOVE5roird5jpLeRoGG_bpO_3--47oTjfkbtmNUHAeBoN9gELdUR_L8cF5CtIR68E2sc7W7WDWp4Lv7U3M9MQk3UDYKIgt-5hwTVamQPxE5meIR_Z5TCYaYQ5_DHDXRttrzf_V7wPidvUS5QMxjbKc667v4wBzBdl7WlxdeUs3UZ5nBf27hvMBfcd_ha83T4DiBFAcAcULGRTPEPrYl_9LWyZxPnGchpLC68THUZ7PFHr4R47LT3g7UKF2YYBBZYUSO1bJAprned7MPwE)**

Cijeli recept stoji u linku, pa iza njega nema servera. To su podaci, a ne kod: može samo da pročita jednu adresu i da računa. Isti broj stavi na bilo koju stranicu, uvijek svjež:

```html
<script type="module" src="https://cdn.jsdelivr.net/npm/verge-lang@1.23.0/docs/verge.js"></script>
<verge-answer link="https://vochalen.github.io/verge/#r=…" every="60"></verge-answer>
```

Verge ne pravi link za adresu u tvojoj mreži, ni za adresu u kojoj je ključ. Neki API-ji ne dozvoljavaju da ih čitaju druge stranice; link tada radi sa `npx verge-lang run "<link>"`. [Više o linkovima](docs/examples.me.md#9-pošalji-odgovor-koji-ostaje-tačan)

### 5. Bez programiranja

```bash
npx verge-lang start --lang me
```

Otvara se stranica na tvom računaru, gdje povežeš API-je i pitaš. Devet izvora bez ključa dodaje se jednim klikom: vrijeme, more, vazduh, mjesta, kursna lista, zemljotresi, države, tehnološke vijesti i npm. Možeš i zalijepiti tekst, npr. ugovor, i pitati o njemu. Radi sa [Ollamom](https://ollama.com) ili bilo kojim modelom iza adrese u OpenAI stilu, npr. OpenRouter.

API-ji koje ovdje povežeš, i oni koji traže ključ, dostupni su i u editoru: koristi `verge-lang mcp` bez adresa.

### 6. Kad se promijeni API koji nije tvoj

Pokreni ovo jednom dok sve radi, i ponovo kad nešto prestane:

```bash
npx verge-lang changed https://api.example.com/orders --lang me
```

```
  ! orders[].price  nema ga više, možda je sada orders[].total
    orders[].total  novo polje
```

Redovi sa `!` mogu pokvariti program i tada komanda vraća grešku. Zato može i da [radi svakog jutra u GitHub Actions](docs/examples.me.md#3-saznaj-prije-korisnika) i javi ti prije nego što primijete korisnici.

### 7. Bez ikakvog AI-ja

Šema iz živog API-ja, i šta ne valja u njegovim podacima:

```bash
npx verge-lang infer https://api.example.com/orders --to zod
```

**[Devet primjera iz prakse](docs/examples.me.md)**, svaki sa onim što kucaš i što dobiješ.

Potreban je [Node.js](https://nodejs.org) 20 ili noviji. Za rad ne treba nijedan drugi paket.

## Stvaran odgovor

![Dva stvarna odgovora, na crnogorskom i na engleskom, na pitanje: Koji je bio najjači zemljotres ove sedmice? Jačine 5,8, 216 km jugoistočno od Lorengaua, Papua Nova Gvineja, 27. decembra 2026. Izvor: earthquake.usgs.gov](assets/example.png)

Adresa je vratila 92 zemljotresa. Model, i to besplatan, vidio je prvih 6; najjači među njima bio je 5,3 i to bi bio njegov odgovor. Umjesto toga je tražio da Verge izračuna po svih 92. Za ovaj API niko nije pisao kod: Verge je dobio njegovu adresu i jednu rečenicu o njemu.

## Šta dobijaš

| Bez Verge-a | Sa Verge-om |
|---|---|
| Za svaki API pišeš alat, šemu i opis. | Zalijepiš jednu adresu koja radi. OpenAPI opis pomaže, ali nije obavezan. |
| Za drugi API isti posao iz početka. | Zalijepiš drugu adresu. |
| Model kaže „oko 17 stepeni“, a ti vjeruješ ili ne. | Svaki broj se traži u onome što je API poslao. Pogrešan se vraća modelu, a ako ostane, dobiješ upozorenje. |
| „U Tivtu je toplije.“ | Traži se da navede brojeve: 9,8 °C prema −0,4 °C. |
| Model napamet sabira dugačku listu. | Verge sam broji, sabira i nalazi najveće ili najmanje, i to po svim zapisima koji su stigli. |
| Trideset API-ja u jednom upitu zbuni mali model. | Prvo izabere nekoliko koji odgovaraju pitanju i vidi samo njih. |
| Pitaš o ugovoru i nadaš se. | Vidiš mjesto u tekstu i broj reda. Ako toga nema u tekstu, odgovor se odbija. |
| Isto pitanje svakog dana troši poziv modela. | Pita se jednom. Poslije recept radi bez AI-ja. |
| Model ne zna, a ipak odgovori. | Može reći da API-ji to nemaju, i to se računa kao dobar odgovor. |
| Jedna narudžba ima `"seats": "3"`, a jedna `-4`. Saznaš tek u produkciji. | `zapis 7, seats: "3" (stigao kao tekst, a ne kao broj)` |
| Agent sa tvojim ključem mogao bi i da briše. | Samo GET, samo ispod adrese koju si dao. Ključevi nikad ne idu pred model. |

## Šta ne radi

- **Ne upisuje.** Ne šalje narudžbe i ništa ne mijenja. To je namjerno.
- **Ne dokazuje da je odgovor tačan.** Dokazuje da brojevi postoje u podacima. Model i dalje može izabrati pogrešan ili tražiti da se izbroji pogrešna stvar, zato su podaci uvijek vidljivi.
- **Samo JSON.** Za XML i GraphQL postoje bolji alati.
- **Nije najbolji izbor za veliki API sa dobrim OpenAPI opisom** u koji želiš i da upisuješ. Za to postoje posebni MCP serveri.
- Izabrani model vidi pitanje, podatke i tekstove koje zalijepiš. Sa Ollamom na tvom računaru ostaju na njemu. Povezuj samo API-je kojima vjeruješ: tekst iz jednog mogao bi navesti model da nešto pošalje drugom.
- Ključevi su u `~/.verge/settings.json`, kao običan tekst koji može čitati samo tvoj korisnik.

## Više

- [Primjeri iz prakse](docs/examples.me.md)
- [Vodič](docs/guide.me.md): podaci iz teksta, Zod šeme od API-ja, čišćenje tabela, ugovori, Next.js
- [Verge Ask](standard/README.md): nacrt standarda o tome šta se računa kao odgovor

[MIT](LICENSE) · autor Alen Vočanec, Tivat
