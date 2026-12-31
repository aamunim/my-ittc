// SSLCommerz: what both edge functions share. Pure functions here are unit tested
// (sslcommerz_test.ts); the network calls are thin wrappers around them.
//
// The store ID, password, mode (sandbox or live) and the panel's address are set by a super
// admin on the panel's Settings page; the store ID and password are kept encrypted in Supabase
// Vault and read here through gateway_config(), which only the service role may call.
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase.

export type Base = { supabaseUrl: string; serviceKey: string };
export type Config = Base & {
  storeId: string;
  storePassword: string;
  live: boolean;
  siteUrl: string;
  // Off: no new payments, but those already made are still confirmed.
  enabled: boolean;
};

export function readBase(env: (name: string) => string | undefined): Base | null {
  const supabaseUrl = (env("SUPABASE_URL") ?? "").replace(/\/+$/, "");
  const serviceKey = env("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  return supabaseUrl && serviceKey ? { supabaseUrl, serviceKey } : null;
}

// gateway_config()'s answer; null until online payment is set up.
export function toConfig(base: Base, raw: unknown): Config | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === "string" ? v : "");
  const c = {
    ...base,
    storeId: str(r.store_id),
    storePassword: str(r.store_password),
    live: r.live === true,
    enabled: r.enabled === true,
    siteUrl: str(r.site_url).replace(/\/+$/, ""),
  };
  if (!c.storeId || !c.storePassword || !/^https:\/\//.test(c.siteUrl)) return null;
  return c;
}

// Reads the settings for one request (they can change on the panel at any time).
export async function loadConfig(env: (name: string) => string | undefined): Promise<Config | null> {
  const base = readBase(env);
  if (!base) return null;
  const { data } = await rpc<unknown>(base, "gateway_config", {});
  return toConfig(base, data);
}

export const gatewayHost = (live: boolean) => (live ? "https://securepay.sslcommerz.com" : "https://sandbox.sslcommerz.com");

export const TOKEN = /^[0-9a-f]{32}$/;
export const TRAN = /^ITTC[0-9A-F]{20}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type StartRequest = { token: string; amount: number; installmentId: string | null };

// The body the panel's pay page sends to pay-start.
export function readStartRequest(body: unknown): StartRequest | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  const token = typeof b.token === "string" ? b.token : "";
  const amount = typeof b.amount === "number" ? b.amount : NaN;
  const inst = b.installment_id ?? null;
  if (!TOKEN.test(token)) return null;
  if (!Number.isFinite(amount) || amount <= 0) return null;
  // Whole paisa only. 10.03 * 100 is 1002.9999999999999 in floating point, so compare loosely.
  if (Math.abs(Math.round(amount * 100) - amount * 100) > 1e-6) return null;
  if (inst !== null && (typeof inst !== "string" || !UUID.test(inst))) return null;
  return { token, amount, installmentId: inst as string | null };
}

// amount goes on the receipt; total (amount + the gateway charge, when the student pays it) is
// what SSLCommerz takes. Older answers had no total.
export type Attempt = {
  tran_id: string;
  amount: number | string;
  total?: number | string;
  full_name: string;
  phone: string | null;
  student_code: string;
};

// The form for SSLCommerz's session API (gwprocess/v4/api.php).
export function sessionForm(c: Config, a: Attempt, token: string): URLSearchParams {
  const back = `${c.supabaseUrl}/functions/v1/sslcommerz-callback`;
  const ret = `${back}?r=1&t=${token}`;
  return new URLSearchParams({
    store_id: c.storeId,
    store_passwd: c.storePassword,
    total_amount: Number(a.total ?? a.amount).toFixed(2),
    currency: "BDT",
    tran_id: a.tran_id,
    success_url: ret,
    fail_url: ret,
    cancel_url: ret,
    ipn_url: back,
    cus_name: a.full_name.slice(0, 50),
    cus_email: `noreply@${new URL(c.siteUrl).hostname}`,
    cus_add1: "N/A",
    cus_city: "N/A",
    cus_country: "Bangladesh",
    cus_phone: a.phone ?? "N/A",
    shipping_method: "NO",
    num_of_item: "1",
    product_name: `Fee ${a.student_code}`.slice(0, 100),
    product_category: "Education",
    product_profile: "non-physical-goods",
    value_a: token,
  });
}

// The gateway page to send the student to, or why there is none.
export function sessionResult(json: unknown): { url: string } | { error: string } {
  const j = (json ?? {}) as Record<string, unknown>;
  const url = typeof j.GatewayPageURL === "string" ? j.GatewayPageURL : "";
  if (j.status === "SUCCESS" && /^https:\/\/[a-z0-9.-]*sslcommerz\.com\//i.test(url)) return { url };
  return { error: typeof j.failedreason === "string" && j.failedreason ? j.failedreason.slice(0, 200) : "no gateway page" };
}

export type Finish = {
  p_tran_id: string;
  p_status: "paid" | "failed" | "cancelled";
  p_amount?: number;
  p_currency?: string;
  p_val_id?: string;
  p_card_type?: string;
  p_bank_tran_id?: string;
  p_risk_level?: number;
  p_note?: string;
};

// What SSLCommerz's validation API (validationserverAPI.php) says about a val_id, as the
// arguments for online_payment_finish. Only VALID or VALIDATED for this very tran_id is paid;
// the database then checks the amount and currency against the attempt. Null: SSLCommerz did not say
// (busy, or it refused the store's sign-in): record nothing, for the money may have been taken.
export function validationToFinish(tranId: string, json: unknown): Finish | null {
  const j = (json ?? {}) as Record<string, unknown>;
  const s = (k: string) => (typeof j[k] === "string" ? (j[k] as string) : typeof j[k] === "number" ? String(j[k]) : "");
  const status = s("status");
  if (!status) return null;
  if ((status === "VALID" || status === "VALIDATED") && s("tran_id") === tranId) {
    // currency_type/currency_amount are what the payment was opened in; amount/currency what
    // the store is paid in. Both are BDT here.
    const currency = s("currency_type") || s("currency");
    const amount = Number(s("currency_amount") || s("amount"));
    const risk = Number.parseInt(s("risk_level"), 10);
    return {
      p_tran_id: tranId,
      p_status: "paid",
      p_amount: amount,
      p_currency: currency,
      p_val_id: s("val_id"),
      p_card_type: s("card_type") || undefined,
      p_bank_tran_id: s("bank_tran_id") || undefined,
      p_risk_level: Number.isFinite(risk) ? risk : undefined,
      p_note: risk === 1 ? "SSLCommerz এটাকে ঝুঁকিপূর্ণ বলেছে। ছাত্রের সাথে মিলিয়ে নিন।" : undefined,
    };
  }
  return { p_tran_id: tranId, p_status: "failed", p_note: `validation: ${status}`.slice(0, 300) };
}

// A status SSLCommerz posts without a val_id: what to record. Null: nothing (wait for the IPN).
export function postedStatus(status: string): "failed" | "cancelled" | null {
  if (status === "CANCELLED") return "cancelled";
  if (status === "FAILED" || status === "EXPIRED" || status === "UNATTEMPTED") return "failed";
  return null;
}

// Calls a database function as the service role.
// error is the exception the function raised (or http_<status>); detail its DETAIL, if any.
export async function rpc<T>(c: Base, fn: string, args: Record<string, unknown>): Promise<{ data?: T; error?: string; detail?: string }> {
  const headers: Record<string, string> = { apikey: c.serviceKey, "Content-Type": "application/json" };
  // Legacy keys are JWTs and go in Authorization too; the newer sb_secret_ keys go in apikey only.
  if (c.serviceKey.startsWith("eyJ")) headers.Authorization = `Bearer ${c.serviceKey}`;
  const res = await fetch(`${c.supabaseUrl}/rest/v1/rpc/${fn}`, { method: "POST", headers, body: JSON.stringify(args) });
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const error = (body && typeof body.message === "string" && body.message) || `http_${res.status}`;
    return body && typeof body.details === "string" ? { error, detail: body.details } : { error };
  }
  return { data: body as T };
}

// Records what the gateway said. ok: false when it could not (worth another try). A payment of
// another amount or currency makes no receipt; it is kept on the attempt for staff (mismatch).
export async function finishPayment(c: Base, finish: Finish): Promise<{ ok: boolean; mismatch: boolean }> {
  const { error } = await rpc(c, "online_payment_finish", finish);
  if (!error) return { ok: true, mismatch: false };
  console.error("online_payment_finish", finish.p_tran_id, error);
  if (error !== "amount_mismatch") return { ok: error === "payment_not_found", mismatch: false }; // an unknown tran_id will never work
  const noted = await rpc(c, "online_payment_mismatch", {
    p_tran_id: finish.p_tran_id,
    p_amount: finish.p_amount ?? null,
    p_currency: finish.p_currency ?? null,
    p_ref: finish.p_val_id ?? null,
    p_card_type: finish.p_card_type ?? null,
    p_bank_tran_id: finish.p_bank_tran_id ?? null,
  });
  if (noted.error) console.error("online_payment_mismatch", finish.p_tran_id, noted.error);
  return { ok: !noted.error, mismatch: true };
}

// SSLCommerz's transaction query (merchantTransIDvalidationAPI.php) lists every try under one
// tran_id. valIds: those it calls paid, each still to be confirmed by the validation API. ended:
// what became of the attempt when every try has ended without money. Null: no usable answer.
export function queryToTries(json: unknown): { valIds: string[]; ended: "failed" | "cancelled" | null } | null {
  const j = (json ?? {}) as Record<string, unknown>;
  if (j.APIConnect !== "DONE") return null;
  const tries = (Array.isArray(j.element) ? j.element : []).filter((e): e is Record<string, unknown> => !!e && typeof e === "object");
  const valIds = new Set<string>();
  const ends = new Set<"failed" | "cancelled" | null>();
  for (const t of tries) {
    const status = typeof t.status === "string" ? t.status.toUpperCase() : "";
    const valId = typeof t.val_id === "string" ? t.val_id.trim() : "";
    if ((status === "VALID" || status === "VALIDATED") && valId) valIds.add(valId);
    ends.add(postedStatus(status));
  }
  const over = ends.size > 0 && !ends.has(null);
  return { valIds: [...valIds], ended: over ? (ends.has("failed") ? "failed" : "cancelled") : null };
}

// Staff asking again: asks the database, as the caller, whether they may.
export async function askAsStaff(supabaseUrl: string, anonKey: string, auth: string, fn: string, tranId?: string): Promise<unknown> {
  if (!anonKey || !auth.startsWith("Bearer ")) return null;
  const res = await fetch(`${supabaseUrl}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: { apikey: anonKey, Authorization: auth, "Content-Type": "application/json" },
    body: JSON.stringify(tranId === undefined ? {} : { p_tran_id: tranId }),
  });
  return res.ok ? await res.json().catch(() => null) : null;
}
