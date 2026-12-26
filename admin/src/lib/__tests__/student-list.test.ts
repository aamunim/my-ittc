import { describe, expect, it } from "vitest";
import { normalizeBdPhone } from "@/lib/phone";
import { csvField, csvPhone, listHref, readListParams, whatsappLink } from "@/lib/student-list";

const C = "11111111-1111-4111-8111-111111111111";

describe("list params", () => {
  it("reads and drops what is not valid", () => {
    const p = readListParams({ q: "  rahim ", course: C, batch: "x", status: "dropped", money: "overdue", blood: "AB+", sort: "due", page: "3" });
    expect(p).toMatchObject({ q: "rahim", course: C, batch: "", status: "dropped", money: "overdue", blood: "AB+", sort: "due", page: 3 });
    expect(readListParams({ status: "active", sort: "zzz", blood: "C" })).toMatchObject({ status: "", sort: "code", blood: "" });
  });
  it("writes back, page 1 on a filter change", () => {
    const p = readListParams({ q: "a", page: "4", peek: C });
    expect(listHref(p)).toBe(`/students?q=a&page=4&peek=${C}`);
    expect(listHref(p, { money: "due" })).toBe("/students?q=a&money=due");
    expect(listHref(p, { page: 5 })).toBe(`/students?q=a&page=5&peek=${C}`);
    expect(listHref(readListParams({}), {}, "/students/export")).toBe("/students/export");
    expect(listHref(readListParams({ plan: "none" }))).toBe("/students?plan=none");
    expect(readListParams({ plan: "x" }).noPlan).toBe(false);
  });
});

describe("helpers", () => {
  it("whatsapp and csv", () => {
    expect(whatsappLink("01712345678")).toBe("https://wa.me/8801712345678");
    expect(whatsappLink("123")).toBeNull();
    expect(csvField('a,"b"')).toBe('"a,""b"""');
    expect(csvPhone("01712345678")).toBe("01712-345678");
    expect(normalizeBdPhone(csvPhone("01712345678"))).toBe("01712345678");
    expect(csvPhone(null)).toBe("");
    expect(csvField("=1+1")).toBe("'=1+1");
    expect(csvField(null)).toBe("");
  });
});
