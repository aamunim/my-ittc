import { describe, expect, it } from "vitest";
import {
  hasReceiptFilters,
  isBareNumber,
  looksLikeWholeReceiptNo,
  readReceiptParams,
  receiptListHref,
  receiptNoSearch,
  receiptRange,
  receiptSearchFilter,
} from "@/lib/receipt-list";

const ID = "11111111-2222-3333-4444-555555555555";

describe("receipt list params", () => {
  it("reads only known values and puts a reversed range right", () => {
    const p = readReceiptParams({ q: "  MI-2026  ", from: "2026-12-10", to: "2026-12-01", kind: "x", purpose: "zz", method: "cash", state: "cancelled", staff: "nope", page: "3" });
    expect(p).toEqual({ q: "MI-2026", from: "2026-12-01", to: "2026-12-10", kind: "", purpose: "", method: "cash", state: "cancelled", staff: "", page: 3 });
    expect(readReceiptParams({ staff: "online" }).staff).toBe("online");
    expect(readReceiptParams({ staff: ID }).staff).toBe(ID);
    expect(readReceiptParams({ purpose: "old_due" }).purpose).toBe("old_due");
    expect(receiptListHref(readReceiptParams({ purpose: "service" }))).toBe("/receipts?purpose=service");
    expect(readReceiptParams({ page: "-4" }).page).toBe(1);
  });

  it("writes links that go back to page 1 when a filter changes", () => {
    const p = readReceiptParams({ q: "12", page: "4" });
    expect(receiptListHref(p, { page: 5 })).toBe("/receipts?q=12&page=5");
    expect(receiptListHref(p, { method: "bkash" })).toBe("/receipts?q=12&method=bkash");
    expect(receiptListHref(readReceiptParams({}))).toBe("/receipts");
    expect(hasReceiptFilters(readReceiptParams({}))).toBe(false);
    expect(hasReceiptFilters(p)).toBe(true);
  });

  it("turns the dates into Dhaka day bounds", () => {
    expect(receiptRange(readReceiptParams({ from: "2026-12-01", to: "2026-12-31" }))).toEqual({
      start: "2026-12-01T00:00:00+06:00",
      end: "2027-01-01T00:00:00+06:00",
    });
    expect(receiptRange(readReceiptParams({}))).toEqual({ start: null, end: null });
  });
});

describe("receipt number search", () => {
  it("reads Bangla digits and drops filter characters", () => {
    expect(receiptNoSearch("mi-২০২৬-০০০১২৩")).toBe("MI-2026-000123");
    expect(receiptNoSearch("1,2)(\"x*%")).toBe("12X");
  });

  it("matches the number, the old number or the students", () => {
    expect(receiptSearchFilter("১২৩", [])).toBe("receipt_no.ilike.*123*,external_receipt_no.ilike.*123*");
    expect(receiptSearchFilter("রহিম", [ID, "bad"])).toBe(`student_id.in.(${ID})`);
    expect(receiptSearchFilter("রহিম", [])).toBeNull();
    // Letters alone are no receipt number.
    expect(receiptSearchFilter("MI", [])).toBeNull();
  });

  it("knows a whole receipt number", () => {
    expect(looksLikeWholeReceiptNo("MI-2026-000123")).toBe(true);
    expect(looksLikeWholeReceiptNo("এমআই-২০২৬-০০০১২৩")).toBe(false);
    expect(looksLikeWholeReceiptNo("MI-২০২৬-০০০১২৩")).toBe(true);
    expect(looksLikeWholeReceiptNo("2026-0001")).toBe(false);
    // Numbers from a series started with its own start number.
    expect(looksLikeWholeReceiptNo("৫০০০১")).toBe(true);
    expect(looksLikeWholeReceiptNo("ittc-50001")).toBe(true);
    expect(looksLikeWholeReceiptNo("2026-000123")).toBe(true);
    expect(looksLikeWholeReceiptNo("123")).toBe(false);
    expect(looksLikeWholeReceiptNo("01712345678")).toBe(false);
    expect(isBareNumber("৫০০০১")).toBe(true);
    expect(isBareNumber("ITTC-50001")).toBe(false);
  });
});
