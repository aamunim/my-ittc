import { describe, expect, it } from "vitest";
import { cleanNotes, notesTotal, parseCount, parseLoose, verdict } from "@/lib/cash-close";

describe("cash count", () => {
  it("reads counts and loose money", () => {
    expect(parseCount("")).toBe(0);
    expect(parseCount("১৫")).toBe(15);
    expect(parseCount("1.5")).toBeNull();
    expect(parseCount("-2")).toBeNull();
    expect(parseLoose("৳২০.৫০")).toBe(20.5);
    expect(parseLoose("abc")).toBeNull();
  });
  it("adds the notes up", () => {
    expect(notesTotal({ "1000": 15, "500": 14, "100": 9, "50": 4, "20": 5, "10": 3, loose: 20 })).toBe(23250);
    expect(cleanNotes({ "1000": 2, "500": 0, loose: 0 })).toEqual({ "1000": 2 });
  });
  it("says short, over or matched", () => {
    expect(verdict(23850, 24000)).toEqual({ tone: "short", amount: 150 });
    expect(verdict(100.1, 100)).toEqual({ tone: "over", amount: 0.1 });
    expect(verdict(5, 5)).toEqual({ tone: "ok", amount: 0 });
  });
});
