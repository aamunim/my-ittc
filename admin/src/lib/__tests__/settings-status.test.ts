import { describe, expect, it } from "vitest";
import { isSettingSection, sectionReady, setupChecklist, type SetupInput } from "../settings-status";

const base: SetupInput = {
  institution: { logo: "data:image/png;base64,x", address: "ঠিকানা", phone: "01700000000" },
  gateway: { enabled: true, store_id_hint: "te…st", has_password: true },
  hasDefaultTemplate: true,
  courses: 2,
  activePlans: 1,
  idCardDesigned: true,
  hasKey: true,
  staff2fa: { active: 3, withMfa: 3 },
};

describe("settings status", () => {
  it("is all ready when everything is set", () => {
    expect(Object.values(sectionReady(base)).every(Boolean)).toBe(true);
    expect(setupChecklist(base).every((i) => i.done)).toBe(true);
  });

  it("marks what is missing", () => {
    const s = sectionReady({ ...base, institution: { ...base.institution, logo: null }, gateway: { ...base.gateway, enabled: false } });
    expect(s.institution).toBe(false);
    expect(s.gateway).toBe(false);
    expect(s.receipt).toBe(true);
  });

  it("does not call security ready without the key or with staff missing 2FA", () => {
    expect(sectionReady({ ...base, hasKey: false, staff2fa: null }).security).toBe(false);
    expect(sectionReady({ ...base, staff2fa: { active: 3, withMfa: 2 } }).security).toBe(false);
    const mfa = setupChecklist({ ...base, staff2fa: null }).find((i) => i.key === "mfa");
    expect(mfa?.done).toBe(false);
  });

  it("knows its sections", () => {
    expect(isSettingSection("gateway")).toBe(true);
    expect(isSettingSection("toString")).toBe(false);
  });
});
