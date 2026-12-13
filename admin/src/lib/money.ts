// Amounts typed by staff: English or Bangla digits, commas and a ৳ sign allowed, at most two
// decimals, more than zero and below the database's limit (_check_amount).

const BN_DIGITS = "০১২৩৪৫৬৭৮৯";

export function toAsciiDigits(value: string): string {
  return value.replace(/[০-৯]/g, (d) => String(BN_DIGITS.indexOf(d)));
}

export function parseAmount(raw: string): number | null {
  const s = toAsciiDigits(raw).replace(/[৳,\s]/g, "");
  if (!/^\d{1,10}(\.\d{1,2})?$/.test(s)) return null;
  const n = Number(s);
  return n > 0 && n < 10_000_000_000 ? n : null;
}

// Whole days, English or Bangla digits.
export function parseDays(raw: string): number | null {
  const s = toAsciiDigits(raw).trim();
  if (!/^\d{1,4}$/.test(s)) return null;
  const n = Number(s);
  return n <= 3650 ? n : null;
}

// A YYYY-MM-DD date that exists, or null.
export function parseDate(raw: string): string | null {
  const s = raw.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s ? s : null;
}

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
