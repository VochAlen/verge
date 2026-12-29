import { test } from "node:test";
import assert from "node:assert/strict";
import { decode, readMatrix, readText, toField } from "../data/table.js";
import { detectFormats, isMissing, readDate, readNumber } from "../data/tidy.js";
import { Rule, proposeRule, proposeRules, writeContract } from "../data/rules.js";
import { loadContract } from "../data/check.js";
import { explain } from "../data/explain.js";
import { IRInterpreter } from "../ir/ir-interpreter.js";
import { translator } from "../messages.js";
import { writeCsv, writeJson } from "../data/write.js";

const eq: (a: unknown, b: unknown, m?: string) => void = assert.deepEqual;
const EU = { decimal: ",", dates: "dmy" } as const;
const US = { decimal: ".", dates: "mdy" } as const;

test("CSV: delimiters, quotes, line numbers, blank lines", () => {
  const t = readText('\uFEFFName;Note\r\nAna;"a;b ""x""\r\nsecond line"\r\n\r\n;\r\nIvo;c');
  eq(t.delimiter, ";");
  eq(t.columns, [{ name: "Name", field: "Name" }, { name: "Note", field: "Note" }]);
  eq(t.rows, [["Ana", 'a;b "x"\r\nsecond line'], ["Ivo", "c"]]);
  eq(t.numbers, [2, 6]);
  eq(readText("a,b\n1,\"2,5\"\n3,4").rows, [["1", "2,5"], ["3", "4"]]);
  eq(readText("a\tb\n1\t2").delimiter, "\t");
  eq(readText("sep=|\na|b\n1|2").rows, [["1", "2"]]);
  eq(readText("only\n1\n2").rows, [["1"], ["2"]]);
  eq(readText("1,2\n3,4", false).columns.map((c) => c.name), ["Column 1", "Column 2"]);
  eq(readText("a,b\n1\n1,2,3").rows, [["1", "", ""], ["1", "2", "3"]]);
  assert.throws(() => readText("  \n"), { reason: "empty" });
});
test("names become fields, encodings are recognised", () => {
  eq(["Datum rođenja", "E-mail", "2nd", "€", "seatCount"].map(toField), ["datum_rodjenja", "e_mail", "_2nd", "column", "seatCount"]);
  eq(readText("a b,A-B,a b\n1,2,3").columns.map((c) => c.field), ["a_b", "a_b_2", "a_b_3"]);
  eq(decode(new Uint8Array([0xe8, 0xe6, 0x9e])), "čćž");
  eq(decode(new Uint8Array([0xff, 0xfe, 0x61, 0])), "a");
});
test("JSON: wrapped lists, one value per line, plain values", () => {
  const t = readText('{"meta":{"n":2},"data":{"flights":[{"no":"JU1","gate":4},{"no":"JU2","x":null}]}}');
  eq(t.columns.map((c) => c.name), ["no", "gate", "x"]);
  eq(t.rows, [["JU1", 4, null], ["JU2", null, null]]);
  eq(readText('{"a":1}\n{"a":2}\n').rows, [[1], [2]]);
  eq(readText("[1,2]").rows, [[1], [2]]);
  eq(readText('[["a","b"],[1,2]]').rows, [[1, 2]]);
  assert.throws(() => readText("{oops"), { reason: "json" });
  assert.throws(() => readText("[]"), { reason: "noRecords" });
});
test("numbers in both styles", () => {
  const cases: [string, number | undefined, number | undefined][] = [ // text, with comma, with dot
    ["1.250,50 €", 1250.5, 1250.5], ["1,250.50", 1250.5, 1250.5], ["1.250", 1250, 1.25], ["1,250", 1.25, 1250], ["12,5", 12.5, 12.5], ["0,125", 0.125, 0.125],
    ["1 250", 1250, 1250], ["$3", 3, 3], ["-7", -7, -7], ["1.250.000", 1250000, 1250000], ["12.34.56", undefined, undefined], ["1,2,3", undefined, undefined],
    ["12 EUR", 12, 12], ["1e5", undefined, undefined], ["", undefined, undefined], ["2 apples", undefined, undefined], ["12,3456", 12.3456, 12.3456],
  ];
  for (const [s, comma, dot] of cases) { eq(readNumber(s, ","), comma, s); eq(readNumber(s, "."), dot, s); }
});
test("missing words and near misses", () => {
  eq(["", "  ", "-", "N/A", " null ", "nema", "—", "\u00a0—\u00a0"].map(isMissing), Array(8).fill(true));
  eq(["nemam", "0", "--", "none.", "čeka"].map(isMissing), Array(5).fill(false));
  eq([readNumber("007", "."), readNumber("_1", "."), readNumber("€ 5", "."), readDate("1.1.2026", "dmy")?.text, readDate("20260101", "dmy")], [7, undefined, 5, "2026-01-01", undefined]);
});
test("dates in many forms, and none that do not exist", () => {
  const d = (s: unknown, order: "dmy" | "mdy" = "dmy") => readDate(s, order)?.text;
  eq(["5.11.2026", "05. 11. 2026.", "5/11/2026", "2026-11-05", "2026-1-5"].map((s) => d(s)), ["2026-11-05", "2026-11-05", "2026-11-05", "2026-11-05", "2026-01-05"]);
  eq(d("5/11/2026", "mdy"), "2026-05-11");
  eq(d("5.11.2026", "mdy"), "2026-11-05");
  eq(["31.2.2026", "29.2.2027", "13/13/2026", "2026-11-05 25:00", "soon"].map((s) => d(s)), [undefined, undefined, undefined, undefined, undefined]);
  eq(d("29.2.2028"), "2028-02-29");
  eq(d("5.11.2026 7:05"), "2026-11-05T07:05:00");
  eq(d("2026-11-05T07:05:09.123Z"), "2026-11-05T07:05:09Z");
  eq(d(new Date(Date.UTC(2026, 10, 5))), "2026-11-05");
});
test("detects how a file writes numbers and dates, and says when it cannot", () => {
  const f = (csv: string) => detectFormats(readText(csv));
  eq(f("a;b\n1.250;1/13/2026\n12,5;2/3/2026"), { decimal: ",", dates: "mdy", unsure: { decimal: false, dates: false } });
  eq(f("a;b\n1.250;1/2/2026"), { decimal: ".", dates: "dmy", unsure: { decimal: true, dates: true } });
  eq(f("a;b\nx;y").unsure, { decimal: false, dates: false });
});

const people = ["Name;Mail;Seats;Price;Day;Status;Phone;Note",
  ...Array.from({ length: 20 }, (_, i) => ` P${i} ;p${i}@x.me;${i % 4 + 1};1.2${i % 10}0,50 €;${i + 1}.11.2026;${i % 3 ? "paid" : "open"};067${i};${i % 2 ? "" : "n"}`),
  "Eva;eva.x.me;two;12,00;31.02.2026;payed;0671;", ";z@x.me;-1;5,00;2026-11-03;paid;0672;"].join("\n");

test("proposes rules that catch the odd ones out", () => {
  const table = readText(people);
  const formats = detectFormats(table);
  const rules = proposeRules(table, formats);
  eq(rules.map((r) => [r.field, r.kind, r.required]), [["Name", "string", true], ["Mail", "email", true], ["Seats", "int", true], ["Price", "float", true], ["Day", "Date", true], ["Status", "string", true], ["Phone", "string", true], ["Note", "string", false]]);
  eq(rules[5].choices, ["paid", "open"]);
  const loaded = loadContract(writeContract(rules, "en"), "en");
  assert.ok("contract" in loaded, JSON.stringify(loaded));
  const results = table.rows.map((r) => loaded.contract.check(r, table, formats));
  eq(results.slice(0, 20).filter((r) => r.problems.length > 0), []);
  eq(results[0].value, { Name: "P0", Mail: "p0@x.me", Seats: 1, Price: 1200.5, Day: "2026-11-01", Status: "open", Phone: "0670", Note: "n" });
  eq(results[0].tidied, 3);
  eq(results[20].problems.map((p) => [p.field, p.reason, p.message]), [["Mail", "rule", "Must be an email address"], ["Seats", "rule", "Must be a whole number, 0 or more"], ["Day", "rule", "Must be a real date"], ["Status", "rule", "Must be one of: paid, open"]]);
  eq(results[21].problems.map((p) => [p.field, p.reason]), [["Name", "missing"], ["Seats", "rule"]]);
});
test("a slip made twice is not a choice, and round amounts are not whole numbers", () => {
  const many = (...pairs: [string, number][]) => pairs.flatMap(([s, n]) => Array<string>(n).fill(s));
  const choices = (list: string[]) => proposeRules(readText(["x,y", ...list.map((s) => `${s},1`)].join("\n")), US)[0].choices;
  eq(choices(many(["confirmed", 20], ["waiting", 6], ["confimed", 2], ["Confirmed", 2])), ["confirmed", "waiting"]);
  eq(choices(many(["A1", 20], ["A2", 5])), ["A1", "A2"]);
  eq(choices(many(["single", 10], ["double", 5])), ["single", "double"]);
  eq(proposeRules(readText("p;q\n25,00;1.250\n50,00 €;2.000"), EU).map((r) => r.kind), ["float", "int"]);
});
test("codes stay text, small samples must agree, empty columns are optional", () => {
  const kinds = (csv: string) => proposeRules(readText(csv), EU).map((r) => r.kind + (r.required ? "" : "?"));
  eq(kinds("zip,card,mix,none,flag\n85320,1234567890123456,1,,da\n01000,1234567890123457,x,,ne\n85000,1234567890123458,3,,da"), ["string", "string", "string", "string?", "bool"]);
});

const rule = (r: Partial<Rule>): Rule => ({ field: "a", skip: false, kind: "string", required: true, min: "", max: "", choices: [], message: "", ...r });
const run = (r: Partial<Rule>, cell: unknown, formats: typeof EU | typeof US = EU) => {
  const [compiled, interpreted] = [undefined, IRInterpreter.loadRuntime(translator("en"))].map((runtime) => runWith(r, cell, formats, runtime));
  eq(compiled, interpreted);
  return compiled;
};
const runWith = (r: Partial<Rule>, cell: unknown, formats: typeof EU | typeof US, runtime: unknown) => {
  const source = writeContract([rule(r)], "en");
  const loaded = loadContract(source, "en", runtime);
  assert.ok("contract" in loaded, source + JSON.stringify(loaded));
  const { value, problems } = loaded.contract.check([cell], { columns: [{ name: "a", field: "a" }], rows: [], numbers: [], kind: "csv" }, formats);
  return value ? value.a : problems.map((p) => `${p.reason}:${p.message}`).join();
};
test("every kind of rule works, required and optional", () => {
  eq(run({ kind: "int", min: "1", max: "9" }, "10"), "rule:Must be a whole number from 1 to 9");
  eq(run({ kind: "int", min: "1", max: "9", required: false }, ""), null);
  eq(run({ kind: "int", min: "1", max: "9", required: false }, "0"), "rule:Must be a whole number from 1 to 9");
  eq(run({ kind: "int" }, "x"), "type:expected int");
  eq(run({ kind: "float", min: "0,5" }, "0,4"), "rule:Must be a number, 0.5 or more");
  eq(run({ kind: "float", min: "0.0000001" }, 1), 1);
  eq(run({ kind: "float", min: "abc" }, "-4"), -4);
  eq(run({ kind: "bool" }, "Da"), true);
  eq(run({ kind: "Date", min: "2026-01-01" }, "31.12.2025"), "rule:Must be 2026-01-01 or later");
  eq(run({ kind: "Date", max: "1.2.2026" }, "1/2/2026"), "2026-02-01");
  eq(run({ kind: "Date", required: false }, ""), null);
  eq(run({ kind: "DateTime", max: "2026-02-01" }, "1.2.2026 23:59"), "2026-02-01T23:59:00");
  eq(run({ kind: "email" }, "a@b.c"), "a@b.c");
  eq(run({ choices: ['a "b"', "c\\d"] }, 'a "b"'), 'a "b"');
  eq(run({ choices: ["a"], message: "Pick\n\"a\"" }, "b"), 'rule:Pick\n"a"');
  eq(run({}, 67123), "67123");
});
test("an unreadable optional date is a problem, not an empty value", () => {
  assert.match(String(run({ kind: "Date", required: false }, "31.2.2026")), /rule:Must be a real date/);
});
test("an unreadable date without a rule is named as a date", () => {
  const loaded = loadContract("tag Date = string schema type Row { a: Option<Date> }", "en");
  assert.ok("contract" in loaded);
  const table = readMatrix([["a"], ["soon"]]);
  eq(loaded.contract.check(table.rows[0], table, EU).problems.map((p) => [p.reason, p.expected]), [["type", "date"]]);
});
test("nested JSON keeps its shape and names the bad place", () => {
  const table = readText('{"rows":[{"id":1,"legs":[{"to":"BEG","min":60}],"o":{"a":1}},{"id":2,"legs":[],"o":{"a":null}}]}');
  const source = writeContract(proposeRules(table, US), "en");
  assert.match(source, /legs: Array<\{ to: string, min: int \}>/);
  assert.match(source, /o: \{ a: Option<int> \}/);
  const loaded = loadContract(source, "en");
  assert.ok("contract" in loaded);
  eq(loaded.contract.check(table.rows[0], table, US).problems, []);
  eq(loaded.contract.check([1, [{ to: 5, min: "x" }], { a: 1 }], table, US).problems.map((p) => p.message), ["0.min: expected int"]);
});
test("own contracts: errors, missing columns, extra columns, no schema", () => {
  const bad = loadContract("schema type Row { a: nope }", "me");
  assert.ok("errors" in bad && bad.errors[0].message.includes("Nepoznat tip"));
  assert.ok("errors" in loadContract("fn f() -> int { 1 }", "en"));
  const loaded = loadContract("schema type Row { a: int, b: string } schema type Z { q: int }", "en");
  assert.ok("contract" in loaded);
  const table = readMatrix([["a", "zzz"], ["1", "2"]]);
  eq(loaded.contract.check(table.rows[0], table, US).problems.map((p) => [p.field, p.column, p.reason]), [["b", -1, "missing"]]);
});
test("a date in a spreadsheet cell and results as text", () => {
  const table = readMatrix([["d", "n"], [new Date(Date.UTC(2026, 10, 5)), 1.5], [null, null], [new Date(Date.UTC(2026, 10, 6)), 2]]);
  eq(table.numbers, [2, 4]);
  eq(proposeRules(table, US).map((r) => r.kind), ["Date", "float"]);
  eq(writeCsv(["a", "b;"], [[1.5, 'x "y"'], [null, true]], { delimiter: ";", decimal: "," }), '\uFEFFa;"b;"\r\n1,5;"x ""y"""\r\n;true\r\n');
  eq(writeJson([{ m: new Map([["a", 1]]) }]), '[\n  {\n    "m": {\n      "a": 1\n    }\n  }\n]\n');
});

test("explains each column in plain words", () => {
  const csv = ["seats,email,day,status,code,age", ...Array.from({ length: 24 }, (_, i) => `${i % 9 + 1},${i > 21 ? "" : `p${i}@x.me`},${i + 1}.11.2026,${i % 2 ? "paid" : "open"},C${i % 5},${i === 3 ? 400 : 20 + i}`), "two,bad,soon,payd,C1,30"].join("\n");
  const table = readText(csv);
  const formats = detectFormats(table);
  const say = (lang: "en" | "me") => {
    const rules = proposeRules(table, formats);
    const loaded = loadContract(writeContract(rules, lang), lang);
    assert.ok("contract" in loaded);
    return explain(table, rules, table.rows.map((r) => loaded.contract.check(r, table, formats)), formats, lang);
  };
  eq([...say("en").values()].map((n) => n.text), [
    "Whole number, from 1 to 9. Does not fit: “two”.", "Email address, every value is different. Missing in 2 rows. Does not fit: “bad”.",
    "Date, from 2026-11-01 to 2026-11-24. Does not fit: “soon”.", "Text, one of open, paid. Does not fit: “payd”.", "Text, one of C1, C0, C2, C3, C4.", "Whole number, from 20 to 43. Far from the others: “400”.",
  ]);
  eq(say("me").get("email")!.text, "E-mail adresa, sve vrijednosti su različite. Nedostaje u 2 reda. Ne odgovara: “bad”.");
  eq(say("en").get("seats")!.range, { min: "1", max: "9" });
  const rules = proposeRules(table, formats);
  const noted = writeContract(rules, "en", new Map([["seats", "Whole\nnumber"]]));
  assert.match(noted, /\n  \/\/ Whole number\n  seats: int/);
  assert.ok("contract" in loadContract(noted, "en"));
});

test("what is rare but real is not called a mistake", () => {
  const formats = { decimal: ".", dates: "ymd" } as unknown as Parameters<typeof proposeRule>[2];
  const many = (n: number, v: unknown) => Array.from({ length: n }, () => v);
  // Kinds of airport in the OurAirports list: large ones are about one in seventy.
  const kinds = proposeRule("type", [...many(500, "small_airport"), ...many(250, "heliport"), ...many(10, "large_airport"), "smal_airport"], formats);
  assert.deepEqual(kinds.choices, ["small_airport", "heliport", "large_airport"]);
  // Amsterdam lies below sea level, and so do dozens of other airports.
  const heights = Array.from({ length: 1000 }, (_, i) => i);
  assert.equal(proposeRule("elevation", [...heights, ...many(12, -11)], formats).min, "");
  assert.equal(proposeRule("width", [...heights, -1, -1], formats).min, "0");
  assert.equal(proposeRule("size", [...heights, ...many(12, 2.5)], formats).kind, "float");
  // Empty in one row of twenty is how the source works; empty in one of a thousand is an oversight.
  assert.equal(proposeRule("city", [...heights, ...many(50, "")], formats).required, false);
  assert.equal(proposeRule("city", [...heights, ...many(2, "")], formats).required, true);
  assert.deepEqual(proposeRule("egg", [...many(80, "Zone 5"), ...many(14, "Zone 2")], formats).choices, ["Zone 5", "Zone 2"]);
  // Many different exceptions mean the column was never a list.
  assert.deepEqual(proposeRule("status", [...many(150, "Yes"), ...many(20, "Part of FR"), "International", "In contention", "Antarctica", "Crown dependency"], formats).choices, []);
});
