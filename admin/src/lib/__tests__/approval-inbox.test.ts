import { describe, expect, it } from "vitest";
import {
  addNote,
  approvalFlags,
  approvalStats,
  balanceAfter,
  type FlagInput,
  kindFilter,
  monthStartDhaka,
  neighbours,
  waitText,
  waitTone,
} from "@/lib/approval-inbox";

const now = new Date("2026-12-20T10:00:00+06:00");
const base: FlagInput = {
  kind: "discount",
  value: 1000,
  requestedBy: "u1",
  charged: 15000,
  discounted: 0,
  paid: 7000,
  balance: 8000,
  recentDirect: 0,
  otherPending: 0,
  receipt: null,
  now,
};

describe("approval flags", () => {
  it("stays quiet for an ordinary discount", () => {
    expect(approvalFlags(base)).toEqual([]);
  });

  it("warns when the discounts reach a quarter of the fee, counting earlier ones", () => {
    expect(approvalFlags({ ...base, value: 3000, discounted: 1000 })).toEqual([
      expect.objectContaining({
        tone: "bad",
        text: expect.stringContaining("২৭%"),
      }),
    ]);
    expect(approvalFlags({ ...base, value: 3000 })).toEqual([]);
  });

  it("warns about a discount above the balance and recent direct discounts", () => {
    const f = approvalFlags({
      ...base,
      value: 900,
      balance: 500,
      recentDirect: 200,
    });
    expect(f.map((x) => x.tone)).toEqual(["bad", "warn"]);
  });

  it("warns about refunds above what was paid", () => {
    expect(approvalFlags({ ...base, kind: "refund", value: 8000 })[0]?.tone).toBe("bad");
    expect(approvalFlags({ ...base, kind: "refund", value: 7000 })).toEqual([]);
    expect(approvalFlags({ ...base, kind: "refund", value: 8000, purpose: "service" })).toEqual([]);
  });

  it("warns when the cashier cancels their own old receipt", () => {
    const receipt = {
      receivedAt: "2026-12-10T10:00:00+06:00",
      receivedBy: "u1",
    };
    const f = approvalFlags({
      ...base,
      kind: "cancel_receipt",
      value: 5000,
      receipt,
    });
    expect(f.map((x) => x.text)).toEqual(["যিনি রিসিটটি কেটেছিলেন, তিনিই বাতিল চাইছেন।", "রিসিটটি ১০ দিন আগের।"]);
    const fresh = { receivedAt: "2026-12-19T10:00:00+06:00", receivedBy: "u2" };
    expect(
      approvalFlags({
        ...base,
        kind: "cancel_receipt",
        value: 5000,
        receipt: fresh,
      }),
    ).toEqual([]);
  });

  it("mentions other requests waiting for the student", () => {
    expect(approvalFlags({ ...base, otherPending: 2 })[0]?.text).toContain("২টি");
  });
});

describe("balance after approval", () => {
  it("follows the request", () => {
    expect(balanceAfter("discount", 1000, 8000)).toBe(7000);
    expect(balanceAfter("refund", 1000, 8000)).toBe(9000);
    expect(balanceAfter("refund", 1000, 8000, { purpose: "service" })).toBeNull();
    expect(balanceAfter("service_price", 100, 8000)).toBeNull();
    expect(balanceAfter("cancel_receipt", 1000, 8000, { receiptKind: "payment" })).toBe(9000);
    expect(balanceAfter("cancel_receipt", 1000, 8000, { receiptKind: "refund" })).toBe(7000);
    expect(balanceAfter("reverse_entry", 1750, 8000, { entrySigned: 1750 })).toBe(6250);
    expect(balanceAfter("reverse_entry", 1750, 8000)).toBeNull();
  });
});

describe("waiting time", () => {
  it("names and colours the wait", () => {
    expect(waitText("2026-12-20T09:20:00+06:00", now)).toBe("৪০ মিনিট");
    expect(waitTone("2026-12-20T09:20:00+06:00", now)).toBe("new");
    expect(waitText("2026-12-20T05:00:00+06:00", now)).toBe("৫ ঘণ্টা");
    expect(waitTone("2026-12-20T05:00:00+06:00", now)).toBe("mid");
    expect(waitText("2026-12-18T09:00:00+06:00", now)).toBe("২ দিন");
    expect(waitTone("2026-12-18T09:00:00+06:00", now)).toBe("old");
    expect(waitText("2026-12-20T10:00:00+06:00", now)).toBe("১ মিনিট");
  });
});

describe("stats", () => {
  it("adds up the queue and the month", () => {
    const s = approvalStats(
      [
        {
          value: 6000,
          requestedAt: "2026-12-20T05:00:00Z",
          kind: "discount",
          studentName: "ক",
        },
        {
          value: 5000,
          requestedAt: "2026-12-18T05:00:00Z",
          kind: "cancel_receipt",
          studentName: "খ",
        },
      ],
      [
        {
          kind: "discount",
          status: "approved",
          amount: 2000,
          requestedAt: "2026-12-01T00:00:00Z",
          decidedAt: "2026-12-01T02:00:00Z",
        },
        {
          kind: "discount",
          status: "rejected",
          amount: 9000,
          requestedAt: "2026-12-02T00:00:00Z",
          decidedAt: "2026-12-02T04:00:00Z",
        },
        {
          kind: "refund",
          status: "approved",
          amount: 500,
          requestedAt: "2026-12-03T00:00:00Z",
          decidedAt: "2026-12-03T03:00:00Z",
        },
        {
          kind: "discount",
          status: "withdrawn",
          amount: 100,
          requestedAt: "2026-12-03T00:00:00Z",
          decidedAt: "2026-12-04T00:00:00Z",
        },
      ],
    );
    expect(s).toMatchObject({
      pendingCount: 2,
      pendingTotal: 11000,
      discountApproved: 2000,
      discountApprovedCount: 1,
      rejected: 1,
      avgHours: 3,
    });
    expect(s.oldest?.studentName).toBe("খ");
    expect(approvalStats([], []).avgHours).toBeNull();
  });

  it("starts the month in Dhaka", () => {
    expect(monthStartDhaka("2026-12-20")).toBe("2026-12-01T00:00:00+06:00");
  });
});

describe("helpers", () => {
  it("finds neighbours", () => {
    expect(neighbours(["a", "b", "c"], "b")).toEqual({ prev: "a", next: "c" });
    expect(neighbours(["a", "b"], "x")).toEqual({ prev: null, next: "a" });
    expect(neighbours([], null)).toEqual({ prev: null, next: null });
  });

  it("adds quick notes once", () => {
    expect(addNote("", "নিয়মের বাইরে")).toBe("নিয়মের বাইরে");
    expect(addNote("দেখেছি।", "নিয়মের বাইরে")).toBe("দেখেছি। নিয়মের বাইরে");
    expect(addNote("নিয়মের বাইরে", "নিয়মের বাইরে")).toBe("নিয়মের বাইরে");
  });

  it("reads the kind filter", () => {
    expect(kindFilter("refund")).toBe("refund");
    expect(kindFilter("flagged")).toBe("flagged");
    expect(kindFilter("other")).toBeNull();
  });
});
