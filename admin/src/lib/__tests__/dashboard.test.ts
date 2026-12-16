import { describe, expect, it } from "vitest";
import { dhakaHour, greeting, niceStep, shortTaka, tillSummary, toDays } from "@/lib/dashboard";

describe("dashboard helpers", () => {
  it("reads rows and skips broken ones", () => {
    expect(toDays([{ day: "2026-12-16", amount: "1500.00", online: "0", receipts: 2 }, { day: "x" }])).toEqual([
      { day: "2026-12-16", amount: 1500, online: 0, receipts: 2 },
    ]);
    expect(toDays(null)).toEqual([]);
  });

  it("compares today with the usual open day", () => {
    const d = (amount: number) => ({ day: "2026-12-01", amount, online: 0, receipts: 0 });
    const s = tillSummary([d(1000), d(0), d(3000), d(1000)]);
    expect(s).toEqual({ today: 1000, yesterday: 3000, average: 2000, ratio: 0.5 });
    expect(tillSummary([d(500)]).ratio).toBeNull();
    expect(tillSummary([]).today).toBe(0);
  });

  it("greets by the Dhaka hour", () => {
    expect(greeting(9)).toBe("শুভ সকাল");
    expect(greeting(13)).toBe("শুভ দুপুর");
    expect(greeting(18)).toBe("শুভ সন্ধ্যা");
    expect(greeting(23)).toBe("শুভ রাত্রি");
    expect(dhakaHour(new Date("2026-12-16T20:30:00Z"))).toBe(2);
  });

  it("picks round guide lines and short labels", () => {
    expect(niceStep(36500)).toBe(10000);
    expect(niceStep(90000)).toBe(20000);
    expect(niceStep(0)).toBe(1);
    expect(shortTaka(142000)).toBe("৳১.৪২ লা.");
    expect(shortTaka(1250)).toBe("৳১.২৫ হা.");
    expect(shortTaka(800)).toBe("৳৮০০");
  });
});
