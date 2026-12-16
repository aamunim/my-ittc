import { describe, expect, it } from "vitest";
import { payOrder, amountThrough, changeDue, clickInstallment, coverage, nextRound, tallyByMethod } from "@/lib/counter";

const b = [4000, 3000, 3000];

describe("coverage", () => {
  it("covers from the oldest", () => {
    expect(coverage(b, 7000)).toEqual(["full", "full", "none"]);
    expect(coverage(b, 5000)).toEqual(["full", "part", "none"]);
    expect(coverage(b, null)).toEqual(["none", "none", "none"]);
    expect(coverage([0.1, 0.2], 0.3)).toEqual(["full", "full"]);
  });
});

describe("clickInstallment", () => {
  it("pays through the clicked one, and steps back on a second click", () => {
    expect(amountThrough(b, 1)).toBe(7000);
    expect(clickInstallment(b, 1, null)).toBe(7000);
    expect(clickInstallment(b, 1, 7000)).toBe(4000);
    expect(clickInstallment(b, 0, 4000)).toBe(0);
    expect(clickInstallment(b, 2, 5000)).toBe(10000);
  });
});

describe("change", () => {
  it("is null until enough is given", () => {
    expect(changeDue(7500, 7000)).toBe(500);
    expect(changeDue(6000, 7000)).toBeNull();
    expect(changeDue(null, 7000)).toBeNull();
    expect(nextRound(7200, 500)).toBe(7500);
    expect(nextRound(7000, 1000)).toBe(7000);
  });
});

describe("tallyByMethod", () => {
  it("sums by method, largest first", () => {
    const t = tallyByMethod([
      { amount: 3000, method: "cash" },
      { amount: 5000, method: "bkash" },
      { amount: 2500, method: "cash" },
    ]);
    expect(t).toEqual({ total: 10500, count: 3, byMethod: [{ method: "cash", amount: 5500 }, { method: "bkash", amount: 5000 }] });
  });
});

describe("payOrder", () => {
  it("puts the chosen one first", () => {
    expect(payOrder(3, -1)).toEqual([0, 1, 2]);
    expect(payOrder(3, 2)).toEqual([2, 0, 1]);
    expect(payOrder(3, 5)).toEqual([0, 1, 2]);
  });
});
