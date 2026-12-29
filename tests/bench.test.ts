import { test } from "node:test";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";

test("the judge of the 20 questions", async () => {
  const { judge, QUESTIONS } = await import(pathToFileURL(resolve("bench/questions.mjs")).href) as { judge: (a: string, t: number, q: string, near: () => number) => string; QUESTIONS: { id: string; en: string; me: string; data: string }[] };
  const cases: [string, number, string, number, string][] = [["Najjači je bio 5,8, 27. decembra 2026. u 22:29.",5.8,"u posljednjih 7 dana?",0,"right"],["Bilo je 13 zemljotresa jačine 5 i više.",13,"jačine 5 i više u posljednjih 7 dana",0,"right"],["U posljednjih 7 dana: 5.",13,"jačine 5 i više u posljednjih 7 dana",0,"none"],["Ne znam.",3,"?",0,"none"],["623.115 stanovnika (2025).",623115,"?",1200,"right"],["623 115",623115,"?",1200,"right"],["623,115",623115,"?",1200,"right"],["−2,4 °C",-2.4,"?",1.5,"right"],["1 euro je 1.0812 dolara",1.0812,"1 euro",.004,"right"],["PM10 je 31 µg/m³",31.2,"Koliko PM10",6,"right"],["Oko 24.000 USD",23931,"?",120,"right"],["Oko 25.000 USD",23931,"?",120,"wrong"],["Danas je 1.",1,"više od 1 mm, 7 dana",0,"right"],["2026-12-29",12,"?",0,"none"]];
  for (const [said, truth, question, near, verdict] of cases) assert.equal(judge(said, truth, question, () => near), verdict, said);
  assert.equal(new Set(QUESTIONS.map((q) => q.id)).size, 20);
  for (const q of QUESTIONS) assert.ok(q.en && q.me && q.data.startsWith("https://"), q.id);
});
