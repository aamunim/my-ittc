import { describe, expect, it } from "vitest";
import { readInstallments, versionChanges, type PlanVersion } from "@/lib/fee-plan-versions";

const heads = new Map([
  ["T", "টিউশন ফি"],
  ["E", "পরীক্ষার ফি"],
]);
const courses = new Map([
  ["c1", "কোর্স ক"],
  ["c2", "কোর্স খ"],
]);
const inst = (seq: number, off: number, items: [string, number][], label = `k${seq}`) => ({
  seq,
  label,
  due_offset_days: off,
  due_on: null,
  items: items.map(([fee_head_id, amount]) => ({ fee_head_id, amount })),
});
const v = (over: Partial<PlanVersion> = {}): PlanVersion => ({
  version: 1,
  name: "নিয়মিত",
  course_id: "c1",
  total: 0,
  installments: [inst(1, 0, [["T", 3000]]), inst(2, 30, [["T", 3000]])],
  ...over,
});

describe("readInstallments", () => {
  it("reads what it can and sorts", () => {
    expect(
      readInstallments([
        { seq: 2, label: "B", due_offset_days: 30, items: [{ fee_head_id: "T", amount: "100.50" }, { amount: 1 }] },
        { seq: 1, label: "A", due_on: "2027-01-01", items: null },
        "junk",
      ]),
    ).toEqual([
      { seq: 1, label: "A", due_offset_days: null, due_on: "2027-01-01", items: [] },
      { seq: 2, label: "B", due_offset_days: 30, due_on: null, items: [{ fee_head_id: "T", amount: 100.5 }] },
    ]);
    expect(readInstallments(null)).toEqual([]);
  });
});

describe("versionChanges", () => {
  it("names the first version", () => {
    expect(versionChanges(null, v(), heads, courses)).toEqual(["প্ল্যান তৈরি হয়েছে"]);
  });
  it("lists name, course, count and head totals", () => {
    const cur = v({
      name: "নতুন",
      course_id: "c2",
      installments: [
        inst(1, 0, [
          ["T", 3500],
          ["E", 500],
        ]),
        inst(2, 30, [["T", 3500]]),
        inst(3, 60, [["T", 1000]]),
      ],
    });
    expect(versionChanges(v(), cur, heads, courses)).toEqual([
      "নাম: “নিয়মিত” → “নতুন”",
      "কোর্স: কোর্স ক → কোর্স খ",
      "কিস্তি: ২টি → ৩টি",
      "টিউশন ফি: ৳৬,০০০ → ৳৮,০০০",
      "পরীক্ষার ফি যোগ হয়েছে: ৳৫০০",
    ]);
  });
  it("notices dates, labels, a moved amount, and nothing", () => {
    const cur = v({ installments: [inst(1, 0, [["T", 2000]], "ভর্তি"), inst(2, 45, [["T", 4000]])] });
    expect(versionChanges(v(), cur, heads, courses)).toEqual([
      "কিস্তির তারিখ বদলেছে",
      "কিস্তির নাম বদলেছে",
      "কিস্তিগুলোর মধ্যে টাকার ভাগ বদলেছে",
    ]);
    expect(versionChanges(v(), v({ version: 2 }), heads, courses)).toEqual(["কিছু বদলায়নি (আবার সেভ করা হয়েছে)"]);
    expect(versionChanges(v(), v({ installments: [inst(1, 0, [["T", 3000]])] }), heads, courses)).toEqual([
      "কিস্তি: ২টি → ১টি",
      "টিউশন ফি: ৳৬,০০০ → ৳৩,০০০",
    ]);
  });
});
