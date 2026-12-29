import { describe, expect, it } from "vitest";
import { isSettingSection, sectionReady, setupChecklist, type SetupInput } from "../settings-status";

const base: SetupInput = {
  institution: { logo: "data:image/png;base64,x", address: "ঠিকানা", phone: "01700000000" },
  gateway: { enabled: true, store_id_hint: "te…st", has_password: true },
  sms: { enabled: true },
  smtpConfirmedAt: "2026-12-17T10:00:00Z",
  hasDefaultTemplate: true,
  courses: 2,
  activePlans: 1,
  idCardDesigned: true,
  hasKey: true,
  staff2fa: { active: 3, withMfa: 3 },
  attendance: true,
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
  it("EPS is ready only with all five of its details", () => {
    const eps = { ...base.gateway, gateway: "eps" as const, eps_merchant_hint: "…123", eps_store_hint: "…456", eps_username_hint: "…com", has_eps_password: true, has_eps_hash_key: true };
    expect(sectionReady({ ...base, gateway: eps }).gateway).toBe(true);
    expect(sectionReady({ ...base, gateway: { ...eps, has_eps_hash_key: false } }).gateway).toBe(false);
    expect(sectionReady({ ...base, gateway: { ...eps, eps_store_hint: null } }).gateway).toBe(false);
  });

  it("does not call security ready without the key or with staff missing 2FA", () => {
    expect(sectionReady({ ...base, hasKey: false, staff2fa: null }).security).toBe(false);
    expect(sectionReady({ ...base, staff2fa: { active: 3, withMfa: 2 } }).security).toBe(false);
    const mfa = setupChecklist({ ...base, staff2fa: null }).find((i) => i.key === "mfa");
    expect(mfa?.done).toBe(false);
  });

  it("asks for SMS and the email server until they are set", () => {
    const s = sectionReady({ ...base, sms: { enabled: false }, smtpConfirmedAt: null });
    expect([s.sms, s.email]).toEqual([false, false]);
    const list = setupChecklist({ ...base, smtpConfirmedAt: null });
    expect(list.find((i) => i.key === "email")).toMatchObject({ done: false, href: "/settings?section=email" });
  });

  it("knows its sections", () => {
    expect(isSettingSection("gateway")).toBe(true);
    expect(isSettingSection("toString")).toBe(false);
  });

  it("the app section: fine unless password sign-in is on with no passwords given", () => {
    expect(sectionReady({ ...base, app: { passwordOn: false, withPassword: 0 } }).app).toBe(true);
    expect(sectionReady({ ...base, app: { passwordOn: true, withPassword: 0 } }).app).toBe(false);
    expect(sectionReady({ ...base, app: { passwordOn: true, withPassword: 12 } }).app).toBe(true);
  });
});
