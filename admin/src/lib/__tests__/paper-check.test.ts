import { describe, expect, it } from "vitest";
import { type PaperHit, type PaperRow, classifyHit, dhakaDate, findByNumber, paperSummary } from "@/lib/paper-check";

const row = (id: string, no: string, extra: Partial<PaperRow> = {}): PaperRow => ({
  id,
  no,
  kind: "payment",
  amount: 500,
  method: "cash",
  at: "2026-12-16T05:00:00Z",
  cancelled: false,
  student: "Student",
  code: "S-1",
  checkedAt: null,
  how: null,
  ...extra,
});
const ROWS = [
  row("a", "R-0001"),
  row("b", "R-0002", { cancelled: true }),
  row("c", "R-0003", { checkedAt: "2026-12-16T10:00:00Z", how: "scan" }),
];
const LIST = { staffId: "me", day: "2026-12-16" };

function hit(extra: Partial<Extract<PaperHit, { found: true }>> = {}): PaperHit {
  return {
    found: true,
    already: false,
    receipt_id: "a",
    receipt_no: "R-0001",
    kind: "payment",
    amount: 500,
    received_at: "2026-12-16T05:00:00Z",
    received_by: "me",
    received_by_name: "Me",
    cancelled: false,
    imported: false,
    student_name: "Student",
    checked_at: "2026-12-16T11:00:00Z",
    checked_by_name: "Me",
    ...extra,
  };
}

describe("classifyHit", () => {
  it("matches a paper on the list", () => {
    expect(classifyHit(hit(), ROWS, LIST)).toMatchObject({ tone: "ok", rowId: "a", extra: false });
  });
  it("warns on a second scan and on a cancelled one", () => {
    expect(classifyHit(hit({ already: true }), ROWS, LIST)).toMatchObject({ tone: "warn", rowId: "a" });
    expect(classifyHit(hit({ receipt_id: "b", receipt_no: "R-0002", cancelled: true }), ROWS, LIST)).toMatchObject({
      tone: "warn",
      rowId: "b",
    });
  });
  it("says why a paper is not on the list", () => {
    const v = classifyHit(
      hit({ receipt_id: "z", received_by: "other", received_by_name: "Other", received_at: "2026-12-14T05:00:00Z" }),
      ROWS,
      LIST,
    );
    expect(v).toMatchObject({ tone: "bad", extra: true, rowId: null });
    expect(v.detail).toBe("নিয়েছেন Other · অন্য দিনের (2026-12-14)");
    expect(classifyHit(hit({ receipt_id: "z", received_by: null }), ROWS, LIST).detail).toBe("অনলাইনে নেওয়া");
  });
  it("flags unknown papers", () => {
    expect(classifyHit({ found: false }, ROWS, LIST)).toMatchObject({ tone: "bad", extra: true });
  });
});

describe("paperSummary", () => {
  it("counts live receipts only", () => {
    expect(paperSummary(ROWS)).toEqual({ total: 2, checked: 1, missing: 1, missingAmount: 500, cancelled: 1 });
  });
});

describe("helpers", () => {
  it("uses the Dhaka date", () => {
    expect(dhakaDate("2026-12-16T19:00:00Z")).toBe("2026-12-17");
  });
  it("finds a typed number", () => {
    expect(findByNumber(ROWS, " r-0003 ")?.id).toBe("c");
    expect(findByNumber(ROWS, "0002")?.id).toBe("b");
    expect(findByNumber(ROWS, "01")).toBeNull();
    expect(findByNumber(ROWS, "")).toBeNull();
  });
});
