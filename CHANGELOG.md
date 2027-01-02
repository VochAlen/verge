# Changelog


## 1.25.1

Security only. Please update.

- **The page for shared answers** built the command to copy from the whole address. An address made for it could carry a command of its own into the terminal of whoever pasted it. Now only the recipe itself is taken.
- **Verge programs:** a value of type `any` led to `Function` through names that every object inherits (`constructor`), and so to any JavaScript. Only its own fields count now.
- **Keys:** over MCP, a key that an API repeated in its refusal reached the model. It is hidden now, also in other spellings. More names of keys in a pasted address are known (`sk`, `x-api-key`, `client_secret` and others).
- **Where requests go:** an OpenAPI description could send them into your own network when no key was given. Verge asks first now. `..%2F` is no way up any more, and a redirect stays in the part of the server that the key was given for.
- Control characters in links and texts from APIs no longer reach the terminal, and what `verge changed` remembers can be read only by you.
- The front page said that requests stay below the address that you connected. With a plain address they stay on its server, and the model may read other addresses there. That is said now.

## 1.25.0

A small model on your own computer now reaches the data, Verge remembers the way to an answer, and links from others are safe to open. Measured with questions that nobody had seen before, it did **not** make a small model more accurate; [all results](bench/README.md#results-so-far). What it can do and what it cannot do yet stands on the front page.

Begun with what LFM3 1.7B showed on 1 January 2027: on ten questions it was right or rightly did not know in 7 without Verge, and in none with it. It wrote `look` where it meant `call`, so Verge described the API again and again and never read it.

- **A floor for small models.** Where Verge has no way of its own, a model of less than 8 billion parameters got lost among the tools, and did worse with Verge than without it. Now it gets the data that the question points at, line by line, and one try. What it says is checked, and the page says that the model has read it by itself. When that gives nothing, or there are more records than it can see, Verge says at once "I cannot do that yet", and what it can do. Larger models go on as before. In the library: `answer(…, { small: true })`.
- A question that asks for three things is no longer answered with one figure.
- "Airline", "airport" and "Air Serbia" have nothing to do with the quality of the air.
- **Several things in one question.** "What is the sea temperature near Budva, and will the waves get higher tomorrow?" Each part goes its own short way, and Verge puts the answer together: weather of now and of the next days, sea, air, countries, distances and heights. The model only says which places are meant. When a word is not understood or a part cannot be read, nothing is answered by halves. This came out of the fourth set of questions, on which Verge had made LFM3 1.7B worse (1 right of 20, against 5 without it); see `bench/README.md`.
- **A figure has to belong to what is said of it.** That a number stands somewhere in the data was enough until now, and so "26 °C" passed for a sea of 16.1 °C. Now the unit has to fit, and the record. What a model multiplies, Verge multiplies again, and a right product is no longer turned down.
- Spans such as "between January and October 2025" and "od novembra 2024. do juna 2025."; the way from one town to another, with the codes of airports; "not paid"; "how many, and what is their total", with what was left out because it is in another currency.
- **"There is none" and "this data does not hold that"** are answers. Both say what was looked for, or what there is.
- Any amount from one currency into another, and earthquakes from any magnitude on and in one country.
- **The same question is paid for once.** What the model decided for a question is remembered on the page of `verge start`: which place is meant, which field, which figures were told. Asked again, also for another day, another number, or a place that was met before, the question needs no model: Verge reads the API anew, works it out anew and says it in plain words. No result and no question is stored. It asks the model again when the words differ, when the data offers other fields or values, when the model is another one, after 90 days without use, and on "Ask the AI all the same". An answer with an unconfirmed number, or one that does not fit the question, is not kept. In the library: `answer(…, { memory: new Memory(file, model) })`; without it nothing is remembered.
- On the page, a whole question in a conversation goes the short way too. Connecting the weather also connects the places.
- "Koliko je Beograd udaljen od Tivta?" works too when the model calls the town Belgrade.
- **Names as people say them.** "U Tivtu", "iz Podgorice", "u Herceg Novom", "u Beču": a small model made "Tivt" of "Tivtu" and then found nothing. Now Verge writes down the basic forms that a word can have, and the map decides which one is a place. Whoever asks in our language gets Tuzla in Bosnia and not the one in Türkiye.
- A search for Bar begins with Bari in Italy, and that one was taken. Now only a place with exactly this name counts, and of several the one with the most people.
- **A question in our language about data in English.** "Koliko je letova otkazano?" finds `flights` and `cancelled`, and "iz Crne Gore" finds `Montenegro`, without asking a model. "Najviše" is the most and no longer the highest.
- How far one town is from another, in a straight line, Verge works out from where they lie.
- Where records have several dates, the answer says by which one it counted. An average says how many records went into it.
- Of a search for a place, only the place that was found is shown.
- "Where will it be warmer, in Herceg Novi or in Vienna?": Verge compares and names the place. A small model gave both figures and did not say where.
- Asked in our language, a small model may answer in English. Then Verge says the figures itself, in the language of the question.
- Bar, the town, is no longer read as "bar" (at least).
- A whole request is a request, whatever the model calls it, and the name of an API is chosen from a list. The action `look` is gone.
- Where the words of a question are clear, Verge finds the way on its own, for the built-in sources and for an API of your own whose address has no parameters. The model is only asked which place or country is meant. Coordinates, country codes, currencies and days come from Verge.
- Of a list of currencies or years, only the record that the question is about is shown.
- **Verge calculates, and the model only chooses.** The words of the question decide what is worked out: how many, the sum, the average, the largest, the smallest, for each block or customer, and which of them has the most. Conditions such as "5 or more", "ispod 20" and "between 18 and 20" are taken from the words. The model only picks a field from a list, where the words leave it open, and then says the result.
- A name that the data writes in another way (Tivat, which is TIV there) is chosen by the model from the values that the data has. So is the date, where a record has several. Each word that is left over needs an explanation, or nothing is calculated.
- Delays: what lies between a planned and an actual moment, in minutes, also in conditions and in recipes: `actual_departure - scheduled_departure >= 15`. From when on something is late, only the description of the API can say.
- "The five longest", "find all", "compare for each airline", yesterday and other past days, "the next 3 days" (until now seven were counted), the present temperature where no day is named, and the GDP as a whole.
- Where a word was not understood ("not paid", "last week", "more than two"), Verge calculates nothing and leaves the way to the model as before: a wrong count looks just like a right one.
- Amounts in different currencies are worked out for each currency.
- What the model is given is short: one record or one result instead of the whole answer and a menu of actions.
- For a day to come that the data does not reach, the model is told so.
- Coordinates that do not come from a source, and an old day where the question says today, are not sent.
- **A link from somebody else reads only the public internet.** The address is checked at the moment of connecting, for every redirect, and however it is written, so a name that leads somewhere else a moment later changes nothing. An API of your own network is read only when you have connected it, at exactly that address and port. In a program: `run(fromLink(link), { trust: ["http://localhost:4010"] })`.
- An API that answers in XML, CSV or GraphQL, or that is asked too often, is told in plain words. So is a model that is busy, with the time to come back if the server says it.
- The measurement no longer counts an answer that never came as "rightly cannot know", and keeps what the model sent.

## 1.24.0

Against errors that nobody would have seen. Begun by Alen Vočanec as a trial of his own.

**Results say what they rest on**
- Each result says whether the API sent all its records: `complete`, `partial` or `unknown`. If only a part came, there is a warning; if nothing fits in that part, there is no number.
- All remarks have one form: `notices`, with a fixed `code`, a level, and one sentence in English or Montenegrin. The command writes them to stderr, so stdout holds the number and nothing else.
- Numbers that arrive as text are still read as numbers. How many is written down.

**No number instead of a wrong one**
- A value in the condition that no longer exists (`open` instead of `unpaid`) is noticed, however few records there were.
- A change of type in the condition stops the recipe. Before, text that became a number gave `0`.
- `value` needs exactly one record, at every run and not only when it is saved. Before, the first of several was taken.
- A list that used to have records and is empty now, and a record whose field is empty, are said.

**It knows when to stop**
- A question ends after 8 calls to the model, after 120 seconds (600 with a model on your own computer), or when three turns in a row bring nothing new. It then says which of these it was. In code: `most`, `seconds`, and `notice` in the reply.
- An address that was read already is not fetched again for the same question.
- Nothing is tried again on its own after a 429.

**Keys**
- When an OpenAPI description sends requests to another server, a key goes there only after you agree. In code: `connect({ ..., trust: "https://api.example.com" })`.

**Less work for the model**
- Verge picks the API itself when the words of the question are clear, and no longer sends a long list again once it was computed.
- Answers are read while they are written. A small model that ends its JSON with blanks is understood, and reading stops at once.
- An answer that cannot be read is no longer sent back whole.

**For programs that use `verge-lang/bridge`**
- `RunResult` has `notices`; `warnings` stays as it was. New: `tell`, `completeness`, `OtherServer`, and `onUsage` for `ollama` and `openai`. Both now ask for the answer as a stream.
- A number that a condition compares, and that now comes as text, was a warning and is now a `RecipeError`.

Not yet, planned for 1.24.1: protection against links from strangers that read your own network (SSRF and DNS rebinding), and clearer messages for 429, XML and GraphQL. Until then do not run such links on a server.
