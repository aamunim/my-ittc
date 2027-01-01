import { assertEquals, assertStringIncludes } from "jsr:@std/assert@1";
import { askText, type Facts, readAnswer } from "./asking.ts";

const month = { days: 20, on_time: 16, late: 3, absent: 1, leave: 0, duty: 0, late_min: 61, inside_min: 9000, outs: 4 };
const facts: Facts = {
  now: "2026-12-29T11:35", off_why: null, month: "2026-12-01", before: "2026-11-01", hours: { starts: "09:00", late_after: 10, ends: "17:00" },
  ahead: { off: [{ day: "2027-01-01", title: "Weekly holiday" }], away: [{ person: "a", day: "2026-12-31", kind: "leave" }] },
  people: [
    { id: "a", name: "Sample One", post: "Office", casual_left: 3, today: { status: "late", came: "09:24", went: null, late_min: 24, out_since: null }, month, before: null, days: { "2026-12-28": "on_time", "2026-12-27": "absent" },
      tasks: [{ title: "Files", due: "2026-12-27", state: "open", sent: null }] },
    { id: "b", name: "Sample Two", post: "", casual_left: null, hours: { starts: "14:00", ends: "20:00", weekly_off: [1] }, today: null, month: null, before: null, days: {}, tasks: [] },
  ],
};

Deno.test("the records as they are given to the model", () => {
  const text = askText(facts, "Who was late?");
  for (const line of ["1. Sample One, Office", "2. Sample Two\n", "today: late, came 09:24, 24 min late\n", "own office hours today 14:00 to 20:00; weekly days off: Monday\n", "this month: working days 20, on time 16, late 3 (61 min in all), absent 1", "last month: no records",
    "days before today: 12-27 absent, 12-28 on_time", "casual leave left this year: 3 days", "away: 2026-12-31 Thu leave", "task: Files; due 2026-12-27; not finished, late", "Closed days ahead: 2027-01-01 Fri (Weekly holiday)", "<question>\nWho was late?\n"]) assertStringIncludes(text, line);
});

Deno.test("the time of each weekday is said when they differ", () => {
  const day = { starts: "09:00", ends: "17:00" };
  const of = (days: { starts: string; ends: string }[]) => askText({ ...facts, hours: { ...facts.hours, days } }, "x");
  assertStringIncludes(of([day, day, day, day, day, { starts: "14:00", ends: "18:00" }, day]), "Office hours today 09:00 to 17:00 (by weekday: Sunday 09:00 to 17:00,");
  assertStringIncludes(of(Array(7).fill(day)), "Office hours today 09:00 to 17:00; late");
});

Deno.test("the answer, with the numbers of whom it speaks of", () => {
  assertEquals(readAnswer({ answer: " Sample One. ", people: [1, 1, 9, 0, "x"] }, facts), { answer: "Sample One.", people: [{ id: "a", name: "Sample One", month }] });
  assertEquals(readAnswer({ answer: " ", people: [] }, facts), null);
  assertEquals(readAnswer(null, facts), null);
});
