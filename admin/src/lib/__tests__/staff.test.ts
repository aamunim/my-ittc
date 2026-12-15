import { describe, expect, it } from "vitest";
import { isStaffRole, normalizeEmail, staffState } from "@/lib/staff";

describe("staff helpers", () => {
  it("accepts only known roles", () => {
    expect(isStaffRole("cashier")).toBe(true);
    expect(isStaffRole("super_admin")).toBe(true);
    expect(isStaffRole("owner")).toBe(false);
    expect(isStaffRole("toString")).toBe(false);
  });
  it("normalizes emails", () => {
    expect(normalizeEmail("  Staff3@Example.COM ")).toBe("staff3@example.com");
    expect(normalizeEmail("no-at-sign")).toBeNull();
    expect(normalizeEmail("a b@example.com")).toBeNull();
    expect(normalizeEmail("a@b")).toBeNull();
  });
  it("tells invited from active and off", () => {
    expect(staffState({ active: false, lastSignInAt: null, email: "a@example.com" })).toBe("off");
    expect(staffState({ active: true, lastSignInAt: null, email: "a@example.com" })).toBe("invited");
    expect(staffState({ active: true, lastSignInAt: "2026-12-01T00:00:00Z", email: "a@example.com" })).toBe("active");
    // Without the server key there is no Auth data.
    expect(staffState({ active: true, lastSignInAt: null, email: null })).toBe("active");
  });
});
