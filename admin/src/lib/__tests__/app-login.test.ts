import { describe, expect, it } from "vitest";
import { appLoginError, loginState, makePassword, studentAuthEmail, typedPasswordProblem } from "../app-login";

const fixed = (b: number) => (n: number) => new Uint8Array(n).fill(b);
const counting = (n: number) => Uint8Array.from({ length: n }, (_, i) => i * 37);

describe("office passwords", () => {
  it("are XXXX-XXXX from a readable alphabet", () => {
    const p = makePassword(counting);
    expect(p).toMatch(/^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
    expect(makePassword(fixed(0))).toBe("AAAA-AAAA");
    expect(makePassword(fixed(31))).toBe("9999-9999");
    expect(makePassword(fixed(32))).toBe("AAAA-AAAA"); // byte % 32: every letter equally likely
  });
  it("never use 0, O, 1 or I", () => {
    for (let b = 0; b < 256; b++) expect(makePassword(fixed(b))).not.toMatch(/[01OI]/);
  });
});

describe("the Auth account's address", () => {
  it("is random and never mailed", () => {
    expect(studentAuthEmail(fixed(171))).toBe(`s-${"ab".repeat(12)}@students.invalid`);
    expect(studentAuthEmail(counting)).toMatch(/^s-[0-9a-f]{24}@students\.invalid$/);
  });
});

describe("typed passwords", () => {
  it("follow the app's rule", () => {
    expect(typedPasswordProblem("garden-lamp-7", "ITTC-25-0042")).toBeNull();
    expect(typedPasswordProblem("short", "ITTC-25-0042")).toMatch(/৮/);
    expect(typedPasswordProblem("ittc-25-0042", "ITTC-25-0042")).toMatch(/রোল/);
    expect(typedPasswordProblem("aaaaaaaaa", "ITTC-25-0042")).not.toBeNull();
    expect(typedPasswordProblem("অ".repeat(25), "ITTC-25-0042")).toMatch(/লম্বা/);
  });
});

describe("a student's sign-in", () => {
  const now = Date.parse("2027-01-01T10:00:00Z");
  const l = { enabled: true, must_change: true, locked_until: null as string | null };
  it("reads in order: none, stopped, locked, office, own", () => {
    expect(loginState(null, now)).toBe("none");
    expect(loginState({ ...l, enabled: false, locked_until: "2027-01-01T10:10:00Z" }, now)).toBe("stopped");
    expect(loginState({ ...l, locked_until: "2027-01-01T10:10:00Z" }, now)).toBe("locked");
    expect(loginState({ ...l, locked_until: "2027-01-01T09:50:00Z" }, now)).toBe("office");
    expect(loginState({ ...l, must_change: false }, now)).toBe("own");
  });
  it("errors read in Bangla", () => {
    expect(appLoginError("student_archived")).toMatch(/আর্কাইভ/);
    expect(appLoginError(undefined)).toMatch(/আবার চেষ্টা/);
  });
});
