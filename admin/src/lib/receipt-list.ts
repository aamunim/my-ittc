// The receipts page's search and filters, read from and written back to the URL.
import type { Database } from "@/lib/database.types";
import { METHOD_NAMES, type Purpose, isPurpose } from "@/lib/labels";
import { addDays, parseDate } from "@/lib/money";
import { say } from "@/lib/say";

type Method = Database["public"]["Enums"]["payment_method"];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const RECEIPT_STATES = { get live() {
    return say("Valid", "চালু");
  }, get cancelled() {
    return say("Cancelled", "বাতিল");
  }, get unchecked() {
    return say("Office copy not matched", "অফিস কপি মেলানো বাকি");
  } } as const;
export type ReceiptState = keyof typeof RECEIPT_STATES;
export const RECEIPT_KINDS = { get payment() {
    return say("Paid", "জমা");
  }, get refund() {
    return say("Refund", "ফেরত");
  } } as const;
export type ReceiptKind = keyof typeof RECEIPT_KINDS;

export type ReceiptParams = {
  q: string;
  from: string;
  to: string;
  kind: ReceiptKind | "";
  purpose: Purpose | "";
  method: Method | "";
  state: ReceiptState | "";
  staff: string; // a staff user id, or "online" for receipts nobody took by hand
  page: number;
};

type Raw = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export function readReceiptParams(raw: Raw): ReceiptParams {
  let from = parseDate(one(raw.from)) ?? "";
  let to = parseDate(one(raw.to)) ?? "";
  if (from && to && from > to) [from, to] = [to, from];
  const kind = one(raw.kind);
  const purpose = one(raw.purpose);
  const method = one(raw.method);
  const state = one(raw.state);
  const staff = one(raw.staff);
  return {
    q: one(raw.q).trim().slice(0, 60),
    from,
    to,
    kind: Object.hasOwn(RECEIPT_KINDS, kind) ? (kind as ReceiptKind) : "",
    purpose: isPurpose(purpose) ? purpose : "",
    method: Object.hasOwn(METHOD_NAMES, method) ? (method as Method) : "",
    state: Object.hasOwn(RECEIPT_STATES, state) ? (state as ReceiptState) : "",
    staff: staff === "online" || UUID.test(staff) ? staff : "",
    page: Math.max(1, Math.min(10000, Number.parseInt(one(raw.page) || "1", 10) || 1)),
  };
}

export function receiptListHref(p: ReceiptParams, change: Partial<ReceiptParams> = {}): string {
  const n: ReceiptParams = { ...p, ...(Object.keys(change).some((k) => k !== "page") ? { page: 1 } : {}), ...change };
  const sp = new URLSearchParams();
  if (n.q) sp.set("q", n.q);
  if (n.from) sp.set("from", n.from);
  if (n.to) sp.set("to", n.to);
  if (n.kind) sp.set("kind", n.kind);
  if (n.purpose) sp.set("purpose", n.purpose);
  if (n.method) sp.set("method", n.method);
  if (n.state) sp.set("state", n.state);
  if (n.staff) sp.set("staff", n.staff);
  if (n.page > 1) sp.set("page", String(n.page));
  const s = sp.toString();
  return s ? `/receipts?${s}` : "/receipts";
}

export function hasReceiptFilters(p: ReceiptParams): boolean {
  return Boolean(p.q || p.from || p.to || p.kind || p.purpose || p.method || p.state || p.staff);
}

const BN_DIGITS = "০১২৩৪৫৬৭৮৯";

/**
 * What staff typed, made fit to match a receipt number: Bengali digits become ASCII, letters go
 * upper case, and anything that is not a letter, digit, "-" or "/" is dropped, so the text can
 * never add a filter condition of its own. Empty when nothing is left.
 */
export function receiptNoSearch(raw: string): string {
  return raw
    .replace(/[০-৯]/g, (d) => String(BN_DIGITS.indexOf(d)))
    .toUpperCase()
    .replace(/[^A-Z0-9/-]/g, "")
    .slice(0, 40);
}

/**
 * The PostgREST "or" filter for the search box: the receipt number (ours or the one from before
 * MY ITTC), or any of the given students. Null when there is nothing to look for.
 */
export function receiptSearchFilter(raw: string, studentIds: string[]): string | null {
  const no = receiptNoSearch(raw);
  const parts: string[] = [];
  // Only text with a digit can be part of a receipt number; "MI" alone would match every one.
  if (/\d/.test(no)) parts.push(`receipt_no.ilike.*${no}*`, `external_receipt_no.ilike.*${no}*`);
  const ids = studentIds.filter((id) => UUID.test(id));
  if (ids.length) parts.push(`student_id.in.(${ids.join(",")})`);
  return parts.length ? parts.join(",") : null;
}

/** The date filters as timestamps: from the first day's start to the day after the last, in Dhaka. */
export function receiptRange(p: ReceiptParams): { start: string | null; end: string | null } {
  return {
    start: p.from ? `${p.from}T00:00:00+06:00` : null,
    end: p.to ? `${addDays(p.to, 1)}T00:00:00+06:00` : null,
  };
}

/**
 * A search that is a whole receipt number (as printed, in either digits) names one receipt; the
 * page then opens it at once instead of showing a list of one.
 */
/** Only digits (in either script): a receipt of a series without prefix, or a student ID or phone. */
export function isBareNumber(raw: string): boolean {
  return /^\d+$/.test(receiptNoSearch(raw));
}

export function looksLikeWholeReceiptNo(raw: string): boolean {
  // PREFIX-2026-000123, 2026-000123, PREFIX-50001, or a bare number of five digits or more
  // (shorter ones are more likely part of a phone or an ID; those still search as usual).
  const no = receiptNoSearch(raw);
  return /^([A-Z0-9]+-)?\d{4}-\d{6,}$/.test(no) || /^[A-Z][A-Z0-9]*-\d+$/.test(no) || /^\d{5,9}$/.test(no);
}
