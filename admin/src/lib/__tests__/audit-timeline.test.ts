import { describe, expect, it } from "vitest";
import { auditGroupOf, dhakaDay, groupAuditDays, readAuditFilters, receiptAuditFilter } from "../audit";

const ID = "0f0e0d0c-0000-4000-8000-000000000001";

describe("audit timeline helpers", () => {
  it("reads a receipt filter only when it is an id", () => {
    expect(readAuditFilters({ receipt: ID }, "2026-12-16").receipt).toBe(ID);
    expect(readAuditFilters({ receipt: "x),or(" }, "2026-12-16").receipt).toBe("");
  });

  it("finds the group of a table", () => {
    expect(auditGroupOf("fee_heads")).toBe("fees");
    expect(auditGroupOf("receipts")).toBe("receipts");
    expect(auditGroupOf("nope")).toBe("");
    expect(auditGroupOf(null)).toBe("");
  });

  it("puts a timestamp on its Dhaka day", () => {
    expect(dhakaDay("2026-12-15T18:30:00Z")).toBe("2026-12-16");
    expect(dhakaDay("2026-12-15T17:59:00Z")).toBe("2026-12-15");
    expect(dhakaDay("bad")).toBe("");
  });

  it("splits rows into days in order", () => {
    const g = groupAuditDays([{ at: "2026-12-16T05:00:00Z" }, { at: "2026-12-16T01:00:00Z" }, { at: "2026-12-14T05:00:00Z" }]);
    expect(g.map((d) => [d.day, d.rows.length])).toEqual([
      ["2026-12-16", 2],
      ["2026-12-14", 1],
    ]);
  });

  it("builds the receipt filter", () => {
    const f = receiptAuditFilter(ID);
    expect(f).toContain(`row_id.eq.${ID}`);
    expect(f).toContain(`refund_of.eq.${ID}`);
    expect(f.split("),and(").length).toBe(4);
  });
});
