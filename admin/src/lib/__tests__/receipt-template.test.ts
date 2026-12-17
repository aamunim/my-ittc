import { describe, expect, it } from "vitest";
import { takaInWords } from "@/lib/bangla-words";
import { DEFAULT_TEMPLATE, checkTemplate, copiesOf, printOrdinal, showsOn, toTemplate } from "@/lib/receipt-template";

const form = {
  name: " সাধারণ  রসিদ ",
  paper: "thermal80",
  title: "জমা",
  refund_title: "ফেরত",
  color: "#0B6A93",
  size: "sm",
  show: ["qr", "words"],
  signature_label: "",
};

describe("takaInWords", () => {
  it("writes amounts the Bangla way", () => {
    expect(takaInWords(3000)).toBe("তিন হাজার টাকা মাত্র");
    expect(takaInWords(3500)).toBe("তিন হাজার পাঁচশত টাকা মাত্র");
    expect(takaInWords(125450.5)).toBe("এক লক্ষ পঁচিশ হাজার চারশত পঞ্চাশ টাকা পঞ্চাশ পয়সা মাত্র");
    expect(takaInWords(23_00_00_099)).toBe("তেইশ কোটি নিরানব্বই টাকা মাত্র");
    expect(takaInWords(0)).toBe("শূন্য টাকা মাত্র");
  });
});

describe("toTemplate", () => {
  it("fills in anything missing or wrong", () => {
    expect(toTemplate(null)).toEqual(DEFAULT_TEMPLATE);
    const t = toTemplate({ paper: "a3", color: "red", show: { qr: false, bogus: true }, title: "  " });
    expect(t.paper).toBe("a5");
    expect(t.color).toBe(DEFAULT_TEMPLATE.color);
    expect(t.show.qr).toBe(false);
    expect(t.show.logo).toBe(true);
    expect(t.title).toBe(DEFAULT_TEMPLATE.title);
    expect(Object.keys(t.show)).not.toContain("bogus");
  });
});

describe("checkTemplate", () => {
  it("builds a config from the form", () => {
    const r = checkTemplate(form);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.name).toBe("সাধারণ রসিদ");
      expect(r.config.paper).toBe("thermal80");
      expect(r.config.color).toBe("#0b6a93");
      expect(r.config.show.qr).toBe(true);
      expect(r.config.show.logo).toBe(false);
      expect(r.config.signature_label).toBe(DEFAULT_TEMPLATE.signature_label);
    }
  });
  it("reports bad fields", () => {
    const r = checkTemplate({ ...form, name: "", paper: "a3", color: "blue", title: "" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.errors).sort()).toEqual(["color", "name", "paper", "title"]);
  });
});

describe("receipt presets", () => {
  it("are all valid designs with distinct keys", async () => {
    const { RECEIPT_PRESETS, receiptPreset } = await import("@/lib/receipt-template");
    expect(new Set(RECEIPT_PRESETS.map((p) => p.key)).size).toBe(RECEIPT_PRESETS.length);
    for (const p of RECEIPT_PRESETS) expect(toTemplate(p.config)).toEqual(p.config);
    expect(receiptPreset("blue")?.config.color).toBe("#0b6e99");
    expect(receiptPreset("nope")).toBeNull();
  });
});

describe("applying a receipt preset", () => {
  it("changes the look and keeps the words", async () => {
    const { RECEIPT_PRESETS, applyReceiptLook, hasReceiptLook } = await import("@/lib/receipt-template");
    const mine = { ...DEFAULT_TEMPLATE, title: "আমার রসিদ", refund_title: "ফেরত", signature_label: "হিসাবরক্ষক" };
    for (const p of RECEIPT_PRESETS) {
      const t = applyReceiptLook(mine, p.config);
      expect(t.title).toBe("আমার রসিদ");
      expect(t.signature_label).toBe("হিসাবরক্ষক");
      expect(hasReceiptLook(t, p.config)).toBe(true);
    }
  });
});

describe("copies", () => {
  it("knows each paper's copies and their order", () => {
    expect(copiesOf(DEFAULT_TEMPLATE)).toEqual(["student"]);
    expect(copiesOf({ ...DEFAULT_TEMPLATE, paper: "a4" })).toEqual(["student", "office"]);
    expect(copiesOf({ ...DEFAULT_TEMPLATE, paper: "a4l" })).toEqual(["office", "student"]);
    expect(copiesOf({ ...DEFAULT_TEMPLATE, paper: "a4l", swap: true })).toEqual(["student", "office"]);
    expect(copiesOf({ ...DEFAULT_TEMPLATE, paper: "thermal80" })).toEqual(["student"]);
    expect(copiesOf({ ...DEFAULT_TEMPLATE, paper: "thermal80", copies: 2 })).toEqual(["office", "student"]);
  });
  it("shows an item on the copies chosen", () => {
    const t = toTemplate({ paper: "a4l", show: { payer_signature: true, qr: true }, where: { qr: "student", logo: "nowhere" } });
    expect(showsOn(t, "payer_signature", "office")).toBe(true);
    expect(showsOn(t, "payer_signature", "student")).toBe(true);
    expect(showsOn(t, "qr", "office")).toBe(false);
    expect(showsOn(t, "qr", "student")).toBe(true);
    expect(t.where.logo).toBeUndefined();
    // An old design (no "where") keeps the payer's signature to the office copy.
    const old = toTemplate({ paper: "a4", show: { payer_signature: true } });
    expect(showsOn(old, "payer_signature", "student")).toBe(false);
    // With one copy, whatever is ticked shows.
    expect(showsOn(old, "payer_signature", null)).toBe(true);
    expect(showsOn(t, "logo", null)).toBe(t.show.logo);
  });
  it("reads form choices", () => {
    const r = checkTemplate({ ...form, paper: "thermal80", copies: "2", thermal_cut: "line", swap: true, where: { qr: "office" } });
    expect(r.ok && [r.config.copies, r.config.thermal_cut, r.config.swap, r.config.where.qr]).toEqual([2, "line", true, "office"]);
  });
  it("writes print ordinals in Bangla", () => {
    expect([2, 3, 4, 6, 11].map(printOrdinal)).toEqual(["২য়", "৩য়", "৪র্থ", "৬ষ্ঠ", "১১তম"]);
  });
});
