// The online payments page: its filters, read from and written back to the URL, and how one
// payment stands.
import type { Database } from "@/lib/database.types";
import { addDays, parseDate } from "@/lib/money";
import { say } from "@/lib/say";

type Status = Database["public"]["Enums"]["online_payment_status"];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const GATEWAYS = { sslcommerz: "SSLCommerz", moneybag: "Moneybag", eps: "EPS" } as const;
export type Gateway = keyof typeof GATEWAYS;
export const gatewayName = (g: string): string => (Object.hasOwn(GATEWAYS, g) ? GATEWAYS[g as Gateway] : g);

export const ONLINE_STATUS = {
  started: { get label() {
    return say("Not confirmed", "নিশ্চিত হয়নি");
  }, tone: "neutral" },
  paid: { get label() {
    return say("Paid", "জমা হয়েছে");
  }, tone: "ok" },
  failed: { get label() {
    return say("Failed", "ব্যর্থ");
  }, tone: "bad" },
  cancelled: { get label() {
    return say("Cancelled by the payer", "বাতিল করেছে");
  }, tone: "warn" },
} as const satisfies Record<Status, { label: string; tone: string }>;

type Standing = { status: Status; mismatch_at?: string | null; resolved_at?: string | null };

/** Money came in that is not the amount asked for, and nobody has dealt with it yet. */
export const needsAttention = (o: Standing): boolean => Boolean(o.mismatch_at) && !o.resolved_at;

/** The badge for a payment. A mismatch says more than its status. */
export function standing(o: Standing): { label: string; tone: "neutral" | "ok" | "bad" | "warn" } {
  if (needsAttention(o)) return { label: say("Amount does not match", "টাকার অঙ্ক মেলেনি"), tone: "bad" };
  if (o.mismatch_at && o.status !== "paid") return { label: say("Mismatch, dealt with", "অমিল, মেটানো হয়েছে"), tone: "neutral" };
  return ONLINE_STATUS[o.status];
}

export const ONLINE_STATES = {
  get mismatch() {
    return say("Amount does not match", "টাকার অঙ্ক মেলেনি");
  },
  get waiting() {
    return say("Not confirmed", "নিশ্চিত হয়নি");
  },
  get paid() {
    return say("Paid", "জমা হয়েছে");
  },
  get failed() {
    return say("Failed or cancelled", "ব্যর্থ বা বাতিল");
  },
  get resolved() {
    return say("Mismatch, dealt with", "অমিল, মেটানো হয়েছে");
  },
} as const;
export type OnlineState = keyof typeof ONLINE_STATES;

export type OnlineParams = { q: string; from: string; to: string; state: OnlineState | ""; gateway: Gateway | ""; page: number };

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export function readOnlineParams(raw: Record<string, string | string[] | undefined>): OnlineParams {
  let from = parseDate(one(raw.from)) ?? "";
  let to = parseDate(one(raw.to)) ?? "";
  if (from && to && from > to) [from, to] = [to, from];
  const state = one(raw.state);
  const gateway = one(raw.gateway);
  return {
    q: one(raw.q).trim().slice(0, 100),
    from,
    to,
    state: Object.hasOwn(ONLINE_STATES, state) ? (state as OnlineState) : "",
    gateway: Object.hasOwn(GATEWAYS, gateway) ? (gateway as Gateway) : "",
    page: Math.max(1, Math.min(10000, Number.parseInt(one(raw.page) || "1", 10) || 1)),
  };
}

export function onlineHref(p: OnlineParams, change: Partial<OnlineParams> = {}, path = "/online-payments"): string {
  const n: OnlineParams = { ...p, ...(Object.keys(change).some((k) => k !== "page") ? { page: 1 } : {}), ...change };
  const sp = new URLSearchParams();
  for (const k of ["q", "from", "to", "state", "gateway"] as const) if (n[k]) sp.set(k, n[k]);
  if (n.page > 1) sp.set("page", String(n.page));
  const s = sp.toString();
  return s ? `${path}?${s}` : path;
}

export const hasOnlineFilters = (p: OnlineParams): boolean => Boolean(p.q || p.from || p.to || p.state || p.gateway);

/**
 * The PostgREST "or" filter for the search box: any ID of the payment (ours, the gateway's or
 * the bank's), or any of the given students. Null when there is nothing to look for. Only
 * characters such IDs are made of are kept, so the text can never add a condition of its own.
 */
export function onlineSearchFilter(raw: string, studentIds: string[]): string | null {
  const id = raw.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 100);
  const parts: string[] = [];
  // Every one of ours begins with ITTC; a shorter piece would match them all.
  if (id.length >= 5 && /\d/.test(id)) {
    for (const c of ["tran_id", "val_id", "bank_tran_id", "gateway_txn_id", "mismatch_ref"]) parts.push(`${c}.ilike.*${id.replace(/_/g, "\\_")}*`);
  }
  const ids = studentIds.filter((x) => UUID.test(x));
  if (ids.length) parts.push(`student_id.in.(${ids.join(",")})`);
  return parts.length ? parts.join(",") : null;
}

// The filter methods used here, whatever the select; PostgREST builders have them all.
type Loose = {
  or(filter: string): Loose;
  eq(column: string, value: unknown): Loose;
  in(column: string, values: readonly string[]): Loose;
  is(column: string, value: null): Loose;
  not(column: string, operator: string, value: null): Loose;
  gte(column: string, value: string): Loose;
  lt(column: string, value: string): Loose;
};

/** The page's filters on an online_payments query. */
export function applyOnlineFilters<T>(query: T, p: OnlineParams, search: string | null): T {
  let q = query as unknown as Loose;
  if (search) q = q.or(search);
  if (p.from) q = q.gte("created_at", `${p.from}T00:00:00+06:00`);
  if (p.to) q = q.lt("created_at", `${addDays(p.to, 1)}T00:00:00+06:00`);
  if (p.gateway) q = q.eq("gateway", p.gateway);
  if (p.state === "paid") q = q.eq("status", "paid");
  if (p.state === "waiting") q = q.eq("status", "started").is("mismatch_at", null);
  if (p.state === "failed") q = q.in("status", ["failed", "cancelled"]).is("mismatch_at", null);
  if (p.state === "mismatch") q = q.not("mismatch_at", "is", null).is("resolved_at", null);
  if (p.state === "resolved") q = q.not("resolved_at", "is", null);
  return q as unknown as T;
}

export type OnlineOverview = {
  paid: number;
  paid_amount: number;
  paid_charge: number;
  waiting: number;
  waiting_amount: number;
  failed: number;
  mismatch: number;
};
