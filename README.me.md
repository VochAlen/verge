<img src="assets/logo.svg" alt="" width="64">

# Verge

[English](README.md)

**Zalijepi jednu adresu i tvoj AI zna da koristi taj API. Bez pisanja alata, šeme i opisa.**

Zatim zalijepi potpuno drugačiji API. Tvoj AI sada zna da koristi oba, i dalje bez ijednog reda koda, i to u istom odgovoru.

U Claude Code-u, sa dva tvoja API-ja:

```bash
claude mcp add --transport stdio verge -- npx -y verge-lang mcp https://api.example.com/orders https://api.other.com/v1/stock
```

Sada pitaj običnim riječima. Verge sam sazna šta koji API vraća, pusti AI da napiše zahtjeve i provjeri brojeve iz odgovora prema podacima.

## Stvaran odgovor

![Dva stvarna odgovora, na crnogorskom i na engleskom, na pitanje: Koji je bio najjači zemljotres ove sedmice? Jačine 5,8, 216 km jugoistočno od Lorengaua, Papua Nova Gvineja, 27. decembra 2026. Izvor: earthquake.usgs.gov](assets/example.png)

Adresa je vratila 92 zemljotresa. Model, i to besplatan, vidio je prvih 6; najjači među njima bio je 5,3 i to bi bio njegov odgovor. Umjesto toga je tražio da Verge izračuna po svih 92. Za ovaj API niko nije pisao kod: Verge je dobio njegovu adresu i jednu rečenicu o njemu.

## Probaj

Potreban je [Node.js](https://nodejs.org) 20 ili noviji.

**Kao stranica na tvom računaru**, sa [Ollamom](https://ollama.com) ili bilo kojim modelom iza adrese u OpenAI stilu, npr. OpenRouter:

```bash
npx verge-lang start
```

Devet izvora bez ključa dodaje se jednim klikom: vrijeme, more, vazduh, mjesta, kursna lista, zemljotresi, države, tehnološke vijesti i npm. Možeš i zalijepiti tekst, npr. ugovor, i pitati o njemu.

**U Claude Code-u**, sa API-jima koje si povezao na stranici, i onima koji traže ključ:

```bash
claude mcp add --transport stdio verge -- npx -y verge-lang mcp
```

**U Cursoru**, u `.cursor/mcp.json`:

```json
{ "mcpServers": { "verge": { "command": "npx", "args": ["-y", "verge-lang", "mcp"] } } }
```

Adrese možeš i navesti iza `mcp`, kao u prvom primjeru. Tada se koriste samo one.

**U svom programu:**

```ts
import { answer, connect, ollama } from "verge-lang/bridge";

const narudzbe = await connect({ name: "narudžbe", url: "https://api.example.com/orders" });
const odgovor = await answer(ollama({ model: "qwen3.5:4b" }), [narudzbe], "Koliko narudžbi nije plaćeno?");

odgovor.text;        // odgovor
odgovor.steps;       // zahtjevi koje je poslao i šta je stiglo
odgovor.unconfirmed; // brojevi iz odgovora kojih nema u podacima
```

Odgovor važi samo za ono što adresa vrati. Ako u njoj stoji `?limit=20`, ili API šalje stranicu po stranicu, to je tih 20 narudžbi, a ne sve.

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
| Model ne zna, a ipak odgovori. | Može reći da API-ji to nemaju, i to se računa kao dobar odgovor. |
| Jedna narudžba ima `"seats": "3"`, a jedna `-4`. Saznaš tek u produkciji. | `zapis 7, seats: "3" (stigao kao tekst, a ne kao broj)` |
| Agent sa tvojim ključem mogao bi i da briše. | Samo GET, samo ispod adrese koju si dao. Ključevi nikad ne idu pred model. |

Za rad ne treba nijedan drugi paket.

## Šta ne radi

- **Ne upisuje.** Ne šalje narudžbe i ništa ne mijenja. To je namjerno.
- **Ne dokazuje da je odgovor tačan.** Dokazuje da brojevi postoje u podacima. Model i dalje može izabrati pogrešan ili tražiti da se izbroji pogrešna stvar, zato su podaci uvijek vidljivi.
- **Samo JSON.** Za XML i GraphQL postoje bolji alati.
- **Nije najbolji izbor za veliki API sa dobrim OpenAPI opisom** u koji želiš i da upisuješ. Za to postoje posebni MCP serveri.
- Izabrani model vidi pitanje, podatke i tekstove koje zalijepiš. Sa Ollamom na tvom računaru ostaju na njemu. Povezuj samo API-je kojima vjeruješ: tekst iz jednog mogao bi navesti model da nešto pošalje drugom.
- Ključevi su u `~/.verge/settings.json`, kao običan tekst koji može čitati samo tvoj korisnik.

## Više

- [Vodič](docs/guide.me.md): podaci iz teksta, Zod šeme od API-ja, čišćenje tabela, ugovori, Next.js
- [Verge Ask](standard/README.md): nacrt standarda o tome šta se računa kao odgovor

[MIT](LICENSE) · autor Alen Vočanec, Tivat
