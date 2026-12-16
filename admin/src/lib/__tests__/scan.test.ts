import { describe, expect, it } from "vitest";
import { ScanDetector, asciiScan, exactLike, parseScan, usKey } from "@/lib/scan";

const HOSTS = ["panel.example.com"];
const R = "0123456789abcdef0123456789abcdef";
const C = "0123456789abcdef01234567";

describe("parseScan", () => {
  it("reads receipt and card links of our own", () => {
    expect(parseScan(`https://panel.example.com/verify/${R}`, HOSTS)).toEqual({ kind: "receipt", token: R, foreign: null });
    expect(parseScan(`https://PANEL.example.com/c/${C}/`, HOSTS)).toEqual({ kind: "card", token: C, foreign: null });
  });
  it("marks another institute's links", () => {
    expect(parseScan(`https://other.example.org/verify/${R}`, HOSTS)).toEqual({ kind: "receipt", token: R, foreign: "other.example.org" });
    expect(parseScan(`http://other.example.org/c/${C}`, HOSTS)).toEqual({ kind: "card", token: C, foreign: "other.example.org" });
    expect(parseScan("https://shop.example.net/item/5", HOSTS)).toEqual({ kind: "link", host: "shop.example.net" });
  });
  it("reads bare tokens and student codes", () => {
    expect(parseScan(R, HOSTS)).toEqual({ kind: "receipt", token: R, foreign: null });
    expect(parseScan(C, HOSTS)).toEqual({ kind: "card", token: C, foreign: null });
    expect(parseScan(" ITTC-2025/014\r", HOSTS)).toEqual({ kind: "student", code: "ITTC-2025/014" });
  });
  it("gives up on anything else", () => {
    expect(parseScan("hello world", HOSTS)).toEqual({ kind: "unknown", text: "hello world" });
    expect(parseScan("https://", HOSTS).kind).toBe("unknown");
  });
});

describe("usKey", () => {
  it("types English whatever the layout", () => {
    expect(usKey("KeyA", false)).toBe("a");
    expect(usKey("KeyA", true)).toBe("A");
    expect(usKey("KeyA", false, true)).toBe("A");
    expect(usKey("KeyA", true, true)).toBe("a");
    expect(usKey("Digit7", false)).toBe("7");
    expect(usKey("Digit2", true)).toBe("@");
    expect(usKey("Numpad4", true)).toBe("4");
    expect(usKey("Semicolon", true)).toBe(":");
    expect(usKey("Slash", false)).toBe("/");
    expect(usKey("ShiftLeft", true)).toBeNull();
  });
  it("rebuilds a URL from key codes", () => {
    const keys: [string, boolean][] = [
      ["KeyH", false],
      ["KeyT", false],
      ["KeyT", false],
      ["KeyP", false],
      ["Semicolon", true],
      ["Slash", false],
      ["Slash", false],
    ];
    expect(keys.map(([c, s]) => usKey(c, s)).join("")).toBe("http://");
  });
});

describe("ScanDetector", () => {
  it("takes fast keys ending in Enter", () => {
    const d = new ScanDetector();
    "ABC-12".split("").forEach((ch, i) => d.push(ch, 1000 + i * 8));
    expect(d.finish(1050)).toBe("ABC-12");
    expect(d.length).toBe(0);
  });
  it("ignores a person typing", () => {
    const d = new ScanDetector();
    "ABC-12".split("").forEach((ch, i) => d.push(ch, 1000 + i * 120));
    expect(d.finish(1700)).toBeNull();
  });
  it("ignores too few characters", () => {
    const d = new ScanDetector();
    "AB".split("").forEach((ch, i) => d.push(ch, 1000 + i * 5));
    expect(d.finish(1015)).toBeNull();
  });
  it("starts again after a slow key", () => {
    const d = new ScanDetector();
    d.push("x", 0);
    "S-001".split("").forEach((ch, i) => d.push(ch, 500 + i * 10));
    expect(d.active(560)).toBe(true);
    expect(d.finish(560)).toBe("S-001");
  });
  it("needs Enter soon after the last key", () => {
    const d = new ScanDetector();
    "S-001".split("").forEach((ch, i) => d.push(ch, i * 10));
    expect(d.finish(2000)).toBeNull();
  });
});

describe("helpers", () => {
  it("turns Bangla digits into English", () => {
    expect(asciiScan("S-০১২")).toBe("S-012");
  });
  it("escapes like patterns", () => {
    expect(exactLike("A_1%")).toBe("A\\_1\\%");
  });
});
