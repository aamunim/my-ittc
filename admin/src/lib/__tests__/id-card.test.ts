import { describe, expect, it } from "vitest";
import { CODE128_PATTERNS, code128Bars, code128Values } from "@/lib/code128";
import { DEFAULT_DESIGN, checkDesign, paginate, toDesign, sheets } from "@/lib/id-card";

describe("code 128", () => {
  it("has 106 symbols of 11 modules each", () => {
    expect(CODE128_PATTERNS).toHaveLength(106);
    for (const p of CODE128_PATTERNS) expect([...p].reduce((a, c) => a + Number(c), 0)).toBe(11);
  });

  it("adds start B and the check symbol", () => {
    // Start B (104) + 'A' (33): (104 + 33 * 1) % 103 = 34.
    expect(code128Values("A")).toEqual([104, 33, 34]);
    expect(code128Values("")).toBeNull();
    expect(code128Values("আ")).toBeNull();
  });

  it("is 11 modules a character plus start, check and stop", () => {
    expect(code128Bars("ITTC-27-0001")?.width).toBe(11 * 14 + 13);
  });
});

describe("id card design", () => {
  it("falls back to the default for anything missing or wrong", () => {
    expect(toDesign(null)).toEqual(DEFAULT_DESIGN);
    const d = toDesign({ orientation: "sideways", color: "red", show: { photo: false } });
    expect(d.orientation).toBe("portrait");
    expect(d.color).toBe(DEFAULT_DESIGN.color);
    expect(d.show.photo).toBe(false);
    expect(d.show.barcode).toBe(true);
  });

  it("checks the form", () => {
    const ok = checkDesign({ orientation: "landscape", color: "#ABCDEF", title: " কার্ড ", valid_until: "", rules: "এক\r\nদুই", signature_label: "অধ্যক্ষ", show: ["photo"] });
    expect(ok.ok && ok.design).toMatchObject({ orientation: "landscape", color: "#abcdef", title: "কার্ড", rules: "এক\nদুই" });
    expect(ok.ok && ok.design.show.barcode).toBe(false);
    const bad = checkDesign({ orientation: "x", color: "x", title: "", valid_until: "", rules: "", signature_label: "", show: [] });
    expect(bad.ok ? [] : Object.keys(bad.errors).sort()).toEqual(["color", "orientation", "title"]);
  });

  it("puts each back behind its front when printed on both sides", () => {
    const { fronts, backs } = paginate([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], "portrait");
    expect(fronts).toEqual([[1, 2, 3, 4, 5, 6, 7, 8, 9], [10, 11, null]]);
    expect(backs).toEqual([[3, 2, 1, 6, 5, 4, 9, 8, 7], [null, 11, 10]]);
  });
});

describe("card presets", () => {
  it("apply a look and keep the words already written", async () => {
    const { CARD_PRESETS, applyCardLook, hasCardLook } = await import("@/lib/id-card");
    const mine = { ...DEFAULT_DESIGN, title: "আমার কার্ড", rules: "নিয়ম" };
    for (const p of CARD_PRESETS) {
      const d = applyCardLook(mine, p.look);
      expect(toDesign(d)).toEqual(d);
      expect(d.title).toBe("আমার কার্ড");
      expect(d.rules).toBe("নিয়ম");
      expect(hasCardLook(d, p.look)).toBe(true);
    }
    expect(hasCardLook(DEFAULT_DESIGN, CARD_PRESETS[2].look)).toBe(false);
  });
});

describe("sheets", () => {
  it("puts each back beside its front, or behind it", () => {
    const [first, last] = sheets([1, 2, 3, 4], "portrait", "together");
    expect(first).toMatchObject({ cols: 2, rows: 3 });
    expect(first.cells.map((c) => `${c?.card}${c?.back ? "b" : "f"}`)).toEqual(["1f", "1b", "2f", "2b", "3f", "3b"]);
    expect(last.cells).toHaveLength(2);
    const duplex = sheets([1], "portrait", "duplex");
    expect(duplex.map((p) => p.cells.filter(Boolean))).toEqual([[{ card: 1, back: false }], [{ card: 1, back: true }]]);
    expect(sheets([1], "portrait", "front")).toHaveLength(1);
    expect(sheets([1, 2, 3, 4, 5, 6], "landscape", "together")).toHaveLength(2);
  });
});
