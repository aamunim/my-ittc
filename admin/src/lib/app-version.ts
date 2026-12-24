import { toAsciiDigits } from "@/lib/money";

/** The app's version number as typed: 1 (every version works) to 99999, or null. */
export function appVersion(typed: string): number | null {
  const s = toAsciiDigits(typed).trim();
  return /^[1-9]\d{0,4}$/.test(s) ? Number(s) : null;
}
