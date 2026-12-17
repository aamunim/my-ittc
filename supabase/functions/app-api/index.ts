// The student app's API. The app talks only to this; this talks to Supabase Auth and the
// database. Routes (all JSON):
//   GET  /v1/health                 is the API up
//   GET  /v1/config                 the oldest app version still served, modules that are on
//   POST /v1/auth/otp/request       { phone }        -> { sent, retry_after }
//   POST /v1/auth/otp/verify        { phone, code }  -> { session, students }
//   POST /v1/auth/refresh           { refresh_token } -> { session }
//   POST /v1/auth/logout            (signed in)      -> {}
//   GET  /v1/me                     (signed in)      -> { students }
// "Signed in" means the Authorization: Bearer <access_token> header from the session. The
// database is asked with that token, so its row security decides what each student sees.
// SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase; the
// anon key stays here, on the server. verify_jwt is off in config.toml: sign-in has no token yet,
// and the routes that need one check it through the database.
import {
  API_VERSION,
  bearer,
  e164,
  fail,
  ipHash,
  normalizePhone,
  ok,
  readCode,
  readJson,
  routeOf,
  toSession,
} from "../_shared/app_api.ts";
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
    return fail("not_found");
  } catch (err) {
    console.error("app-api", route, err instanceof Error ? err.message : "error");
    return fail("unavailable");
  }
});
