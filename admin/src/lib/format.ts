// Number, money and date formatting in the language of the page (see say.ts), and the same always
// in Bangla for what is printed on receipts and ID cards. Dates are shown in Asia/Dhaka whatever
// the server's time zone is.

import { inBangla } from "@/lib/say";

const DHAKA = "Asia/Dhaka";
// en-IN groups by lakh as the Bangla form does: 1,42,000.
const NUMBERS = {
  bn: new Intl.NumberFormat("bn-BD", { maximumFractionDigits: 2 }),
  en: new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }),
};

/** The locale for Intl formats of dates. */
export const locale = () => (inBangla() ? "bn-BD" : "en-GB");

const numbers = () => NUMBERS[inBangla() ? "bn" : "en"];

function writeNumber(value: number | string | null | undefined, format: Intl.NumberFormat): string {
  const n = typeof value === "string" ? Number(value) : value;
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  return format.format(n);
}

function writeTaka(value: number | string | null | undefined, format: Intl.NumberFormat): string {
  const n = typeof value === "string" ? Number(value) : value;
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  const text = `৳${format.format(Math.abs(n))}`;
  return n < 0 ? `− ${text}` : text;
}

function toDate(value: string | Date): Date {
  // A bare date ("2026-12-20") is a calendar day: read it as midday Dhaka so it never shifts.
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return new Date(`${value}T12:00:00+06:00`);
  }
  return value instanceof Date ? value : new Date(value);
}

function write(value: string | Date | null | undefined, lang: string, options: Intl.DateTimeFormatOptions): string {
  if (!value) return "—";
  const d = toDate(value);
  if (Number.isNaN(d.getTime())) return "—";
  const text = new Intl.DateTimeFormat(lang, { ...options, timeZone: DHAKA }).format(d);
  return lang === "en-GB" ? text.replace(/\b[ap]m\b/, (x) => x.toUpperCase()) : text;
}

const DAY = { day: "numeric", month: "long", year: "numeric" } as const;
const TIME = { hour: "numeric", minute: "2-digit", hour12: true } as const;

export function bnNumber(value: number | string | null | undefined): string {
  return writeNumber(value, numbers());
}

// ৳12,000 or ৳১২,০০০ — negative amounts as "− ৳2,000".
export function taka(value: number | string | null | undefined): string {
  return writeTaka(value, numbers());
}

// 13 December 2026, ১৩ ডিসেম্বর ২০২৬
export function bnDate(value: string | Date | null | undefined): string {
  return write(value, locale(), DAY);
}

// 13 Dec, for charts and other tight places
export function bnShortDay(value: string | Date | null | undefined): string {
  return write(value, locale(), { day: "numeric", month: "short" });
}

// 11:42 AM style time in Dhaka.
export function bnTime(value: string | Date | null | undefined): string {
  return write(value, locale(), TIME);
}

export function bnDateTime(value: string | Date | null | undefined): string {
  if (!value) return "—";
  return `${bnDate(value)}, ${bnTime(value)}`;
}

/** Receipts are printed in Bangla whatever language the panel is in. */
export const printed = {
  taka: (value: number | string | null | undefined) => writeTaka(value, NUMBERS.bn),
  dateTime: (value: string | Date | null | undefined) => (value ? `${write(value, "bn-BD", DAY)}, ${write(value, "bn-BD", TIME)}` : "—"),
};

// Today's date in Dhaka, as YYYY-MM-DD.
export function todayDhaka(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date());
}
