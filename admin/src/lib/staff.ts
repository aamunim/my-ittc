import { ROLE_NAMES, type StaffRole } from "@/lib/roles";
import { say } from "@/lib/say";

export function isStaffRole(value: string): value is StaffRole {
  return Object.hasOwn(ROLE_NAMES, value);
}

// A lower-cased email address, or null when it does not look like one.
export function normalizeEmail(raw: string): string | null {
  const s = raw.trim().toLowerCase();
  return s.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) ? s : null;
}

export const ROLE_HINTS: Record<StaffRole, string> = {
  get cashier() {
    return say("Takes money and gives receipts", "টাকা নেন, রসিদ দেন");
  },
  get accounts() {
    return say("Fees, discounts, approvals", "ফি, ডিসকাউন্ট, অনুমোদন");
  },
  get viewer() {
    return say("Sees everything, changes nothing", "সব দেখেন, কিছু বদলাতে পারেন না");
  },
  get super_admin() {
    return say("Everything, staff included", "সব, স্টাফ সহ");
  },
};

export type StaffState = "active" | "invited" | "off";

export function staffState(row: { active: boolean; lastSignInAt: string | null; email: string | null }): StaffState {
  if (!row.active) return "off";
  // Without the server key there is no sign-in data; show them as active.
  if (row.email !== null && !row.lastSignInAt) return "invited";
  return "active";
}

// Letters and digits that cannot be mistaken for each other when read out (no 0/O, 1/l/I).
const UPPER = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const LOWER = "abcdefghijkmnopqrstuvwxyz";
const DIGITS = "23456789";
const CLEAR_CHARS = UPPER + LOWER + DIGITS;

// A temporary password to read out over the phone: three groups of four, like "Kp7m-zR4q-x9Wt"
// (about 70 bits). `random` fills bytes (crypto.getRandomValues); bytes past the last whole
// multiple of the alphabet are skipped, so every character is equally likely.
export function generatePassword(random: (bytes: Uint8Array) => Uint8Array): string {
  const n = CLEAR_CHARS.length;
  const limit = 256 - (256 % n);
  const out: string[] = [];
  while (out.length < 12) {
    for (const b of random(new Uint8Array(16))) {
      if (b < limit && out.length < 12) out.push(CLEAR_CHARS[b % n]);
    }
  }
  return `${out.slice(0, 4).join("")}-${out.slice(4, 8).join("")}-${out.slice(8).join("")}`;
}
