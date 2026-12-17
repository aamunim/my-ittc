import { describe, expect, it } from "vitest";
import { SMS_PROVIDERS, bnTakaPlain, fillTemplate, smsParts, validUrlTemplate } from "@/lib/sms";

describe("smsParts", () => {
  it("counts like the database", () => {
    expect(smsParts("")).toBe(0);
    expect(smsParts("a".repeat(160))).toBe(1);
    expect(smsParts("a".repeat(161))).toBe(2);
    expect(smsParts("ক".repeat(70))).toBe(1);
    expect(smsParts("ক".repeat(71))).toBe(2);
    expect(smsParts("ক".repeat(135))).toBe(3);
  });
});

describe("fillTemplate", () => {
  it("fills every placeholder with Bangla digits for money and dates", () => {
    const t = "{name} ({id}) {course}/{batch}: ৳{due}, late ৳{overdue}, next {next_date} ৳{next_amount}. {link}  - {institution}";
    expect(
      fillTemplate(t, {
        name: "রহিম",
        id: "S-1",
        due: 12500,
        overdue: 2000.4,
        nextDate: "2027-01-15",
        nextAmount: 3000,
        course: "C",
        batch: "B",
        institution: "ITTC",
        link: "",
      }),
    ).toBe("রহিম (S-1) C/B: ৳১২,৫০০, late ৳২,০০০, next ১৫/০১/২০২৭ ৳৩,০০০. - ITTC");
  });
  it("leaves the next installment out when there is none", () => {
    expect(fillTemplate("[{next_date}][{next_amount}]", { name: "", id: "", due: 0, overdue: 0, nextDate: null, nextAmount: null, course: "", batch: "", institution: "", link: "" })).toBe(
      "[][]",
    );
    expect(bnTakaPlain(0)).toBe("০");
  });
});

describe("send address", () => {
  it("every preset is usable", () => {
    for (const p of SMS_PROVIDERS) expect(validUrlTemplate(p.url)).toBe(true);
    expect(validUrlTemplate("https://x/?to={to}")).toBe(false);
    expect(validUrlTemplate("javascript:{to}{message}")).toBe(false);
  });
});
