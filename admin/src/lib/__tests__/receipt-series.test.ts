import { describe, expect, it } from "vitest";
import { checkSeries, formatReceiptNo, groupSeries, highestFromError, nextReceiptNo, registerRange, withGaps, type SeriesRow, type SeriesYear } from "@/lib/receipt-series";

const row = (over: Partial<SeriesRow>): SeriesRow => ({
  id: "s1",
  prefix: "",
  yearly_reset: false,
  start_no: 50001,
  start_year: 2026,
  note: null,
  started_at: "2026-12-17T04:00:00Z",
  started_by: null,
  closed_at: null,
  closed_by: null,
  ...over,
});
const year = (over: Partial<SeriesYear>): SeriesYear => ({
  series_id: "s1", prefix: "", yearly_reset: false, start_no: 50001, note: null, started_at: "", started_by: null, closed_at: null,
  year: 0, first_no: 50001, last_no: 50003, first_text: "50001", last_text: "50003", issued: 3, cancelled: 0, live_amount: 0, cancelled_amount: 0, missing: 0,
  ...over,
});

describe("formatReceiptNo", () => {
  it("matches the database", () => {
    expect(formatReceiptNo("ITTC", true, 2026, 12)).toBe("ITTC-2026-000012");
    expect(formatReceiptNo("ITTC", false, 2026, 50001)).toBe("ITTC-50001");
    expect(formatReceiptNo("", false, 2026, 50001)).toBe("50001");
    expect(formatReceiptNo("", true, 2026, 1234567)).toBe("2026-1234567");
  });
});

describe("checkSeries", () => {
  it("takes Bangla digits and upper-cases the prefix", () => {
    expect(checkSeries({ prefix: " mi ", start: "৫০,০০১", yearly: false, note: " new  book " })).toEqual({
      ok: true,
      value: { prefix: "MI", start: 50001, yearly: false, note: "new book" },
    });
  });
  it("refuses bad input", () => {
    const r = checkSeries({ prefix: "IT-1", start: "0", yearly: true, note: " " });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.errors).sort()).toEqual(["note", "prefix", "start"]);
    expect(checkSeries({ prefix: "", start: "1000000000", yearly: false, note: "x" }).ok).toBe(false);
    expect(checkSeries({ prefix: "", start: "12.5", yearly: false, note: "x" }).ok).toBe(false);
  });
});

describe("series", () => {
  it("reads the highest number from the refusal", () => {
    expect(highestFromError("series_start_too_low highest=50003")).toBe(50003);
    expect(highestFromError("other")).toBeNull();
  });
  it("puts the open series first and gives its next number", () => {
    const list = groupSeries(
      [row({ id: "old", prefix: "ITTC", yearly_reset: true, start_no: 1, closed_at: "2026-12-17T03:00:00Z", started_at: "2026-01-01T00:00:00Z" }), row({})],
      [year({}), year({ series_id: "old", year: 2026, last_no: 120 })],
    );
    expect(list.map((s) => s.id)).toEqual(["s1", "old"]);
    expect(nextReceiptNo(list[0], 2026)).toBe("50004");
    expect(nextReceiptNo(list[1], 2026)).toBe("ITTC-2026-000121");
    expect(nextReceiptNo(list[1], 2027)).toBe("ITTC-2027-000001");
    expect(nextReceiptNo({ ...row({}), years: [] }, 2026)).toBe("50001");
  });
});

describe("register", () => {
  it("pages by whole blocks of numbers", () => {
    expect(registerRange(50001, 50250, 1)).toEqual({ from: 50001, to: 50100, pages: 3 });
    expect(registerRange(50001, 50250, 3)).toEqual({ from: 50201, to: 50250, pages: 3 });
    expect(registerRange(50001, 50250, 9)).toEqual({ from: 50201, to: 50250, pages: 3 });
  });
  it("puts missing numbers between receipts", () => {
    const items = withGaps([{ serial_no: 1 }, { serial_no: 4 }], [{ from_no: 2, to_no: 3 }, { from_no: 200, to_no: 300 }], { from: 1, to: 100 });
    expect(items.map((i) => (i.kind === "gap" ? `${i.from}-${i.to}` : i.row.serial_no))).toEqual([1, "2-3", 4]);
    const cut = withGaps([], [{ from_no: 90, to_no: 120 }], { from: 101, to: 200 });
    expect(cut).toEqual([{ kind: "gap", from: 101, to: 120 }]);
  });
});
