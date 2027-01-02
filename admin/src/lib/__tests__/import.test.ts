import { describe, expect, it } from "vitest";
import { type ExistingStudent, autoMap, bloodCell, checkRows, parseCsv, parseDateCell, parseMoneyCell, phoneCell, summarize, toCsv } from "@/lib/import";

const C1 = "11111111-1111-4111-8111-111111111111";
const C2 = "22222222-2222-4222-8222-222222222222";
const B1 = "33333333-3333-4333-8333-333333333333";
const B2 = "44444444-4444-4444-8444-444444444444";
const courses = [
  { id: C1, name: "Computer Office", code: "CO" },
  { id: C2, name: "Graphics", code: null },
];
const batches = [
  { id: B1, name: "Morning 1", course_id: C1 },
  { id: B2, name: "Morning 2", course_id: C1 },
];

describe("autoMap", () => {
  it("matches English and Bangla headers, each column once", () => {
    const m = autoMap(["ID", "Name", "Mobile", "Course", "Batch", "Admission Date", "Due", "অভিভাবকের নাম"]);
    expect(m.student_code).toBe(0);
    expect(m.full_name).toBe(1);
    expect(m.phone).toBe(2);
    expect(m.course).toBe(3);
    expect(m.batch).toBe(4);
    expect(m.admitted_on).toBe(5);
    expect(m.opening_due).toBe(6);
    expect(m.guardian_name).toBe(7);
    expect(m.total_fee).toBeNull();
    expect(autoMap(["Student ID", "নাম", "বাকি"])).toMatchObject({ student_code: 0, full_name: 1, opening_due: 2 });
  });
});

describe("cells", () => {
  it("reads dates in the usual shapes", () => {
    expect(parseDateCell(new Date(Date.UTC(2026, 0, 15)))).toBe("2026-01-15");
    expect(parseDateCell(46037)).toBe("2026-01-15"); // Excel day number
    expect(parseDateCell("15/01/2026")).toBe("2026-01-15");
    expect(parseDateCell("১৫-০১-২০২৬")).toBe("2026-01-15");
    expect(parseDateCell("2026-01-15")).toBe("2026-01-15");
    expect(parseDateCell("31/02/2026")).toBeNull();
    expect(parseDateCell("Jan 15")).toBeNull();
    expect(parseDateCell("")).toBe("");
    expect(parseDateCell(null)).toBe("");
  });
  it("reads phones, putting back the 0 Excel drops", () => {
    expect(phoneCell(1811111112).phone).toBe("01811111112");
    expect(phoneCell("01811-111112").phone).toBe("01811111112");
    expect(phoneCell("+8801811111112").phone).toBe("01811111112");
    expect(phoneCell("০১৮১১১১১১১২").phone).toBe("01811111112");
    expect(phoneCell("12345").phone).toBeNull();
    expect(phoneCell(null).phone).toBe("");
  });
  it("reads money", () => {
    expect(parseMoneyCell(4500)).toBe(4500);
    expect(parseMoneyCell("৳৪,৫০০")).toBe(4500);
    expect(parseMoneyCell("4,500.50 টাকা")).toBe(4500.5);
    expect(parseMoneyCell("5,000/-")).toBe(5000);
    expect(parseMoneyCell("৫,০০০/= টাকা")).toBe(5000);
    expect(parseMoneyCell("/-")).toBeNull();
    expect(parseMoneyCell("-500")).toBe(-500);
    expect(parseMoneyCell("(500)")).toBe(-500);
    expect(parseMoneyCell("abc")).toBeNull();
    expect(parseMoneyCell("")).toBe("");
  });
  it("reads and writes CSV", () => {
    expect(parseCsv('﻿ID,Name\r\n1,"Rahim, Jr."\n2,"Say ""hi"""\n')).toEqual([
      ["ID", "Name"],
      ["1", "Rahim, Jr."],
      ["2", 'Say "hi"'],
    ]);
    expect(toCsv([["a", 'b"c'], [1, "x,y"]])).toBe('﻿a,"b""c"\r\n1,"x,y"');
  });
});

describe("checkRows", () => {
  const mapping = autoMap(["ID", "Name", "Mobile", "Course", "Batch", "Admission Date", "Due"]);
  const known: ExistingStudent = {
    id: "s1",
    full_name: "Known Student",
    phone: "01711111111",
    guardian_name: null,
    guardian_phone: null,
    course_id: C1,
    batch_id: B1,
    admitted_on: "2025-01-01",
    hasOpening: true,
  };
  const existing = new Map([
    ["ITTC-1", known],
    ["ITTC-2", { ...known, id: "s2", full_name: "Second Known" }],
  ]);
  const rows = [
    ["A-1", "Student One", "01811-111111", "computer office", "morning 1", "15/01/2026", "4500"],
    ["A-2", "Bad Phone", "0171", "Computer Office", "", "", ""],
    ["A-1", "Twice", "", "", "", "", ""],
    ["A-3", "Unknown Course", "", "Accounting", "", "", ""],
    ["A-4", "Advance", "", "CO", "Morning 9", "", "-500"],
    ["ittc-1", "", "", "", "Morning 2", "", "3000"],
    [null, null, null, null, null, null, null],
    ["A-5", "No Money", "", "", "", "", "-200"],
    ["ITTC-2", "Second Known", "01711111111", "", "", "", ""],
  ];
  const out = checkRows({ rows, mapping, courses, batches, existing: new Map(existing) });

  it("accepts a good new row and normalizes it", () => {
    expect(out[0]).toMatchObject({ rowNo: 2, status: "new", due: 4500 });
    expect(out[0].payload).toMatchObject({ phone: "01811111111", course_id: C1, batch_id: B1, admitted_on: "2026-01-15", opening_due: 4500 });
  });
  it("flags bad phones, repeated IDs, unknown courses and batches", () => {
    expect(out[1].status).toBe("problem");
    expect(out[1].problems[0]).toContain("মোবাইল");
    expect(out[2].problems[0]).toContain("দুবার (সারি ২)".replace("২", "2"));
    expect(out[3].problems[0]).toContain("Accounting");
    expect(out[4].problems.some((p) => p.includes("Morning 9"))).toBe(true);
  });
  it("updates a known student by ID in any case, without adding the old balance twice", () => {
    expect(out[5]).toMatchObject({ status: "update", due: null, name: "Known Student" });
    expect(out[5].notes.join(" ")).toContain("ব্যাচ");
    expect(out[5].notes.join(" ")).toContain("আগেই বসানো");
    expect(out[5].payload?.batch_id).toBe(B2);
  });
  it("skips blank lines, keeps advance payers without money, marks unchanged rows", () => {
    expect(out.find((r) => r.rowNo === 8)).toBeUndefined();
    expect(out[6]).toMatchObject({ rowNo: 9, status: "new", due: null });
    expect(out[6].notes[0]).toContain("ঋণাত্মক");
    expect(out[7]).toMatchObject({ rowNo: 10, status: "same" });
  });
  it("totals", () => {
    expect(summarize(out)).toEqual({ new: 2, update: 1, same: 1, problem: 4, dueTotal: 4500, dueCount: 1, paidTotal: 0, paidCount: 0 });
  });
  it("works out the balance from total and paid when there is no due column", () => {
    const m = autoMap(["ID", "Name", "Total Fee", "Paid"]);
    const r = checkRows({ rows: [["Z-1", "Z", 12000, "7,500"]], mapping: m, courses, batches, existing: new Map() });
    expect(r[0].due).toBe(4500);
  });
  it("finds a plan by name within the row's course or the student's course", () => {
    const m = autoMap(["ID", "Name", "Course", "Plan"]);
    const plans = [
      { id: "p1", name: "Full Course", course_id: C1 },
      { id: "p9", name: "Exam Only", course_id: "other" },
    ];
    const r = checkRows({
      rows: [
        ["P-1", "One", "Computer Office", "full course"],
        ["P-2", "Two", "Computer Office", "Exam Only"],
        ["P-3", "Three", "", "Full Course"],
        ["ITTC-1", "", "", "Full Course"],
      ],
      mapping: m,
      courses,
      batches,
      plans,
      existing: new Map(existing),
    });
    expect(m.fee_plan).toBe(3);
    expect(r[0].payload?.fee_plan_id).toBe("p1");
    expect(r[1].problems[0]).toContain("Exam Only");
    expect(r[2].problems[0]).toContain("কোর্স নেই");
    expect(r[3]).toMatchObject({ status: "update" });
    expect(r[3].payload?.fee_plan_id).toBe("p1");
  });
});

describe("a batch that began before MY ITTC", () => {
  const m = autoMap(["Roll", "Student ID", "Name", "Course", "Fee Plan", "Total Fee", "Paid", "Paid on", "Due", "Blood group"]);
  const plans = [{ id: "p1", name: "Fee 25000", course_id: C1, total: 25000 }];
  const row = (id: string, total: number | string, paid: number | string, blood = "", on = "21/10/2026") => ["", id, "Somebody", "CO", "Fee 25000", total, paid, on, "", blood];
  const known: ExistingStudent = { id: "s", full_name: "Somebody", phone: null, guardian_name: null, guardian_phone: null, course_id: C1, batch_id: null, admitted_on: null, hasOpening: false, blood_group: "B+", hasPaid: true };
  const run = (rows: (string | number)[][]) => checkRows({ rows, mapping: { ...m, student_code: 1 }, courses, batches, plans, existing: new Map([["K-1", known]]) });

  it("takes what was paid off the plan, and adds no old balance", () => {
    const [r] = run([row("N-1", 25000, 6000, "AB +(ve)")]);
    expect(r).toMatchObject({ status: "new", paid: 6000, due: 19000 });
    expect(r.payload).toMatchObject({ opening_due: null, fee_plan_id: "p1", paid_before: 6000, paid_on: "2026-10-21", blood_group: "AB+" });
    expect(summarize([r])).toMatchObject({ paidTotal: 6000, paidCount: 1, dueTotal: 19000 });
  });
  it("is a whole due with nothing paid, and none when all is paid", () => {
    const out = run([row("N-1", 25000, 0), row("N-2", 25000, 25000)]);
    expect(out[0]).toMatchObject({ paid: null, due: 25000 });
    expect(out[0].payload).toMatchObject({ paid_before: null, paid_on: "" });
    expect(out[1]).toMatchObject({ paid: 25000, due: null });
  });
  it("stops a fee that is not the plan's, more paid than the fee, and what cannot be read", () => {
    const out = run([row("N-1", 250000, 6000), row("N-2", "", 26000), row("N-3", 25000, "six"), row("N-4", 25000, 1, "Z+"), row("N-5", 25000, 1, "", "soon")]);
    expect(out.map((r) => [r.status, r.problems.length])).toEqual(out.map(() => ["problem", 1]));
    expect(out[0].problems[0]).toContain("250000");
  });
  it("sets nothing for somebody whose payment is here already", () => {
    const [r] = run([row("K-1", 25000, 6000, "B+")]);
    expect(r).toMatchObject({ paid: null, due: null });
    expect(r.payload?.paid_before).toBeNull();
  });
  it("reads blood groups as the ID cards write them", () => {
    expect(["B +(ve)", "o-", "AB + (Ve)", "", "______", "B", "A−"].map(bloodCell)).toEqual(["B+", "O-", "AB+", "", "", null, "A-"]);
  });
});
