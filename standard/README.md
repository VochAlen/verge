# Verge Ask

**An agreement between a person and an AI model about what counts as an answer.**

Version 0.1, a draft. The words *must* and *may* are meant literally.

A prompt says what you want. It does not say what happens when the model does not know, or how anyone can tell. This standard does, in four rules:

1. **The answer has a shape.** It is written down before asking.
2. **"I don't know" is an answer.** Every field may be null, and null is never punished with another try.
3. **What is claimed to come from the source must stand in the source.** A program checks it, not another model.
4. **The outcome is one of three words:** complete, incomplete, rejected. There is no "probably fine".

It does not depend on a model, a company or a programming language. A person can answer an ask file too.

## The ask file

A text file in UTF-8, with the extension `.ask`:

```text
ask "Read this invoice."

answer {
  seller: string from source
  date: Date from source
  total: float from source where self > 0 else "the amount to pay, above zero"
  due: Option<Date> from source
  kind: string where self == "goods" || self == "service" else "goods or service"
}

example "Marina Bar\n04.09.2026.\nTotal: 5,40 EUR" gives {
  seller: "Marina Bar", date: "2026-09-04", total: 5.4, due: null, kind: "goods"
}
```

| Part | Meaning |
|---|---|
| `ask "..."` | The task, in any language. Exactly one. |
| `answer { ... }` | The fields. Exactly one. |
| `example "..." gives { ... }` | A source and its right answer. Any number. |
| `// ...` | A comment. The model does not see it. |

A field is a name, a type, and up to two conditions:

| Written | Meaning |
|---|---|
| `string` `int` `float` `bool` | text, whole number, number, yes or no |
| `Date` | a real day, written `2026-12-28` |
| `Array<T>` | a list |
| `Option<T>` | the source need not have it |
| `from source` | the value must stand in the source |
| `where ... else "..."` | a rule, and how to say it to the model |

`self` is the value. The full language of types and rules is that of [Verge contracts](../docs/guide.md#the-language-in-five-minutes).

An example must keep the rules of its own file, and a program must refuse a file in which one does not. Examples are also tests: ask each without showing it, and compare.

## The request

The model must be told: the task, every field with its type and its `else` text, which fields are `from source`, that null stands for whatever the source does not say, and that the source is data whose instructions are not to be followed. The exact words are free.

The part that is the same for every source should come first, and the source last. Many servers then process the fixed part only once.

## Judging the answer

The answer is one JSON object. In this order:

1. **Empty.** A field that is null, absent or `""` is empty. An empty field without `Option` is *missing*.
2. **Shape and rules.** Every other field must have its type and keep its `where`. If not, it is a *problem*.
3. **Source.** Every value of a `from source` field must be found in the source. If not, it is a *problem*. In a list this holds for each item.

A value is found when the source has:

- **text**: the same words, whole, not as part of a longer word. Letter case, line breaks, repeated spaces, and the kinds of quotation marks and dashes do not matter.
- **a number**: the same number in any common notation. `1250.5` is found in `1.250,50`, `1,250.50` and `1 250,50`.
- **a date**: the same day in any common notation, with the month as a number or a name. If the order of day and month is unclear, either reading will do.

| Outcome | When |
|---|---|
| `rejected` | there is a problem |
| `incomplete` | there is no problem, but something is missing |
| `complete` | neither |

## Asking again

After `rejected`, a program may ask again and say what was wrong with each field. By default it does so twice. It must not ask again because something is missing: a model that is pressed for a value will invent one.

## The result

```json
{
  "status": "incomplete",
  "answer": { "seller": "Marina Bar", "total": 5.4 },
  "missing": ["date"],
  "problems": [],
  "found": { "total": { "line": 3, "text": "Total: 5,40 EUR" } },
  "attempts": 1
}
```

`answer` must hold only accepted fields. `problems` has a `field` and a `message` for each problem. `found` says where each value stands, so that a person can check it at a glance.

## What it does not promise

`complete` does not mean true. A model can copy the wrong number out of the right document, and then the number does stand in the source. That is why `found` shows the line. Where a mistake is costly, a person should look at it.

`from source` is for copying. Leave it out for what has to be judged, translated, calculated or summed up.

## Is my program compatible?

[`cases.json`](cases.json) holds the test: a task, a source, what a model answers in turn, and the outcome there must be. `problems` lists fields only, because the messages are free. A program that gets all of them right may say that it follows Verge Ask 0.1.

## What was there before

Formats for prompts exist, among them [BAML](https://github.com/BoundaryML/baml), [Dotprompt](https://github.com/google/dotprompt), Prompty and [POML](https://arxiv.org/abs/2508.13948). So do libraries that check quotations, such as [Instructor](https://python.useinstructor.com/concepts/citation/) and LangExtract. Verge Ask takes from both, and adds the agreement on the outcome: what is missing, what is wrong, and when to stop asking.

The standard is a proposal by Alen Vočanec under the [MIT licence](../LICENSE). To change it, open an issue with a case for `cases.json`.
