import { describe, expect, it } from "vitest";
import { type StatementEntry, buildStatement, statementWindow } from "@/lib/statement";

let seq = 0;
function e(p: Partial<StatementEntry> & Pick<StatementEntry, "kind" | "amount">): StatementEntry {
  seq += 1;
  const sign = (p.kind === "charge" || p.kind === "refund" ? 1 : -1) * (p.is_reversal ? -1 : 1);
  return {
    id: `e${seq}`,
    seq,
    signed_amount: Number(p.amount) * sign,
    is_reversal: false,
    fee_head_id: "h1",
    installment_id: "i1",
    receipt_id: null,
    entry_date: "2026-01-01",
    created_at: "2026-01-01T10:00:00Z",
    note: null,
    ...p,
  };
}

const names = {
  head: new Map([
    ["h1", "টিউশন"],
    ["h2", "ভর্তি"],
  ]),
  installment: new Map([
    ["i1", "১ম কিস্তি"],
    ["i2", "২য় কিস্তি"],
  ]),
  receipt: new Map([["r1", { id: "r1", receipt_no: "MI-2026-000001", method: "cash" }]]),
  method: (m: string) => (m === "cash" ? "নগদ" : m),
};

describe("buildStatement", () => {
  it("folds a plan into one charge line and a receipt into one payment line, with the balance", () => {
    seq = 0;
    const list = [
      e({ kind: "charge", amount: 3000, fee_head_id: "h2" }),
      e({ kind: "charge", amount: 5000, installment_id: "i2" }),
      e({ kind: "discount", amount: 500, created_at: "2026-01-02T10:00:00Z", entry_date: "2026-01-02", note: "ভাই-বোন" }),
      e({ kind: "payment", amount: 2000, receipt_id: "r1", entry_date: "2026-01-05", created_at: "2026-01-05T10:00:00Z" }),
      e({ kind: "payment", amount: 1000, receipt_id: "r1", installment_id: "i2", entry_date: "2026-01-05", created_at: "2026-01-05T10:00:00Z" }),
    ];
    const lines = buildStatement(list, names);
    expect(lines.map((l) => [l.title, l.debit, l.credit, l.balance])).toEqual([
      ["ফি ধার্য", 8000, 0, 8000],
      ["ছাড়", 0, 500, 7500],
      ["জমা", 0, 3000, 4500],
    ]);
    expect(lines[0].detail).toBe("ভর্তি, টিউশন · ১ম কিস্তি, ২য় কিস্তি");
    expect(lines[1].detail).toBe("টিউশন · ১ম কিস্তি (ভাই-বোন)");
    expect(lines[2].detail).toBe("রসিদ MI-2026-000001 · নগদ · ১ম কিস্তি, ২য় কিস্তি");
  });

  it("shows a cancelled receipt and a late fee as their own lines", () => {
    seq = 0;
    const list = [
      e({ kind: "charge", amount: 1000 }),
      e({ kind: "payment", amount: 1000, receipt_id: "r1" }),
      e({ kind: "payment", amount: 1000, receipt_id: "r1", is_reversal: true, created_at: "2026-01-03T00:00:00Z" }),
      e({ id: "late", kind: "charge", amount: 100, created_at: "2026-02-01T00:00:00Z" }),
    ];
    const lines = buildStatement(list, names, new Set(["late"]));
    expect(lines.map((l) => [l.title, l.debit, l.credit, l.balance])).toEqual([
      ["ফি ধার্য", 1000, 0, 1000],
      ["জমা", 0, 1000, 0],
      ["জমা বাতিল (রসিদ বাতিল)", 1000, 0, 1000],
      ["বিলম্ব ফি", 100, 0, 1100],
    ]);
  });
});

describe("statementWindow", () => {
  it("carries the balance in from before the range", () => {
    seq = 0;
    const lines = buildStatement(
      [
        e({ kind: "charge", amount: 1000, entry_date: "2026-01-01" }),
        e({ kind: "payment", amount: 400, receipt_id: "r1", entry_date: "2026-02-01" }),
        e({ kind: "charge", amount: 50, entry_date: "2026-03-01", created_at: "2026-03-01T00:00:00Z" }),
      ],
      names,
    );
    const w = statementWindow(lines, "2026-02-01", "2026-02-28");
    expect(w.opening).toBe(1000);
    expect(w.lines.map((l) => l.balance)).toEqual([600]);
    expect(statementWindow(lines, null, null).lines).toHaveLength(3);
  });
});
