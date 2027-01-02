import { describe, expect, it } from "vitest";
import { appLink, signListHtml, slipsHtml, slipWhatsApp } from "@/components/password-slips";

const slip = { code: "T-001", name: "Sample <One>", password: "ABCD-2345" };

describe("app password slips", () => {
  it("takes only a full web address as the app's link", () => {
    expect(appLink(" https://example.com/app ")).toBe("https://example.com/app");
    for (const bad of ["", null, "example.com/app", "javascript:alert(1)", "https://x.test/" + "a".repeat(500)]) expect(appLink(bad)).toBeNull();
  });

  it("prints the roll, the password and the QR when there is one", () => {
    const html = slipsHtml([slip], "<svg id='q'></svg>");
    expect(html).toContain("T-001");
    expect(html).toContain("ABCD-2345");
    expect(html).toContain("Sample &lt;One&gt;");
    expect(html).toContain("<svg id='q'>");
    expect(slipsHtml([slip])).not.toContain("QR");
  });

  it("writes the WhatsApp message for the student's own number", () => {
    const url = new URL(slipWhatsApp(slip, "01700000001", "https://example.com/a?b=1&c=2")!);
    expect(url.origin + url.pathname).toBe("https://wa.me/8801700000001");
    const text = url.searchParams.get("text")!;
    expect(text).toContain("পাসওয়ার্ড: ABCD-2345");
    expect(text).toContain("https://example.com/a?b=1&c=2");
    expect(slipWhatsApp(slip, "0170", null)).toBeNull();
    expect(slipWhatsApp(slip, null, null)).toBeNull();
  });

  it("numbers the list to sign, without passwords", () => {
    const html = signListHtml("B.Ed · 2027", [slip, { code: "T-002", name: "Sample Two" }]);
    expect(html).toContain("<td>২</td><td>T-002</td>");
    expect(html).not.toContain("ABCD-2345");
  });
});
