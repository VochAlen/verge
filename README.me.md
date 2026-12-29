<img src="assets/logo.svg" alt="" width="64">

# Verge

[English](README.md)

**Povezuje bilo koji AI sa bilo kojim API-jem i provjerava odgovor prema podacima.**

![Stvaran odgovor na pitanje kolika je temperatura mora i koliki su talasi: 14,9 °C i 0,04 m. Ispod su zahtjev koji je Verge poslao i JSON koji je stigao.](assets/example.png)

Verge je imao jednu adresu API-ja za vrijeme i jednu za more. Ni za jedan niko nije pisao kod. Sam je izabrao pravi, napisao zahtjev i pokazao odakle su brojevi.

## Probaj

Potreban je [Node.js](https://nodejs.org) 20 ili noviji.

**Kao stranica na tvom računaru**, sa [Ollamom](https://ollama.com) ili bilo kojim modelom iza adrese u OpenAI stilu, npr. OpenRouter:

```bash
npx verge-lang start
```

**U Claude Code-u:**

```bash
claude mcp add --transport stdio verge -- npx -y verge-lang mcp
```

**U Cursoru**, u `.cursor/mcp.json`:

```json
{ "mcpServers": { "verge": { "command": "npx", "args": ["-y", "verge-lang", "mcp"] } } }
```

API-ji koje povežeš na stranici dostupni su i u editoru. Za jedan projekat možeš ih i navesti: `verge-lang mcp https://api.example.com/orders?limit=20`.

**U svom programu:**

```ts
import { answer, connect, ollama } from "verge-lang/bridge";

const narudzbe = await connect({ name: "narudžbe", url: "https://api.example.com/orders?limit=20" });
const odgovor = await answer(ollama({ model: "qwen3.5:4b" }), [narudzbe], "Koliko narudžbi nije plaćeno?");

odgovor.text;        // odgovor
odgovor.steps;       // zahtjevi koje je poslao i šta je stiglo
odgovor.unconfirmed; // brojevi iz odgovora kojih nema u podacima
```

## Šta dobijaš

| Bez Verge-a | Sa Verge-om |
|---|---|
| Za svaki API pišeš alat, šemu i opis. | Zalijepiš jednu adresu koja radi. OpenAPI opis pomaže, ali nije obavezan. |
| Model kaže „oko 17 stepeni“, a ti vjeruješ ili ne. | Svaki broj se traži u onome što je API poslao. Pogrešan se vraća modelu, a ako ostane, dobiješ upozorenje. |
| „U Tivtu je toplije.“ | Traži se da navede brojeve: 9,8 °C prema −0,4 °C. |
| Model ne zna, a ipak odgovori. | Može reći da API-ji to nemaju, i to se računa kao dobar odgovor. |
| Jedna narudžba ima `"seats": "3"`, a jedna `-4`. Saznaš tek u produkciji. | `zapis 7, seats: "3" (stigao kao tekst, a ne kao broj)` |
| Agent sa tvojim ključem mogao bi i da briše. | Samo GET, samo ispod adrese koju si dao. Ključevi nikad ne idu pred model. |

Za rad ne treba nijedan drugi paket.

## Šta ne radi

- **Ne upisuje.** Ne šalje narudžbe i ništa ne mijenja. To je namjerno.
- **Ne dokazuje da je odgovor tačan.** Dokazuje da brojevi postoje u podacima. Model i dalje može izabrati pogrešan, zato su podaci uvijek vidljivi.
- **Samo JSON.** Za XML i GraphQL postoje bolji alati.
- **Nije najbolji izbor za veliki API sa dobrim OpenAPI opisom** u koji želiš i da upisuješ. Za to postoje posebni MCP serveri.
- Izabrani model vidi pitanje i podatke. Povezuj samo API-je kojima vjeruješ: tekst iz jednog mogao bi navesti model da nešto pošalje drugom.
- Ključevi su u `~/.verge/settings.json`, kao običan tekst koji može čitati samo tvoj korisnik.

## Više

- [Vodič](docs/guide.me.md): podaci iz teksta, Zod šeme od API-ja, čišćenje tabela, ugovori, Next.js
- [Verge Ask](standard/README.md): nacrt standarda o tome šta se računa kao odgovor

[MIT](LICENSE) · autor Alen Vočanec, Tivat
