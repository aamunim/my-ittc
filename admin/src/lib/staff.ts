import { ROLE_NAMES, type StaffRole } from "@/lib/roles";

export function isStaffRole(value: string): value is StaffRole {
  return Object.hasOwn(ROLE_NAMES, value);
}

// A lower-cased email address, or null when it does not look like one.
export function normalizeEmail(raw: string): string | null {
  const s = raw.trim().toLowerCase();
  return s.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) ? s : null;
}

export const ROLE_HINTS: Record<StaffRole, string> = {
  cashier: "টাকা নেন, রসিদ দেন",
  accounts: "ফি, ডিসকাউন্ট, অনুমোদন",
  viewer: "সব দেখেন, কিছু বদলাতে পারেন না",
  super_admin: "সব, স্টাফ সহ",
};

export type StaffState = "active" | "invited" | "off";

export function staffState(row: { active: boolean; lastSignInAt: string | null; email: string | null }): StaffState {
  if (!row.active) return "off";
  // Without the server key there is no sign-in data; show them as active.
  if (row.email !== null && !row.lastSignInAt) return "invited";
  return "active";
}
