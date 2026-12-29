import { toAsciiDigits } from "@/lib/money";

// Bangladeshi mobile numbers, stored as 01XXXXXXXXX (the same rule as the database's
// normalize_bd_phone, and Bangla digits are read too). Returns null for anything that is not a valid mobile number.
export function normalizeBdPhone(input: string | null | undefined): string | null {
  if (!input) return null;
  let digits = toAsciiDigits(input).replace(/[\s\-().]/g, "");
  if (digits.startsWith("+")) digits = digits.slice(1);
  if (!/^\d+$/.test(digits)) return null;
  if (digits.startsWith("880")) digits = digits.slice(2);
  return /^01[3-9]\d{8}$/.test(digits) ? digits : null;
}
