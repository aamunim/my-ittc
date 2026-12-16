import { describe, expect, it } from "vitest";
import { approvalReport, historyQuery, historyRange, readHistoryParams } from "@/lib/approval-history";

const U1 = "11111111-1111-4111-8111-111111111111";
const U2 = "22222222-2222-4222-8222-222222222222";

describe("history params", () => {
  it("defaults to this month and cleans the rest", () => {
    expect(readHistoryParams({}, "2026-12-20")).toEqual({
      from: "2026-12-01",
      to: "2026-12-20",
      status: null,
      requester: null,
      decider: null,
    });
    expect(
      readHistoryParams({ from: "2026-12-10", to: "2026-11-01", status: "rejected", requester: U1, decider: "x" }, "2026-12-20"),
    ).toEqual({
      from: "2026-11-01",
      to: "2026-12-10",
      status: "rejected",
      requester: U1,
      decider: null,
    });
    expect(readHistoryParams({ from: "2026-02-30", status: "pending" }, "2026-12-20")).toMatchObject({ from: "2026-12-01", status: null });
  });

  it("builds the query and the Dhaka range", () => {
    const p = readHistoryParams({ from: "2026-12-01", to: "2026-12-31", decider: U2 }, "2026-12-20");
    expect(historyQuery(p)).toEqual([
      ["from", "2026-12-01"],
      ["to", "2026-12-31"],
      ["decider", U2],
    ]);
    expect(historyRange(p)).toEqual({ start: "2026-12-01T00:00:00+06:00", end: "2027-01-01T00:00:00+06:00" });
  });
});

describe("report", () => {
  it("adds up per person", () => {
    const r = approvalReport([
      { requestedBy: U1, decidedBy: U2, kind: "discount", status: "approved", amount: 4000, approvedAmount: 3000 },
      { requestedBy: U1, decidedBy: U2, kind: "discount", status: "rejected", amount: 2000, approvedAmount: null },
      { requestedBy: U1, decidedBy: U1, kind: "refund", status: "withdrawn", amount: 500, approvedAmount: null },
      { requestedBy: U2, decidedBy: U1, kind: "discount", status: "approved", amount: 1000, approvedAmount: null },
    ]);
    expect(r).toEqual([
      { staffId: U1, asked: 3, approved: 1, rejected: 1, withdrawn: 1, discountAsked: 6000, discountGiven: 3000, decided: 1 },
      { staffId: U2, asked: 1, approved: 1, rejected: 0, withdrawn: 0, discountAsked: 1000, discountGiven: 1000, decided: 2 },
    ]);
  });
});
