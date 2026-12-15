import { describe, expect, it } from "vitest";
import { daysBetween, matchPreset, presetRange, readRange } from "@/lib/reports";

describe("report ranges", () => {
  it("knows the presets", () => {
    expect(presetRange("today", "2026-12-16")).toEqual({ from: "2026-12-16", to: "2026-12-16" });
    expect(presetRange("yesterday", "2026-12-01")).toEqual({ from: "2026-11-30", to: "2026-11-30" });
    expect(presetRange("month", "2026-12-16")).toEqual({ from: "2026-12-01", to: "2026-12-16" });
    expect(presetRange("last_month", "2026-12-16")).toEqual({ from: "2026-11-01", to: "2026-11-30" });
    expect(presetRange("last_month", "2027-01-05")).toEqual({ from: "2026-12-01", to: "2026-12-31" });
    expect(presetRange("last_month", "2028-03-10")).toEqual({ from: "2028-02-01", to: "2028-02-29" });
  });
  it("reads a range from the URL", () => {
    expect(readRange(undefined, undefined, "2026-12-16")).toEqual({ from: "2026-12-16", to: "2026-12-16", cut: false });
    expect(readRange("2026-12-10", "2026-12-01", "2026-12-16")).toEqual({ from: "2026-12-01", to: "2026-12-10", cut: false });
    expect(readRange("2026-12-10", "junk", "2026-12-16")).toEqual({ from: "2026-12-10", to: "2026-12-10", cut: false });
    expect(readRange("2020-01-01", "2026-12-16", "2026-12-16")).toMatchObject({ to: "2026-12-16", cut: true });
    expect(readRange(["2026-12-01"], undefined, "2026-12-16")).toEqual({ from: "2026-12-16", to: "2026-12-16", cut: false });
  });
  it("matches presets and counts days", () => {
    expect(matchPreset({ from: "2026-12-01", to: "2026-12-16" }, "2026-12-16")).toBe("month");
    expect(matchPreset({ from: "2026-12-02", to: "2026-12-16" }, "2026-12-16")).toBeNull();
    expect(daysBetween("2026-10-16", "2026-12-16")).toBe(61);
  });
});
