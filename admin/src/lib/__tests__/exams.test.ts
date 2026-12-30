import { describe, expect, it } from "vitest";
import { type ExamSheet, type ExamStudent, cardNo, examCsv, examReminder, inFilter, owing, pages, printable, readExamForm, readLms, suggestion } from "@/lib/exams";
import { parseScan } from "@/lib/scan";

const BATCH = "11111111-1111-4111-8111-111111111111";
const form = (of: Record<string, string> = {}) => ({ name: " In-course ", batch_id: BATCH, starts_on: "2027-05-10", fee: "৫০০", fee_due_on: "2027-05-03", opens_before: "৫", min_attendance: "75", need_fee: "on", ...of });
const one = (of: Partial<ExamStudent> = {}): ExamStudent => ({ id: "s", code: "T-1", name: "Test, One", status: "active", photo_path: null, attendance: 80, may_sit: true, reason: null, allowed_at: null, allowed_reason: null, allowed_by: null, card_no: 1, token: "a".repeat(24), card_seen_at: null, installment_id: null, fee_left: 0, dues_left: 0, state: "open", ...of });

describe("the exam form", () => {
  it("reads Bangla digits, tidies the subjects and keeps the switches", () => {
    const r = readExamForm(form(), [" Bangla ", "ICT", "Bangla", ""]);
    expect(r).toEqual({ ok: true, exam: { name: "In-course", batch_id: BATCH, starts_on: "2027-05-10", fee: 500, fee_due_on: "2027-05-03", opens_before: 5, need_fee: true, need_dues: false, need_photo: false, min_attendance: 75, classes_from: null, subjects: ["Bangla", "ICT"], routine_url: null } });
  });
  it("a free exam needs no last day, an empty percent looks at no attendance", () => {
    for (const fee of ["", "0", "০"]) {
      const r = readExamForm(form({ fee, fee_due_on: "", min_attendance: "" }), ["A"]);
      expect(r).toMatchObject({ ok: true, exam: { fee: 0, fee_due_on: null, min_attendance: null } });
    }
  });
  it("says what is wrong in each box", () => {
    const bad = (of: Record<string, string>, s = ["A"]) => {
      const r = readExamForm(form(of), s);
      return r.ok ? [] : Object.keys(r.errors);
    };
    expect(bad({ name: "" })).toEqual(["name"]);
    expect(bad({ batch_id: "x" })).toEqual(["batch_id"]);
    expect(bad({ fee: "-5" })).toEqual(["fee"]);
    expect(bad({ fee_due_on: "2027-05-11" })).toEqual(["fee_due_on"]);
    expect(bad({ fee_due_on: "" })).toEqual(["fee_due_on"]);
    expect(bad({ opens_before: "61" })).toEqual(["opens_before"]);
    expect(bad({ min_attendance: "0" })).toEqual(["min_attendance"]);
    expect(bad({ routine_url: "javascript:alert(1)" })).toEqual(["routine_url"]);
    expect(bad({}, [" "])).toEqual(["subjects"]);
  });
});

describe("the list", () => {
  it("suggests from attendance", () => {
    expect([suggestion(75, 75), suggestion(74, 75), suggestion(null, 75), suggestion(null, null)]).toEqual([true, false, null, true]);
  });
  it("prints open cards in the order of seats, waiting ones only when asked", () => {
    const all = [one({ id: "b", card_no: 2 }), one({ id: "a" }), one({ id: "w", card_no: 3, state: "waiting" }), one({ id: "f", state: "fee", fee_left: 5 })];
    expect(printable(all).map((s) => s.id)).toEqual(["a", "b"]);
    expect(printable(all, true).map((s) => s.id)).toEqual(["a", "b", "w"]);
    expect(owing(all).map((s) => s.id)).toEqual(["f"]);
    expect(all.filter((s) => inFilter(s, "photo"))).toHaveLength(4);
    expect(pages([1, 2, 3], 2)).toEqual([[1, 2], [3]]);
    expect(cardNo(7)).toBe("0007");
  });
  it("goes to Excel, with commas kept apart", () => {
    const csv = examCsv({ students: [one({ reason: "=1" })] } as ExamSheet);
    expect(csv.split("\r\n")[1]).toMatch(/^1,T-1,"Test, One",80,/);
    expect(csv).toContain("'=1");
  });
  it("reminds without the college's fee when there is none", () => {
    const e = { name: "In-course", starts: "10/05/2027", due: "03/05/2027" };
    expect(examReminder({ ...e, fee: "৳500" })).toContain("৳500");
    expect(examReminder({ ...e, fee: null })).not.toContain("()");
  });
});

describe("outside", () => {
  it("takes from the LMS only what it should", () => {
    expect(readLms({ known: true, subjects: [{ bn: "ক", en: "K" }, { en: 4 }, { en: "K" }], attendance: { [BATCH]: 66.6, x: 5, [BATCH.replace("1", "2")]: 300 } })).toEqual({ known: true, subjects: ["K"], attendance: { [BATCH]: 67 } });
    expect(readLms({ known: false, subjects: [], attendance: [] })).toEqual({ known: false, subjects: [], attendance: {} });
    expect(readLms("<html>")).toBeNull();
  });
  it("knows an admit card's QR", () => {
    const t = "a".repeat(24);
    expect(parseScan(`https://p.test/e/${t}`, ["p.test"])).toEqual({ kind: "exam", token: t, foreign: null });
    expect(parseScan(`https://else.test/e/${t}`, ["p.test"])).toMatchObject({ foreign: "else.test" });
  });
});
