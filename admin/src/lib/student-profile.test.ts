import { describe, expect, it } from "vitest";
import {
  daysBetween,
  groupByDay,
  groupEntries,
  nextInstallment,
  overdueInstallments,
  paidPercent,
  paidShare,
  runningBalances,
} from "./student-profile";

const money = (charged: number, discounted: number, paid: number, refunded = 0) => ({
  charged,
  discounted,
  paid,
  refunded,
  balance: charged - discounted - paid + refunded,
});

describe("daysBetween", () => {
  it("counts whole days either way", () => {
    expect(daysBetween("2026-12-04", "2026-12-16")).toBe(12);
    expect(daysBetween("2026-12-16", "2027-01-03")).toBe(18);
    expect(daysBetween("2026-12-16", "2026-12-16")).toBe(0);
    expect(daysBetween("2026-12-16", "2026-12-10")).toBe(-6);
  });
  it("is 0 for a bad date", () => expect(daysBetween("x", "2026-12-16")).toBe(0));
});

describe("paid share", () => {
  it("is the share of the fee after discount", () => {
    expect(paidPercent(money(18000, 1000, 7000))).toBe(41);
    expect(paidPercent(money(10000, 0, 10000))).toBe(100);
    expect(paidPercent(money(10000, 0, 2000, 500))).toBe(15);
  });
  it("handles no fee and a full discount", () => {
    expect(paidPercent(money(0, 0, 0))).toBe(0);
    expect(paidPercent(money(5000, 5000, 0))).toBe(100);
  });
  it("splits the ring between paid and discount, never past the whole", () => {
    expect(paidShare(money(10000, 1000, 4000))).toEqual({ paid: 40, discount: 10 });
    const over = paidShare(money(10000, 3000, 9000));
    expect(over.paid + over.discount).toBe(100);
    expect(paidShare(money(0, 0, 0))).toEqual({ paid: 0, discount: 0 });
  });
});

describe("runningBalances", () => {
  it("walks back from the current balance, newest first", () => {
    const entries = [{ signed_amount: -1000 }, { signed_amount: 200 }, { signed_amount: -6000 }, { signed_amount: 18000 }];
    expect(runningBalances(entries, 11200)).toEqual([11200, 12200, 12000, 18000]);
  });
  it("reads amounts sent as text", () =>
    expect(runningBalances([{ signed_amount: "-500" }, { signed_amount: null }], 0)).toEqual([0, 500]));
});

describe("installments", () => {
  const list = [
    { installment_id: "a", label: "১", due_on: "2026-10-01", balance: 0, status: "paid" },
    { installment_id: "b", label: "২", due_on: "2026-12-04", balance: 4200, status: "overdue" },
    { installment_id: "c", label: "৩", due_on: "2026-12-16", balance: 0, status: "paid" },
    { installment_id: "d", label: "৪", due_on: "2027-01-03", balance: 3000, status: "due" },
    { installment_id: "e", label: "৫", due_on: "2027-02-03", balance: "3000", status: "partly_paid" },
  ];
  it("finds the next one still owed from today", () => {
    expect(nextInstallment(list, "2026-12-16")?.installment_id).toBe("d");
    expect(nextInstallment(list, "2027-01-04")?.installment_id).toBe("e");
    expect(nextInstallment(list, "2027-03-01")).toBeNull();
  });
  it("lists the overdue ones with money left", () => {
    expect(overdueInstallments(list).map((i) => i.installment_id)).toEqual(["b"]);
    expect(overdueInstallments([{ ...list[1], balance: 0 }])).toEqual([]);
  });
});

describe("groupByDay", () => {
  it("sorts newest first and splits on the Dhaka day", () => {
    const days = groupByDay([
      { at: "2026-12-15T19:00:00Z", tone: "ok", title: "late at night" }, // 16 Dec 01:00 in Dhaka
      { at: "2026-12-15T05:00:00Z", tone: "ok", title: "morning" },
      { at: "2026-12-15", tone: "accent", title: "admitted" },
      { at: "2026-12-16T03:00:00Z", tone: "bad", title: "next morning" },
    ]);
    expect(days.map((d) => d.day)).toEqual(["2026-12-16", "2026-12-15"]);
    expect(days[0].events.map((e) => e.title)).toEqual(["next morning", "late at night"]);
    // A bare date sits under the other things that happened that day.
    expect(days[1].events.map((e) => e.title)).toEqual(["morning", "admitted"]);
  });
});

describe("groupEntries", () => {
  it("folds entries written together and keeps kinds apart", () => {
    const t = "2026-10-05T04:00:00Z";
    const groups = groupEntries([
      { created_at: t, kind: "charge", amount: 6000, is_reversal: false },
      { created_at: t, kind: "charge", amount: "3000", is_reversal: false },
      { created_at: t, kind: "discount", amount: 500, is_reversal: false },
      { created_at: "2026-11-01T00:00:00Z", kind: "charge", amount: 200, is_reversal: false },
      { created_at: t, kind: "charge", amount: 6000, is_reversal: true },
    ]);
    expect(groups.map((g) => [g.kind, g.reversal, g.total, g.items.length])).toEqual([
      ["charge", false, 9000, 2],
      ["discount", false, 500, 1],
      ["charge", false, 200, 1],
      ["charge", true, 6000, 1],
    ]);
  });
});
