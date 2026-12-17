// Moneybag: what pay-start and moneybag-callback share. Pure functions here are unit tested
// (moneybag_test.ts); the network calls are thin wrappers around them.
//
// The merchant API key, the webhook secret and the mode (sandbox or live) are set by a super
// admin on the panel's Settings page; the key and secret are kept encrypted in Supabase Vault and
// read here through gateway_config(), which only the service role may call.
//
// Nothing a browser, a notification or a webhook says is trusted on its own: it only names a
// Moneybag transaction, and Moneybag's verify API (asked with the API key) decides. The
// transaction must be for this very order (our tran_id), and the database checks the amount.
import { type Base, type Finish, TRAN } from "./sslcommerz.ts";

export type MoneybagConfig = Base & {
  apiKey: string;
  webhookSecret: string;
  live: boolean;
  siteUrl: string;
  enabled: boolean;
};

// gateway_config()'s answer, Moneybag's part; null until its key is saved.
export function toMoneybagConfig(base: Base, raw: unknown): MoneybagConfig | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === "string" ? v : "");
  const c = {
    ...base,
    apiKey: str(r.moneybag_api_key),
    webhookSecret: str(r.moneybag_webhook_secret),
    live: r.moneybag_live === true,
    enabled: r.enabled === true,
    siteUrl: str(r.site_url).replace(/\/+$/, ""),
  };
  if (!c.apiKey || !/^https:\/\//.test(c.siteUrl)) return null;
  return c;
}

export const moneybagApi = (live: boolean) => (live ? "https://api.moneybag.com.bd/api/v2" : "https://sandbox.api.moneybag.com.bd/api/v2");

// A Moneybag transaction or session id as it may appear in a URL or a body.
export const TXN = /^[A-Za-z0-9_.:-]{4,100}$/;

export type MoneybagAttempt = {
  tran_id: string;
  amount: number | string;
  total?: number | string;
  full_name: string;
  phone: string | null;
  /** The student's phone, or the office's when they have none. */
  contact_phone?: string | null;
  student_code: string;
};

// Where the student comes back to (Moneybag adds transaction_id and status).
export function returnUrl(c: Base, token: string, tranId: string): string {
  return `${c.supabaseUrl}/functions/v1/moneybag-callback?r=1&t=${token}&o=${tranId}`;
}

// The body for POST /payments/checkout.
export function checkoutBody(c: MoneybagConfig, a: MoneybagAttempt, token: string): Record<string, unknown> {
  const back = returnUrl(c, token, a.tran_id);
  return {
    order_id: a.tran_id,
    currency: "BDT",
    order_amount: Number(a.total ?? a.amount).toFixed(2),
    order_description: `Fee ${a.student_code}`.slice(0, 255),
    success_url: back,
    fail_url: back,
    cancel_url: back,
    ipn_url: `${c.supabaseUrl}/functions/v1/moneybag-callback`,
    checkout_source: "WEBSITE_CHECKOUT",
    customer: {
      name: a.full_name.slice(0, 255),
      email: `noreply@${new URL(c.siteUrl).hostname}`.slice(0, 100),
      phone: a.contact_phone ?? a.phone ?? "N/A",
    },
  };
}

// The checkout page to send the student to, or why there is none.
export function checkoutResult(json: unknown): { url: string; sessionId: string } | { error: string } {
  const j = (json ?? {}) as Record<string, unknown>;
  const d = (j.data ?? {}) as Record<string, unknown>;
  const url = typeof d.checkout_url === "string" ? d.checkout_url : "";
  const sessionId = typeof d.session_id === "string" ? d.session_id : "";
  let host = "";
  try {
    host = new URL(url).hostname;
  } catch {
    host = "";
  }
  if (j.success !== false && url.startsWith("https://") && (host === "moneybag.com.bd" || host.endsWith(".moneybag.com.bd"))) {
    return { url, sessionId };
  }
  const why = typeof j.message === "string" && j.message ? j.message : "no checkout page";
  return { error: why.slice(0, 200) };
}

// What Moneybag's verify API says, for this database:
//   - finish: the arguments for online_payment_finish (paid, failed or cancelled)
//   - pending: not decided yet; only the transaction is noted
//   - ignore: not one of our orders (or not the one expected), or no answer worth acting on
export type Verdict =
  | { kind: "finish"; tranId: string; txnId: string; finish: Finish }
  | { kind: "pending"; tranId: string; txnId: string }
  | { kind: "ignore"; why: string };

export function verifyToVerdict(json: unknown, expectedTran: string | null): Verdict {
  const j = (json ?? {}) as Record<string, unknown>;
  const d = (j.data ?? {}) as Record<string, unknown>;
  const s = (k: string) => (typeof d[k] === "string" ? (d[k] as string) : typeof d[k] === "number" ? String(d[k]) : "");
  const tranId = s("order_id");
  const txnId = s("transaction_id");
  if (!TRAN.test(tranId)) return { kind: "ignore", why: "not our order" };
  if (expectedTran && tranId !== expectedTran) return { kind: "ignore", why: "another order" };
  if (!TXN.test(txnId)) return { kind: "ignore", why: "no transaction" };
  const status = s("status").toUpperCase();
  if ((status === "SUCCESS" || status === "COMPLETED") && d.verified === true) {
    return {
      kind: "finish",
      tranId,
      txnId,
      finish: {
        p_tran_id: tranId,
        p_status: "paid",
        p_amount: Number(s("amount")),
        p_currency: s("currency").toUpperCase(),
        p_val_id: txnId,
        p_card_type: s("payment_method") || undefined,
        p_bank_tran_id: s("payment_reference_id") || undefined,
      },
    };
  }
  if (status === "FAILED" || status === "CANCELLED") {
    return {
      kind: "finish",
      tranId,
      txnId,
      finish: { p_tran_id: tranId, p_status: status === "FAILED" ? "failed" : "cancelled", p_note: `Moneybag: ${status}` },
    };
  }
  return { kind: "pending", tranId, txnId };
}

// The transaction a notification or webhook body names (Moneybag's payload is read loosely; the
// verify API is what counts).
export function txnFromBody(body: unknown): string | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  const d = (b.data && typeof b.data === "object" ? b.data : {}) as Record<string, unknown>;
  for (const v of [d.transaction_id, b.transaction_id]) {
    if (typeof v === "string" && TXN.test(v)) return v;
  }
  return null;
}

// Reads a notification body: JSON, or a form.
export function parseBody(raw: string, contentType: string): unknown {
  if (contentType.includes("application/x-www-form-urlencoded")) return Object.fromEntries(new URLSearchParams(raw));
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");

// Moneybag webhooks: X-Webhook-Signature is "sha256=" + HMAC-SHA256(secret, "<timestamp>.<raw body>")
// in hex, X-Webhook-Timestamp the Unix time. Too old or too far ahead (5 minutes) is refused, so
// a captured webhook cannot be replayed later.
export async function webhookSigned(secret: string, timestamp: string, rawBody: string, signature: string, nowSeconds: number): Promise<boolean> {
  if (!secret || !/^\d{9,12}$/.test(timestamp) || !/^sha256=[0-9a-f]{64}$/i.test(signature)) return false;
  if (Math.abs(nowSeconds - Number(timestamp)) > 300) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const expected = `sha256=${hex(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${timestamp}.${rawBody}`)))}`;
  const got = signature.toLowerCase();
  let diff = expected.length ^ got.length;
  for (let i = 0; i < Math.min(expected.length, got.length); i++) diff |= expected.charCodeAt(i) ^ got.charCodeAt(i);
  return diff === 0;
}

// The staff panel's "ask again" body.
export function readRecheck(body: unknown): { tranId: string; txnId: string | null } | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  const tranId = typeof b.recheck === "string" ? b.recheck : "";
  const txn = typeof b.transaction_id === "string" ? b.transaction_id.trim() : "";
  if (!TRAN.test(tranId)) return null;
  if (txn && !TXN.test(txn)) return null;
  return { tranId, txnId: txn || null };
}
