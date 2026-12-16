import { describe, expect, it } from "vitest";
import { presetRange } from "./reports";
import { HEAT, change, fillDays, heatStep, niceMax } from "./report-view";

describe("fillDays", () => {
  it("gives every day, zero where nothing came in", () => {
    const rows = [
      { day: "2026-12-14", paid: 500 },
      { day: "2026-12-16", paid: 200 },
    ];
    expect(fillDays("2026-12-13", "2026-12-16", rows, (r) => r.paid)).toEqual([
      { day: "2026-12-13", value: 0 },
      { day: "2026-12-14", value: 500 },
      { day: "2026-12-15", value: 0 },
      { day: "2026-12-16", value: 200 },
    ]);
  });
  it("crosses a month end", () =>
    expect(fillDays("2026-11-30", "2026-12-01", [], () => 0).map((d) => d.day)).toEqual(["2026-11-30", "2026-12-01"]));
});

describe("change", () => {
  it("is the percent up or down", () => {
    expect(change(120, 100)).toBe(20);
    expect(change(75, 100)).toBe(-25);
  });
  it("is null with nothing before", () => expect(change(500, 0)).toBeNull());
});

describe("niceMax", () => {
  it("rounds up to a readable top", () => {
    expect(niceMax(8700)).toBe(10000);
    expect(niceMax(18000)).toBe(20000);
    expect(niceMax(2100)).toBe(2500);
    expect(niceMax(40000)).toBe(50000);
    expect(niceMax(0)).toBe(1);
  });
});

describe("heatStep", () => {
  it("spreads values over the steps", () => {
    expect(heatStep(0, 100)).toBe(-1);
    expect(heatStep(1, 100)).toBe(0);
    expect(heatStep(100, 100)).toBe(HEAT.length - 1);
    expect(heatStep(50, 100)).toBe(2);
  });
});

describe("week preset", () => {
  it("is the last seven days with today", () =>
    expect(presetRange("week", "2026-12-16")).toEqual({ from: "2026-12-10", to: "2026-12-16" }));
});
