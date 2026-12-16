import { describe, expect, it } from "vitest";
import type { PlanDraft } from "@/lib/fee-plan";
import { addMonths, amountText, buildRows, planWarnings, previewDates, splitTotal } from "@/lib/plan-builder";

describe("addMonths", () => {
  it("keeps the day, or the month's last day", () => {
    expect(addMonths("2026-01-15", 1)).toBe("2026-02-15");
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonths("2027-11-30", 3)).toBe("2028-02-29");
    expect(addMonths("2026-12-10", 0)).toBe("2026-12-10");
  });
});

describe("splitTotal", () => {
  it("rounds the parts and puts the rest on the last", () => {
    expect(splitTotal(15000, 4, 100)).toEqual([3700, 3700, 3700, 3900]);
    expect(splitTotal(10000, 3, 10)).toEqual([3330, 3330, 3340]);
    expect(splitTotal(1000, 3, 1)).toEqual([333, 333, 334]);
    expect(splitTotal(250, 3, 100)).toEqual([83, 83, 84]); // too small for 100s: to the taka
    expect(splitTotal(2, 3, 1)).toEqual([0.66, 0.66, 0.68]);
    expect(splitTotal(0, 3, 1)).toEqual([]);
    expect(splitTotal(100, 0, 1)).toEqual([]);
  });
  it("always adds back up", () => {
    for (const [t, n] of [
      [18500, 7],
      [999.99, 4],
      [123456, 11],
    ] as const)
      for (const r of [100, 10, 1] as const)
        expect(Math.round(splitTotal(t, n, r).reduce((a, b) => a + b, 0) * 100)).toBe(Math.round(t * 100));
  });
  it("writes amounts plainly", () => {
    expect(amountText(3000)).toBe("3000");
    expect(amountText(0.5)).toBe("0.50");
  });
});

describe("buildRows", () => {
  const base = {
    mode: "offset" as const,
    count: 3,
    every: "1m" as const,
    start: "",
    total: 9000,
    totalHead: "T",
    firstHead: "A",
    firstAmount: 2000,
    round: 100 as const,
  };
  it("builds days after admission, with the extra on the first", () => {
    expect(buildRows(base)).toEqual([
      { label: "ভর্তির সময়", due: "0", amounts: { A: "2000", T: "3000" } },
      { label: "কিস্তি ২", due: "30", amounts: { T: "3000" } },
      { label: "কিস্তি ৩", due: "60", amounts: { T: "3000" } },
    ]);
  });
  it("builds fixed dates, adding the extra when it is the same head", () => {
    const rows = buildRows({ ...base, mode: "date", every: "3m", start: "2027-01-31", firstHead: "T" });
    expect(rows?.map((r) => r.due)).toEqual(["2027-01-31", "2027-04-30", "2027-07-31"]);
    expect(rows?.[0]).toEqual({ label: "কিস্তি ১", due: "2027-01-31", amounts: { T: "5000" } });
    expect(buildRows({ ...base, mode: "date", every: "15d", start: "2027-01-01" })?.map((r) => r.due)).toEqual([
      "2027-01-01",
      "2027-01-16",
      "2027-01-31",
    ]);
  });
  it("refuses what it cannot build", () => {
    expect(buildRows({ ...base, count: 0 })).toBeNull();
    expect(buildRows({ ...base, count: 25 })).toBeNull();
    expect(buildRows({ ...base, total: 0 })).toBeNull();
    expect(buildRows({ ...base, totalHead: "" })).toBeNull();
    expect(buildRows({ ...base, mode: "date", start: "2027-02-30" })).toBeNull();
  });
});

describe("previewDates and planWarnings", () => {
  const draft = (mode: "offset" | "date", rows: [string, string][]): PlanDraft => ({
    name: "x",
    courseId: "",
    mode,
    heads: ["T"],
    rows: rows.map(([due, t], i) => ({ label: `k${i + 1}`, due, amounts: { T: t } })),
  });
  it("dates a student admitted on the day", () => {
    expect(
      previewDates(
        draft("offset", [
          ["0", "100"],
          ["30", "50"],
          ["x", ""],
        ]),
        "2026-12-16",
      ),
    ).toEqual([
      { label: "k1", date: "2026-12-16", total: 100 },
      { label: "k2", date: "2027-01-15", total: 50 },
      { label: "k3", date: null, total: 0 },
    ]);
  });
  it("warns about order, repeats, past dates and empty or bad amounts", () => {
    expect(
      planWarnings(
        draft("offset", [
          ["0", "100"],
          ["30", "100"],
        ]),
        "2026-12-16",
      ),
    ).toEqual([]);
    expect(
      planWarnings(
        draft("offset", [
          ["30", "100"],
          ["10", ""],
          ["10", "abc"],
        ]),
        "2026-12-16",
      ),
    ).toEqual([
      "কিস্তি ২-এর তারিখ আগের কিস্তির আগে পড়েছে।",
      "কিস্তি ২ আর ৩-এর তারিখ একই।",
      "কিস্তি ২-এ কোনো টাকা নেই।",
      "কিস্তি ৩-এ টাকার ঘরে ভুল লেখা আছে।",
    ]);
    expect(planWarnings(draft("date", [["", "1"]]), "2026-12-16")).toEqual(["কিস্তি ১-এর তারিখ দিন।"]);
    expect(
      planWarnings(
        draft("offset", [
          ["0", "1"],
          ["", "1"],
        ]),
        "2026-12-16",
      ),
    ).toEqual(["কিস্তি ২: ভর্তির কত দিন পর, তা লিখুন।"]);
    expect(
      planWarnings(
        draft("date", [
          ["2026-11-01", "1"],
          ["2027-01-01", "1"],
        ]),
        "2026-12-16",
      ),
    ).toEqual(["১টি কিস্তির তারিখ পার হয়ে গেছে: এখন কাউকে দিলে শুরু থেকেই মেয়াদোত্তীর্ণ হবে।"]);
  });
});
