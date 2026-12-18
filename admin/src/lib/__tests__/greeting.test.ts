import { describe, expect, it } from "vitest";
import { greeting, today } from "@/lib/greeting";

describe("sign-in greeting", () => {
  // Times in UTC; Dhaka is six hours ahead.
  it("follows the clock in Dhaka", () => {
    expect(greeting(new Date("2026-12-18T00:30:00Z"))).toBe("শুভ সকাল"); // 06:30
    expect(greeting(new Date("2026-12-18T07:00:00Z"))).toBe("শুভ দুপুর"); // 13:00
    expect(greeting(new Date("2026-12-18T12:00:00Z"))).toBe("শুভ সন্ধ্যা"); // 18:00
    expect(greeting(new Date("2026-12-18T16:00:00Z"))).toBe("শুভ রাত্রি"); // 22:00
    expect(greeting(new Date("2026-12-17T21:30:00Z"))).toBe("শুভ রাত্রি"); // 03:30
  });

  it("writes the date in Bangla, on Dhaka's day", () => {
    const d = today(new Date("2026-12-17T19:00:00Z")); // already the 18th in Dhaka
    expect(d).toContain("১৮");
    expect(d).toContain("ডিসেম্বর");
  });
});
