// EPS (Easy Payment System): what pay-start, app-api and eps-callback share. The pure functions
// are unit tested (eps_test.ts); the network calls are thin wrappers around them.
//
// The merchant and store ID, user name, password, hash key and mode (sandbox or live) are set by
// a super admin on the panel's Settings page, kept encrypted in Supabase Vault, and read here
// through gateway_config(), which only the service role may call.
//
// EPS knows a payment by our number of digits (the attempt's gateway_ref). Nothing a browser says
// is trusted: EPS's status API decides, for that very number, and the database checks the amount.
import { type Attempt, type Base, type Finish, TRAN, finishPayment, rpc } from "./sslcommerz.ts";

export type EpsConfig = Base & {
  merchantId: string;
  storeId: string;
  username: string;
  password: string;
  hashKey: string;
  live: boolean;
  siteUrl: string;
  enabled: boolean;
};

// gateway_config()'s answer, EPS's part; null until everything is saved.
export function toEpsConfig(base: Base, raw: unknown): EpsConfig | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === "string" ? v : "");
  const c = {
    ...base,
    merchantId: str(r.eps_merchant_id),
    storeId: str(r.eps_store_id),
    username: str(r.eps_username),
    password: str(r.eps_password),
    hashKey: str(r.eps_hash_key),
    live: r.eps_live === true,
    enabled: r.enabled === true,
    siteUrl: str(r.site_url).replace(/\/+$/, ""),
  };
  if (!c.merchantId || !c.storeId || !c.username || !c.password || !c.hashKey || !/^https:\/\//.test(c.siteUrl)) return null;
  return c;
}

export const epsApi = (live: boolean) => (live ? "https://pgapi.eps.com.bd/v1" : "https://sandboxpgapi.eps.com.bd/v1");

/** EPS's number for an attempt, as online_payment_start makes it. */
export const REF = /^\d{10,40}$/;

// The x-hash header: HMAC-SHA512 of one value (the user name, or the payment's number) with the
// hash key's own characters (it looks like base64 but is not decoded), in base64.
export async function epsHash(hashKey: string, value: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(hashKey), { name: "HMAC", hash: "SHA-512" }, false, ["sign"]);
  return btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(value)))));
}

// EPS spells the same field differently from one answer to the next (token, RedirectURL).
function field(json: unknown, name: string): string {
  if (!json || typeof json !== "object") return "";
  const want = name.toLowerCase();
  for (const [k, v] of Object.entries(json)) {
    if (k.toLowerCase() === want) return typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "";
  }
  return "";
}

/** Why EPS refused, in its own words. */
export const epsError = (json: unknown): string => (field(json, "errorMessage") || "no answer").slice(0, 200);

export type EpsAttempt = Attempt & { gateway_ref?: string | null; contact_phone?: string | null };
export type Outcome = "ok" | "fail" | "cancel";

// Where the student comes back to. All in the path: EPS adds its own query.
export const epsReturnUrl = (c: Base, token: string, tranId: string, outcome: Outcome): string =>
  `${c.supabaseUrl}/functions/v1/eps-callback/${token}/${tranId}/${outcome}`;

export function readReturn(pathname: string): { token: string; tranId: string; outcome: Outcome } | null {
  const m = /\/([0-9a-f]{32})\/(ITTC[0-9A-F]{20})\/(ok|fail|cancel)\/?$/.exec(pathname);
  return m ? { token: m[1], tranId: m[2], outcome: m[3] as Outcome } : null;
}

// The body for EPSEngine/InitializeEPS. EPS wants an address; we do not send the student's.
export function initBody(c: EpsConfig, a: EpsAttempt, token: string): Record<string, unknown> {
  return {
    merchantId: c.merchantId,
    storeId: c.storeId,
    CustomerOrderId: a.tran_id,
    merchantTransactionId: a.gateway_ref,
    transactionTypeId: 1, // web
    financialEntityId: 0,
    transitionStatusId: 0,
    totalAmount: Number(a.total ?? a.amount),
    ipAddress: "0.0.0.0",
    version: "1",
    successUrl: epsReturnUrl(c, token, a.tran_id, "ok"),
    failUrl: epsReturnUrl(c, token, a.tran_id, "fail"),
    cancelUrl: epsReturnUrl(c, token, a.tran_id, "cancel"),
    customerName: a.full_name.slice(0, 100),
    customerEmail: `noreply@${new URL(c.siteUrl).hostname}`,
    customerAddress: "N/A",
    customerCity: "Dhaka",
    customerState: "Dhaka",
    customerPostcode: "1000",
    customerCountry: "BD",
    customerPhone: a.contact_phone ?? a.phone ?? "N/A",
    noOfItem: "1",
    productName: `Fee ${a.student_code}`.slice(0, 100),
    productProfile: "non-physical-goods",
    productCategory: "Education",
  };
}

// The payment page to send the student to, or why there is none.
export function initResult(json: unknown): { url: string; txnId: string } | { error: string } {
  const url = field(json, "RedirectURL");
  let host = "";
  try {
    host = new URL(url).hostname;
  } catch {
    host = "";
  }
  if (url.startsWith("https://") && (host === "eps.com.bd" || host.endsWith(".eps.com.bd"))) return { url, txnId: field(json, "TransactionId") };
  return { error: epsError(json) };
}

// What EPS's status API says about our number, as the arguments for online_payment_finish. Null:
// nothing to record yet. When EPS answers but has not decided, the page the student came back
// through (cancel or fail) says how it ended; money found later is still recorded.
export function statusToFinish(tranId: string, ref: string, json: unknown, outcome: Outcome | null): Finish | null {
  const status = field(json, "Status");
  const word = status.toLowerCase();
  const ours = field(json, "MerchantTransactionId") === ref;
  if (ours && (word === "success" || word === "successful")) {
    return {
      p_tran_id: tranId,
      p_status: "paid",
      p_amount: Number(field(json, "TotalAmount").replace(/,/g, "") || "x"),
      p_currency: "BDT", // EPS takes taka only and names no currency
      p_val_id: field(json, "EPSTransactionId") || ref,
      p_card_type: field(json, "FinancialEntity") || undefined,
    };
  }
  if (ours && /^cancel/.test(word)) return { p_tran_id: tranId, p_status: "cancelled", p_note: `EPS: ${status}` };
  if (ours && /^(fail|declin|expire)/.test(word)) return { p_tran_id: tranId, p_status: "failed", p_note: `EPS: ${status}`.slice(0, 300) };
  if (outcome === "cancel") return { p_tran_id: tranId, p_status: "cancelled", p_note: "EPS: cancelled by the payer" };
  if (outcome === "fail") return { p_tran_id: tranId, p_status: "failed", p_note: `EPS: ${status || epsError(json)}`.slice(0, 300) };
  return null;
}

const TIMEOUT = 15000;

// Signs in to EPS. The token is asked for each time: a payment takes only a few calls.
export async function epsToken(c: EpsConfig): Promise<{ token: string } | { error: string }> {
  try {
    const res = await fetch(`${epsApi(c.live)}/Auth/GetToken`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-hash": await epsHash(c.hashKey, c.username) },
      body: JSON.stringify({ userName: c.username, password: c.password }),
      signal: AbortSignal.timeout(TIMEOUT),
    });
    const body = await res.json().catch(() => null);
    const token = field(body, "token");
    return token ? { token } : { error: body ? epsError(body) : `http ${res.status}` };
  } catch {
    return { error: "unreachable" };
  }
}

// Asks EPS for its payment page.
export async function epsOpen(c: EpsConfig, a: EpsAttempt, token: string): Promise<{ url: string } | { error: string }> {
  const ref = a.gateway_ref ?? "";
  if (!REF.test(ref)) return { error: "no EPS number" };
  const auth = await epsToken(c);
  if ("error" in auth) return { error: `sign-in: ${auth.error}` };
  const res = await fetch(`${epsApi(c.live)}/EPSEngine/InitializeEPS`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${auth.token}`, "x-hash": await epsHash(c.hashKey, ref) },
    body: JSON.stringify(initBody(c, a, token)),
    signal: AbortSignal.timeout(TIMEOUT),
  });
  const result = initResult(await res.json().catch(() => null));
  if ("error" in result) return result;
  const kept = await rpc(c, "online_payment_seen", { p_tran_id: a.tran_id, p_txn_id: result.txnId });
  if (kept.error) console.error("online_payment_seen", a.tran_id, kept.error);
  return { url: result.url };
}

// Asks EPS about one attempt and records the answer. ok: false when it could not ask or record.
export async function epsSettle(c: EpsConfig, tranId: string, outcome: Outcome | null): Promise<{ ok: boolean; mismatch: boolean }> {
  const bad = { ok: false, mismatch: false };
  if (!TRAN.test(tranId)) return bad;
  const ids = await rpc<{ gateway: string; status: string; session_id: string | null } | null>(c, "online_payment_gateway_ids", { p_tran_id: tranId });
  if (ids.error) return bad;
  const ref = ids.data?.session_id ?? "";
  if (ids.data?.gateway !== "eps" || !REF.test(ref)) return bad;
  if (ids.data.status === "paid") return { ok: true, mismatch: false };
  const auth = await epsToken(c);
  if ("error" in auth) {
    console.error("eps sign-in", tranId, auth.error);
    return bad;
  }
  let answer: unknown;
  try {
    const res = await fetch(`${epsApi(c.live)}/EPSEngine/CheckMerchantTransactionStatus?merchantTransactionId=${ref}`, {
      headers: { Authorization: `Bearer ${auth.token}`, "x-hash": await epsHash(c.hashKey, ref) },
      signal: AbortSignal.timeout(TIMEOUT),
    });
    answer = await res.json().catch(() => null);
    if (!res.ok || !answer) {
      console.error("eps status", tranId, res.status);
      return bad;
    }
  } catch {
    return bad; // could not ask: record nothing, the student or staff can ask again
  }
  const finish = statusToFinish(tranId, ref, answer, outcome);
  return finish ? await finishPayment(c, finish) : { ok: true, mismatch: false };
}

// The student is back (pay link or app): asks EPS about the attempts they left open. True when
// some were asked about, so the caller reads again. It never fails, and holds the student back
// for a few seconds at most: an attempt not answered by then is asked about next time.
export async function epsCheckDue(base: Base, who: { p_student_id: string } | { p_token: string }, waitMs = 6000): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const due = await rpc<string[]>(base, "online_payment_checks_due", who);
    if (due.error) console.error("online_payment_checks_due", due.error);
    if (!Array.isArray(due.data) || due.data.length === 0) return false;
    const { data: raw } = await rpc<unknown>(base, "gateway_config", {});
    const c = toEpsConfig(base, raw);
    if (!c) return false;
    const asked = Promise.allSettled(due.data.map((tran) => epsSettle(c, tran, null)));
    await Promise.race([asked, new Promise((done) => (timer = setTimeout(done, waitMs)))]);
    return true;
  } catch (e) {
    console.error("eps check", e instanceof Error ? e.message : e);
    return false;
  } finally {
    clearTimeout(timer);
  }
}
