// Bangla number, money and date formatting. Dates are shown in Asia/Dhaka whatever the server's
// time zone is.

const numberFormat = new Intl.NumberFormat("bn-BD", { maximumFractionDigits: 2 });
const DHAKA = "Asia/Dhaka";

export function bnNumber(value: number | string | null | undefined): string {
  const n = typeof value === "string" ? Number(value) : value;
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  return numberFormat.format(n);
}

// ৳১২,০০০ — negative amounts as "− ৳২,০০০".
export function taka(value: number | string | null | undefined): string {
  const n = typeof value === "string" ? Number(value) : value;
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  const text = `৳${numberFormat.format(Math.abs(n))}`;
  return n < 0 ? `− ${text}` : text;
}

function toDate(value: string | Date): Date {
  // A bare date ("2026-12-20") is a calendar day: read it as midday Dhaka so it never shifts.
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return new Date(`${value}T12:00:00+06:00`);
  }
  return value instanceof Date ? value : new Date(value);
}

// ১৩ ডিসেম্বর ২০২৬
export function bnDate(value: string | Date | null | undefined): string {
  if (!value) return "—";
  const d = toDate(value);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("bn-BD", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: DHAKA,
  }).format(d);
}

// ১১:৪২ AM style time in Dhaka.
export function bnTime(value: string | Date | null | undefined): string {
  if (!value) return "—";
  const d = toDate(value);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("bn-BD", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: DHAKA,
  }).format(d);
}

export function bnDateTime(value: string | Date | null | undefined): string {
  if (!value) return "—";
  return `${bnDate(value)}, ${bnTime(value)}`;
}

// Today's date in Dhaka, as YYYY-MM-DD.
export function todayDhaka(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date());
}
