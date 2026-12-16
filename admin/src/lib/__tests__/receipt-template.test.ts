import { describe, expect, it } from "vitest";
import { takaInWords } from "@/lib/bangla-words";
import { DEFAULT_TEMPLATE, checkTemplate, toTemplate } from "@/lib/receipt-template";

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
