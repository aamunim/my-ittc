import { describe, expect, it } from "vitest";
import { type InstitutionInput, checkInstitution, contactLine, isLogoDataUrl, toInstitution } from "@/lib/institution";

const PNG = "data:image/png;base64,iVBORw0KGgo=";
const base: InstitutionInput = { name_bn: "প্রতিষ্ঠান", name_en: "", address: "", phone: "", web: "", receipt_footer: "", logo: "" };

describe("isLogoDataUrl", () => {
  it("takes png, jpeg and svg data URLs only", () => {
    expect(isLogoDataUrl(PNG)).toBe(true);
    expect(isLogoDataUrl("data:image/svg+xml;base64,PHN2Zz4=")).toBe(true);
    expect(isLogoDataUrl("data:image/gif;base64,R0lG")).toBe(false);
    expect(isLogoDataUrl("https://example.com/logo.png")).toBe(false);
    expect(isLogoDataUrl("data:image/png;base64,abc\"><script>")).toBe(false);
  });
});

describe("checkInstitution", () => {
  it("needs a name and trims the rest to null", () => {
    expect(checkInstitution({ ...base, name_bn: "  " })).toEqual({ ok: false, errors: { name_bn: "প্রতিষ্ঠানের নাম লিখুন।" } });
    const r = checkInstitution({ ...base, name_bn: "  ক   খ ", phone: " 01XXXXXXXXX ", logo: PNG });
    expect(r).toEqual({
      ok: true,
      value: { name_bn: "ক খ", name_en: null, address: null, phone: "01XXXXXXXXX", web: null, receipt_footer: null, logo: PNG },
    });
  });
  it("rejects long text and a bad logo", () => {
    const r = checkInstitution({ ...base, address: "x".repeat(301), logo: "data:text/html;base64,AA==" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.errors).sort()).toEqual(["address", "logo"]);
  });
});

describe("toInstitution / contactLine", () => {
  it("falls back to the default name and drops a bad logo", () => {
    const i = toInstitution({ name_bn: "", address: "ঢাকা", phone: "01XXXXXXXXX", logo: "javascript:alert(1)" });
    expect(i.name_bn).toBe("ITTC");
    expect(i.logo).toBeNull();
    expect(contactLine(i)).toBe("ঢাকা · ফোন 01XXXXXXXXX");
    expect(toInstitution(null).name_bn).toBe("ITTC");
  });
});
