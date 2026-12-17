// The student app's API. The app talks only to this; this talks to Supabase Auth and the
// database. Routes (all JSON):
//   GET  /v1/health                 is the API up
//   GET  /v1/config                 the oldest app version still served, modules that are on
//   POST /v1/auth/otp/request       { phone }        -> { sent, retry_after }
//   POST /v1/auth/otp/verify        { phone, code }  -> { session, students }
//   POST /v1/auth/refresh           { refresh_token } -> { session }
//   POST /v1/auth/logout            (signed in)      -> {}
//   GET  /v1/me                     (signed in)      -> { students }
//   GET  /v1/students/<id>/fees     (signed in)      -> { student, totals, installments, due_now, online }
//   GET  /v1/students/<id>/receipts (signed in)      -> { receipts }
//   GET  /v1/students/<id>/payments (signed in)      -> { payments }   online attempts, 90 days
//   POST /v1/students/<id>/pay      (signed in) { amount, installment_id? } -> { checkout_url, tran_id }
//   GET  /v1/payments/<tran_id>     (signed in)      -> { payment }
// A student who is not the signed-in person's (their own, or their child's) is not_found.
// Paying: the app opens checkout_url in the browser. The gateway brings the student back to the
// pay page, which has a button back to the app (myittc://payment?tran=<tran_id>); the app then
// asks /v1/payments/<tran_id>. The payment counts only once the gateway confirms it to us.
// "Signed in" means the Authorization: Bearer <access_token> header from the session. The
// database is asked with that token, so its row security decides what each student sees.
// SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase; the
// anon key stays here, on the server. verify_jwt is off in config.toml: sign-in has no token yet,
// and the routes that need one check it through the database.
import {
  API_VERSION,
  bearer,
  dbError,
  e164,
  fail,
  ipHash,
  normalizePhone,
  ok,
  idRoute,
  readCode,
  readJson,
  readPay,
  routeOf,
  toSession,
} from "../_shared/app_api.ts";
import { chosenGateway, type Opened, openOrFail, START_ERRORS } from "../_shared/checkout.ts";
import { type Base, readBase, rpc } from "../_shared/sslcommerz.ts";

type Env = Base & { anonKey: string };

function env(): Env | null {
  const base = readBase((k) => Deno.env.get(k));
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  return base && anonKey ? { ...base, anonKey } : null;
}

async function auth(e: Env, path: string, body: unknown, token?: string): Promise<{ status: number; json: unknown }> {
  const headers: Record<string, string> = { apikey: e.anonKey, "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${e.supabaseUrl}/auth/v1/${path}`, {
    method: "POST",
    headers,
    body: JSON.stringify(body ?? {}),
    signal: AbortSignal.timeout(15000),
  });
  return { status: res.status, json: await res.json().catch(() => null) };
}

// A database function, as the signed-in person.
async function asUser(e: Env, token: string, fn: string, args: Record<string, unknown>): Promise<{ status: number; data: unknown }> {
  const res = await fetch(`${e.supabaseUrl}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: { apikey: e.anonKey, Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(args),
    signal: AbortSignal.timeout(15000),
  });
  return { status: res.status, data: await res.json().catch(() => null) };
}

const now = () => Math.floor(Date.now() / 1000);

async function otpRequest(e: Env, req: Request, body: Record<string, unknown>): Promise<Response> {
  const phone = normalizePhone(body.phone);
  if (!phone) return fail("invalid_phone");
  const check = await rpc<{ send: boolean; retry_after: number }>(e, "app_otp_check", {
    p_phone: phone,
    p_ip_hash: await ipHash(req.headers.get("x-forwarded-for")),
  });
  if (check.error === "too_many_requests") return fail("too_many_requests", { retry_after: 60 });
  if (check.error || !check.data) {
    console.error("app_otp_check", check.error);
    return fail("unavailable");
  }
  // Unknown numbers get the same answer, but no code.
  if (check.data.send) {
    const sent = await auth(e, "otp", { phone: e164(phone), channel: "sms", create_user: true });
    if (sent.status === 429) return fail("too_many_requests", { retry_after: 60 });
    if (sent.status >= 400) {
      console.error("auth otp", sent.status);
      return fail("unavailable");
    }
  }
  return ok({ sent: true, retry_after: check.data.retry_after });
}

async function otpVerify(e: Env, body: Record<string, unknown>): Promise<Response> {
  const phone = normalizePhone(body.phone);
  const code = readCode(body.code);
  if (!phone) return fail("invalid_phone");
  if (!code) return fail("invalid_code");
  const tries = await rpc(e, "app_otp_verify_check", { p_phone: phone });
  if (tries.error === "too_many_requests") return fail("too_many_requests", { retry_after: 900 });
  if (tries.error) {
    console.error("app_otp_verify_check", tries.error);
    return fail("unavailable");
  }
  const verified = await auth(e, "verify", { type: "sms", phone: e164(phone), token: code });
  if (verified.status === 429) return fail("too_many_requests", { retry_after: 60 });
  const session = verified.status < 300 ? toSession(verified.json, now()) : null;
  if (!session) return fail("invalid_code");
  const me = await asUser(e, session.access_token, "app_me", {});
  const students = Array.isArray(me.data) ? me.data : [];
  if (students.length === 0) {
    // Signed in, but nobody to show (e.g. archived since the code was sent): end that session.
    await auth(e, "logout", {}, session.access_token).catch(() => null);
    return fail("not_registered");
  }
  return ok({ session, students });
}

async function refresh(e: Env, body: Record<string, unknown>): Promise<Response> {
  const token = typeof body.refresh_token === "string" && /^[A-Za-z0-9._-]{8,512}$/.test(body.refresh_token) ? body.refresh_token : null;
  if (!token) return fail("invalid_request");
  const res = await auth(e, "token?grant_type=refresh_token", { refresh_token: token });
  const session = res.status < 300 ? toSession(res.json, now()) : null;
  return session ? ok({ session }) : fail("unauthorized");
}

async function me(e: Env, token: string): Promise<Response> {
  const res = await asUser(e, token, "app_me", {});
  if (res.status === 401 || res.status === 403) return fail("unauthorized");
  if (res.status >= 300 || !Array.isArray(res.data)) return fail("unavailable");
  if (res.data.length === 0) return fail("not_registered");
  return ok({ students: res.data });
}

// A signed-in database call: its data, or the error to answer with.
async function userData(e: Env, token: string, fn: string, args: Record<string, unknown>): Promise<{ data: unknown } | { fail: Response }> {
  const res = await asUser(e, token, fn, args);
  if (res.status === 401) return { fail: fail("unauthorized") };
  if (res.status < 300) return { data: res.data };
  const code = dbError(res.data);
  if (code === "not_found") return { fail: fail("not_found") };
  console.error(fn, res.status, code ?? "error");
  return { fail: fail("unavailable") };
}

async function pay(e: Env, token: string, studentId: string, body: Record<string, unknown>): Promise<Response> {
  const want = readPay(body);
  if (!want) return fail("invalid_amount");
  const link = await userData(e, token, "app_pay_token", { p_student_id: studentId });
  if ("fail" in link) return link.fail;
  if (typeof link.data !== "string") return fail("unavailable");
  const gateway = await chosenGateway(e);
  if (!gateway) return fail("online_disabled");

  const opened = await rpc<Opened>(e, "online_payment_start", {
    p_token: link.data,
    p_amount: want.amount,
    p_installment_id: want.installmentId,
    p_source: "app",
  });
  if (opened.error || !opened.data) {
    const code = START_ERRORS.find((k) => opened.error === k);
    if (code === "link_not_found" || code === "student_archived") return fail("not_found");
    if (code) return fail(code);
    console.error("online_payment_start", opened.error);
    return fail("unavailable");
  }
  const page = await openOrFail(e, gateway.raw, opened.data, link.data);
  if ("error" in page) return fail("gateway_error");
  return ok({ checkout_url: page.url, tran_id: opened.data.tran_id });
}

async function idRoutes(e: Env, req: Request, route: NonNullable<ReturnType<typeof idRoute>>): Promise<Response> {
  const token = bearer(req.headers.get("Authorization"));
  if (!token) return fail("unauthorized");
  if (route.kind === "payment") {
    if (req.method !== "GET") return fail("method_not_allowed");
    const r = await userData(e, token, "app_payment", { p_tran_id: route.tranId });
    if ("fail" in r) return r.fail;
    return r.data ? ok({ payment: r.data }) : fail("not_found");
  }
  if (route.part === "pay") {
    if (req.method !== "POST") return fail("method_not_allowed");
    const text = await req.text();
    const body = text.length <= 4096 ? readJson(text) : null;
    return body ? await pay(e, token, route.studentId, body) : fail("invalid_request");
  }
  if (req.method !== "GET") return fail("method_not_allowed");
  const fn = { fees: "app_fees", receipts: "app_receipts", payments: "app_payments" }[route.part];
  const r = await userData(e, token, fn, { p_student_id: route.studentId });
  if ("fail" in r) return r.fail;
  if (route.part === "fees") return r.data && typeof r.data === "object" ? ok(r.data) : fail("unavailable");
  return Array.isArray(r.data) ? ok({ [route.part]: r.data }) : fail("unavailable");
}

Deno.serve(async (req) => {
  const e = env();
  if (!e) return fail("unavailable");
  const route = routeOf(new URL(req.url).pathname);
  const method = req.method;
  try {
    if (route === "/v1/health") return ok({ ok: true, api_version: API_VERSION });
    if (route === "/v1/config") {
      if (method !== "GET") return fail("method_not_allowed");
      const c = await rpc<Record<string, unknown>>(e, "app_config", {});
      return c.data ? ok({ api_version: API_VERSION, ...c.data }) : fail("unavailable");
    }
    if (route === "/v1/me") {
      if (method !== "GET") return fail("method_not_allowed");
      const token = bearer(req.headers.get("Authorization"));
      return token ? await me(e, token) : fail("unauthorized");
    }
    if (route === "/v1/auth/logout") {
      if (method !== "POST") return fail("method_not_allowed");
      const token = bearer(req.headers.get("Authorization"));
      if (token) await auth(e, "logout", {}, token);
      return ok({});
    }
    if (route === "/v1/auth/otp/request" || route === "/v1/auth/otp/verify" || route === "/v1/auth/refresh") {
      if (method !== "POST") return fail("method_not_allowed");
      const text = await req.text();
      if (text.length > 4096) return fail("invalid_request");
      const body = readJson(text);
      if (!body) return fail("invalid_request");
      if (route === "/v1/auth/otp/request") return await otpRequest(e, req, body);
      if (route === "/v1/auth/otp/verify") return await otpVerify(e, body);
      return await refresh(e, body);
    }
    const withId = idRoute(route);
    if (withId) return await idRoutes(e, req, withId);
    return fail("not_found");
  } catch (err) {
    console.error("app-api", route, err instanceof Error ? err.message : "error");
    return fail("unavailable");
  }
});
