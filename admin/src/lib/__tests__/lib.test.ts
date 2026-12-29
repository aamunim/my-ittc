import { describe, expect, it } from "vitest";
import { bnDate, bnNumber, taka } from "@/lib/format";
import { normalizeBdPhone } from "@/lib/phone";
import { safeNext } from "@/lib/safe-next";
import { studentSearchFilter } from "@/lib/search";

describe("format", () => {
  it("writes money in Bangla with lakh grouping", () => {
    expect(taka(612000)).toBe("৳৬,১২,০০০");
    expect(taka("4000.50")).toBe("৳৪,০০০.৫");
    expect(taka(-2000)).toBe("− ৳২,০০০");
    expect(taka(null)).toBe("—");
  });
  it("writes numbers in Bangla", () => {
    expect(bnNumber(312)).toBe("৩১২");
    expect(bnNumber("abc")).toBe("—");
  });
  it("keeps a calendar date on its day in Dhaka", () => {
    expect(bnDate("2026-12-20")).toBe("২০ ডিসেম্বর, ২০২৬");
    // 20:30 UTC on the 19th is already the 20th in Dhaka.
    expect(bnDate("2026-12-19T20:30:00Z")).toBe("২০ ডিসেম্বর, ২০২৬");
  });
});

describe("normalizeBdPhone", () => {
  it.each([
    ["01712345678", "01712345678"],
    ["+880 1712-345678", "01712345678"],
    ["8801712345678", "01712345678"],
    ["01212345678", null],
    ["1712345678", null],
    ["", null],
    ["০১৭১২৩৪৫৬৭৮", "01712345678"],
  ])("%s", (input, want) => {
    expect(normalizeBdPhone(input)).toBe(want);
  });
});

describe("safeNext", () => {
  it.each([
    ["/students?q=1", "/students?q=1"],
    ["https://evil.example", "/"],
    ["//evil.example", "/"],
    ["/\\evil.example", "/"],
    ["students", "/"],
    [undefined, "/"],
  ])("%s", (input, want) => {
    expect(safeNext(input)).toBe(want);
  });
});

describe("studentSearchFilter", () => {
  it("searches phones exactly, after normalizing", () => {
    expect(studentSearchFilter("+880 1711-111111")).toBe(
      "phone.eq.01711111111,guardian_phone.eq.01711111111",
    );
  });
  it("searches codes and names by part", () => {
    expect(studentSearchFilter("  ITTC-24 ")).toBe(
      "student_code.ilike.*ITTC-24*,full_name.ilike.*ITTC-24*",
    );
  });
  it("cannot add filter conditions", () => {
    const f = studentSearchFilter("a),id.eq.(x,b*");
    expect(f).toBe("student_code.ilike.*a id.eq. x b*,full_name.ilike.*a id.eq. x b*");
  });
  it("ignores empty input", () => {
    expect(studentSearchFilter("  ")).toBeNull();
    expect(studentSearchFilter(null)).toBeNull();
  });
});
