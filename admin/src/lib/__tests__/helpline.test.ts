import { describe, expect, it } from "vitest";
import { parseHelpline } from "@/lib/helpline";

const form = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
};

describe("parseHelpline", () => {
  it("tidies the number and reads Bangla digits", () => {
    expect(parseHelpline(form({ title: " Principal ", phone: "০১৭০০-০০০০০০", active: "on" }))).toEqual({
      value: { title: "Principal", name: null, phone: "01700000000", sort_order: 0, active: true },
    });
  });
  it("refuses a missing title or a bad number", () => {
    expect(parseHelpline(form({ title: "", phone: "01700000000" }))).toHaveProperty("message");
    expect(parseHelpline(form({ title: "Registrar", phone: "call me" }))).toHaveProperty("message");
  });
});
