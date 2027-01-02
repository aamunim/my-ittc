// The student app's API. The app talks only to this; this talks to Supabase Auth and the
// database. Routes (all JSON):
//   GET  /v1/health                 is the API up
//   GET  /v1/config                 the oldest app version still served, modules that are on
//   POST /v1/auth/otp/request       { phone }        -> { sent, retry_after }
//   POST /v1/auth/otp/verify        { phone, code }  -> { session, students }
//   POST /v1/auth/password/login    { roll, password } -> { session, must_change_password, students }
//   POST /v1/auth/password/change   (signed in) { current_password, new_password } -> { session, students }
//   POST /v1/auth/refresh           { refresh_token } -> { session }
//   POST /v1/auth/logout            (signed in)      -> {}
//   GET  /v1/me                     (signed in)      -> { students }
//   GET  /v1/home?student=<id>      (signed in)      -> { config, students, student_id, fees, profile, card, helplines, exams }
//                                     what the app needs on opening, in one request
//   GET  /v1/helplines              (signed in)      -> { helplines }   the numbers the office set
//   GET  /v1/students/<id>/fees     (signed in)      -> { student, totals, installments, due_now, online }
//   GET  /v1/students/<id>/receipts (signed in)      -> { receipts }
//   GET  /v1/students/<id>/payments (signed in)      -> { payments }   online attempts, 90 days
//   POST /v1/students/<id>/pay      (signed in) { amount, installment_id? } -> { checkout_url, tran_id }
//   GET  /v1/payments/<tran_id>     (signed in)      -> { payment }
//   GET  /v1/students/<id>/profile  (signed in)      -> { profile }   photo: a tag that changes with the picture, or null
//   GET  /v1/students/<id>/photo    (signed in)      -> the photo itself (image/jpeg), or not_found
//   GET  /v1/students/<id>/id-card  (signed in)      -> { card }      status none | revoked | inactive | valid
//   GET  /v1/students/<id>/exams    (signed in)      -> { exams }     the exams they were put on the list of, and what is left for the admit card
//   GET  /v1/students/<id>/exam-card?exam=<id> (signed in) -> { card }  the admit card; not_found unless it is open
//   GET  /v1/students/<id>/statement (signed in)     -> { totals, lines }  as the panel's account statement
// Staff attendance, for the principal, and the staff's own (my-…; see _shared/attendance.ts):
//   POST /v1/attendance/login       { email, password } -> { session, must_change_password, name, kind }   email: the staff's mobile number
//   POST /v1/attendance/password    (signed in) { current_password, new_password } -> { session, name, kind }
//   POST /v1/attendance/give-sign-in (the principal) { person } -> { data: { login, password } }
//   POST /v1/attendance/my-photo?task=<id> (the staff)  a JPEG, up to 1 MB
//   GET  /v1/attendance/photo/<id>  -> the picture (image/jpeg)
//   POST /v1/attendance/new-voice   (the principal) an MP4 recording, up to 4 MB -> { data } written down word for word
//   POST /v1/attendance/voice-again (the principal) { id } -> { data }   when that failed
//   POST /v1/attendance/voice-tasks (the principal) { id } -> { data }   tasks proposed out of the words
//   POST /v1/attendance/my-voice?task=<id> (the staff)  the same, as the answer to a task -> { data: { id, problem } }
//   POST /v1/attendance/ask (the principal) { q } -> { data: { answer, people } }   answered from the records
//   POST /v1/attendance/dictate (the principal, the staff)  a recording -> { data: { text } }   not kept
//   GET  /v1/attendance/voice/<id>  -> the recording (audio/mp4)
//   POST /v1/attendance/<action>    (signed in) the action's fields -> { data }
// A student the signed-in person may not see is not_found.
// Ways in: the SMS code, and the roll number with a password (when the office turns it on).
// /v1/config says which are open ("login": { password, otp }). A student signed in with the
// password the office gave must choose their own (/v1/auth/password/change) before they see
// anything; until then they get password_change_required.
// Paying: the app opens checkout_url in the browser. The gateway brings the student back to the
// pay page, which has a button back to the app (myittc://payment?tran=<tran_id>); the app then
// asks /v1/payments/<tran_id>. The payment counts only once the gateway confirms it to us.
// "Signed in" means the Authorization: Bearer <access_token> header from the session. The
// database is asked with that token, so its row security decides what each student sees.
// SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase; the
// anon key stays here, on the server. verify_jwt is off in config.toml: sign-in has no token yet,
// and the routes that need one check it through the database.
import { phonesOf, push, readAccount } from "../_shared/push.ts";
import {
  coverFees,
  COVERS,
  coverStatement,
  API_VERSION,
  ERRORS,
  bearer,
  dbError,
  e164,
  fail,
  ipHash,
  normalizePhone,
  ok,
  idRoute,
  pickStudent,
  newPasswordProblem,
  readCode,
  readJson,
  readPassword,
  readPay,
  readExam,
  readRoll,
  refused,
  retryAfter,
  routeOf,
  type Session,
  toSession,
} from "../_shared/app_api.ts";
import { ACTIONS, actionArgs, DROPS_FILES, firstPassword, isJpeg, isPhotoPath, PHOTO_MOST, WAKES } from "../_shared/attendance.ts";
import { askAi } from "../_shared/ai.ts";
import { ASK_SCHEMA, ASK_SYSTEM, askText, type Facts, readAnswer } from "../_shared/asking.ts";
import { readDrafts, type Said, tasksAsk, TASKS_SCHEMA, TASKS_SYSTEM } from "../_shared/drafts.ts";
import { hear, isM4a, isVoicePath, textOf, VOICE_MOST } from "../_shared/voice.ts";
import { epsCheckDue } from "../_shared/eps.ts";
import { chosenGateway, type Opened, openOrFail, START_ERRORS } from "../_shared/checkout.ts";
import { type Base, readBase, rpc } from "../_shared/sslcommerz.ts";

// The answer does not wait for the phones to be woken.
declare const EdgeRuntime: { waitUntil(work: Promise<unknown>): void } | undefined;

type Env = Base & { anonKey: string };

function env(): Env | null {
  const base = readBase((k) => Deno.env.get(k));
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  return base && anonKey ? { ...base, anonKey } : null;
}

async function auth(e: Env, path: string, body: unknown, token?: string, method = "POST"): Promise<{ status: number; json: unknown }> {
  const headers: Record<string, string> = { apikey: e.anonKey, "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${e.supabaseUrl}/auth/v1/${path}`, {
    method,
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
  if (check.error === "too_many_requests") return fail("too_many_requests", { retry_after: retryAfter(check.detail, 60) });
  if (check.error === "otp_login_off") return fail("otp_login_off");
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
  if (tries.error === "otp_login_off") return fail("otp_login_off");
  if (tries.error) {
    console.error("app_otp_verify_check", tries.error);
    return fail("unavailable");
  }
  const verified = await auth(e, "verify", { type: "sms", phone: e164(phone), token: code });
  if (verified.status === 429) return fail("too_many_requests", { retry_after: 60 });
  const session = verified.status < 300 ? toSession(verified.json, now()) : null;
  if (!session) return fail(refused(verified.status, "invalid_code"));
  const me = await asUser(e, session.access_token, "app_me", {});
  const students = Array.isArray(me.data) ? me.data : [];
  if (students.length === 0) {
    // Signed in, but nobody to show (e.g. archived since the code was sent): end that session.
    await auth(e, "logout?scope=local", {}, session.access_token).catch(() => null);
    return fail(Array.isArray(me.data) ? "not_registered" : "unavailable");
  }
  return ok({ session, students });
}

type Checked = { session: Session; mustChange: boolean } | { error: string; retry_after?: number };
const failWith = (c: { error: string; retry_after?: number }) =>
  fail(c.error, c.retry_after ? { retry_after: c.retry_after } : undefined);

// Roll number and password, through Supabase Auth, with our own tries and lock around it.
async function checkPassword(e: Env, req: Request, roll: string, password: string): Promise<Checked> {
  const begin = await rpc<{ email: string | null; try_id: number }>(e, "app_password_begin", {
    p_code: roll,
    p_ip_hash: await ipHash(req.headers.get("x-forwarded-for")),
  });
  if (begin.error) {
    if (begin.error === "too_many_requests" || begin.error === "account_locked") {
      return { error: begin.error, retry_after: retryAfter(begin.detail, 900) };
    }
    if (begin.error === "password_login_off" || begin.error === "invalid_login") return { error: begin.error };
    console.error("app_password_begin", begin.error);
    return { error: "unavailable" };
  }
  const email = begin.data?.email;
  const tryId = begin.data?.try_id;
  if (!email || typeof tryId !== "number") return { error: "invalid_login" };
  const signed = await auth(e, "token?grant_type=password", { email, password });
  if (signed.status === 429) return { error: "too_many_requests", retry_after: 60 };
  if (signed.status >= 500) {
    console.error("auth password", signed.status);
    return { error: "unavailable" };
  }
  const session = signed.status < 300 ? toSession(signed.json, now()) : null;
  const result = await rpc<{ must_change: boolean; locked_for: number | null }>(e, "app_password_result", {
    p_try_id: tryId,
    p_ok: session !== null,
  });
  if (!session) {
    const locked = result.data?.locked_for;
    return locked ? { error: "account_locked", retry_after: locked } : { error: "invalid_login" };
  }
  if (result.error || !result.data) {
    console.error("app_password_result", result.error);
    await auth(e, "logout?scope=local", {}, session.access_token).catch(() => null);
    return { error: "unavailable" };
  }
  return { session, mustChange: result.data.must_change === true };
}

async function passwordLogin(e: Env, req: Request, body: Record<string, unknown>): Promise<Response> {
  const roll = readRoll(body.roll);
  const password = readPassword(body.password);
  if (!roll || !password) return fail("invalid_login");
  const checked = await checkPassword(e, req, roll, password);
  if ("error" in checked) return failWith(checked);
  const { session } = checked;
  if (checked.mustChange) return ok({ session, must_change_password: true, students: [] });
  const me = await asUser(e, session.access_token, "app_me", {});
  const students = Array.isArray(me.data) ? me.data : [];
  if (students.length === 0) {
    await auth(e, "logout?scope=local", {}, session.access_token).catch(() => null);
    return fail(Array.isArray(me.data) ? "not_registered" : "unavailable");
  }
  return ok({ session, must_change_password: false, students });
}

// The student's own password in place of the office's (or of their old one). The current one is
// checked again (it counts toward the lock), and the new session that check makes is the one the
// app keeps; the old one is ended.
async function passwordChange(e: Env, req: Request, token: string, body: Record<string, unknown>): Promise<Response> {
  const state = await asUser(e, token, "app_login_state", {});
  if (state.status === 401 || state.status === 403) return fail("unauthorized");
  const s = state.data as { kind?: string; student_code?: string } | null;
  if (state.status >= 300 || !s) return fail("unavailable");
  if (s.kind !== "password" || typeof s.student_code !== "string") return fail("not_found");
  const roll = s.student_code.toUpperCase();
  const current = readPassword(body.current_password);
  const problem = newPasswordProblem(body.new_password, roll, current);
  if (problem) return fail(problem);
  if (!current) return fail("wrong_password");

  const checked = await checkPassword(e, req, roll, current);
  if ("error" in checked) return checked.error === "invalid_login" ? fail("wrong_password") : failWith(checked);
  const fresh = checked.session.access_token;
  const put = await auth(e, "user", { password: body.new_password }, fresh, "PUT");
  if (put.status >= 300) {
    const code = (put.json as { error_code?: string; code?: string } | null)?.error_code;
    await auth(e, "logout?scope=local", {}, fresh).catch(() => null);
    if (code === "same_password") return fail("same_password");
    if (code === "weak_password") return fail("weak_password");
    console.error("auth password change", put.status, code ?? "error");
    return fail("unavailable");
  }
  // Only app-api may mark the password as the student's own (service role).
  let changed = await rpc(e, "app_password_changed", { p_code: roll });
  if (changed.error) changed = await rpc(e, "app_password_changed", { p_code: roll });
  if (changed.error) {
    // Put the old password back, so the student can simply try again with it.
    console.error("app_password_changed", changed.error);
    const back = await auth(e, "user", { password: current }, fresh, "PUT");
    if (back.status >= 300) console.error("auth password restore", back.status);
    await auth(e, "logout?scope=local", {}, fresh).catch(() => null);
    return fail("unavailable");
  }
  await auth(e, "logout?scope=local", {}, token).catch(() => null);
  const me = await asUser(e, fresh, "app_me", {});
  const students = Array.isArray(me.data) ? me.data : [];
  if (students.length === 0) {
    await auth(e, "logout?scope=local", {}, fresh).catch(() => null);
    return fail(Array.isArray(me.data) ? "not_registered" : "unavailable");
  }
  return ok({ session: checked.session, students });
}

type Kind = "principal" | "staff";
type Principal = { session: Session; name: string; mustChange: boolean; kind: Kind; web?: string };

// A session of an attendance account without its password: whoever asks has proved who they are with
// the email and password of their staff sign-in to the website.
async function sessionOf(e: Env, email: string): Promise<Session | null> {
  const headers: Record<string, string> = { apikey: e.serviceKey, "Content-Type": "application/json" };
  if (e.serviceKey.startsWith("eyJ")) headers.Authorization = `Bearer ${e.serviceKey}`;
  // Nothing is mailed: the link's own secret comes back here, and is used at once.
  const res = await fetch(`${e.supabaseUrl}/auth/v1/admin/generate_link`, { method: "POST", headers, body: JSON.stringify({ type: "magiclink", email }), signal: AbortSignal.timeout(15000) });
  const hash = (await res.json().catch(() => null) as { hashed_token?: string } | null)?.hashed_token;
  if (!res.ok || !hash) {
    console.error("auth attendance link", res.status);
    return null;
  }
  const got = await auth(e, "verify", { type: "magiclink", token_hash: hash });
  if (got.status >= 300) console.error("auth attendance verify", got.status);
  return got.status < 300 ? toSession(got.json, now()) : null;
}

// The principal's email, a staff member's mobile number, or the email of their staff sign-in to the
// website that the principal linked, and the password: the same limits as for students, counted in the
// database. The principal's email may be that of a website sign-in of theirs as well: then that password
// opens it too ([byWeb]; not where their own one is changed).
async function checkPrincipal(e: Env, req: Request, email: string, password: string, byWeb = false): Promise<Principal | { error: string; retry_after?: number }> {
  const phone = normalizePhone(email);
  const begin = await rpc<{ email: string | null; try_id: number; locked_for?: number; person?: string; web?: string; also?: string }>(e, phone ? "attendance_staff_login_begin" : "attendance_login_begin", {
    ...(phone ? { p_login: phone } : { p_email: email }),
    p_ip_hash: await ipHash(req.headers.get("x-forwarded-for")),
  });
  if (begin.error === "too_many_requests" || begin.error === "account_locked") {
    return { error: begin.error, retry_after: retryAfter(begin.detail, 900) };
  }
  if (begin.error || !begin.data) {
    console.error("attendance_login_begin", begin.error);
    return { error: "unavailable" };
  }
  if (begin.data.locked_for) return { error: "account_locked", retry_after: begin.data.locked_for };
  if (!begin.data.email) return { error: "invalid_principal_login" };
  const { person, also } = begin.data;
  let web = begin.data.web;
  const kind: Kind = person ? "staff" : "principal";
  let signed = await auth(e, "token?grant_type=password", { email: web ?? begin.data.email, password });
  if (byWeb && also && signed.status >= 400 && signed.status < 500 && signed.status !== 429) {
    web = also;
    signed = await auth(e, "token?grant_type=password", { email: also, password });
  }
  if (signed.status === 429) return { error: "too_many_requests", retry_after: 60 };
  if (signed.status >= 500) {
    console.error("auth principal", signed.status);
    return { error: "unavailable" };
  }
  let session = signed.status < 300 ? toSession(signed.json, now()) : null;
  const right = session !== null;
  let first = false;
  if (session && web) {
    // It was only to see whether the password is right: the website has a sign-in of its own.
    await auth(e, "logout?scope=local", {}, session.access_token).catch(() => null);
    first = (signed.json as { user?: { app_metadata?: { must_change_password?: boolean } } }).user?.app_metadata?.must_change_password === true;
    session = first ? null : await sessionOf(e, begin.data.email);
  }
  const result = await rpc<{ must_change: boolean; name: string; locked_for: number | null }>(e, person ? "attendance_staff_login_result" : "attendance_login_result", {
    p_try_id: begin.data.try_id,
    // A right password is no wrong try, also when it does not open attendance now.
    p_ok: right,
    ...(person ? { p_person: person } : {}),
  });
  if (!session) {
    if (right) return { error: first ? "invalid_principal_login" : "unavailable" };
    const locked = result.data?.locked_for;
    return locked ? { error: "account_locked", retry_after: locked } : { error: "invalid_principal_login" };
  }
  if (result.error || !result.data) {
    console.error("attendance_login_result", result.error);
    await auth(e, "logout?scope=local", {}, session.access_token).catch(() => null);
    return { error: "unavailable" };
  }
  return { session, name: result.data.name, mustChange: result.data.must_change === true && !web, kind, web: web ?? also };
}

async function principalLogin(e: Env, req: Request, body: Record<string, unknown>): Promise<Response> {
  const email = typeof body.email === "string" && body.email.length <= 200 ? body.email.trim() : "";
  const password = readPassword(body.password);
  if (!email || !password) return fail("invalid_principal_login");
  const p = await checkPrincipal(e, req, email, password, true);
  return "error" in p ? failWith(p) : ok({ session: p.session, name: p.name, must_change_password: p.mustChange, kind: p.kind, web: p.web ?? null });
}

// As passwordChange, for the principal and the staff.
async function principalPassword(e: Env, req: Request, token: string, body: Record<string, unknown>): Promise<Response> {
  const who = await asUser(e, token, "attendance_me", {});
  if (who.status === 401 || who.status === 403) return fail("unauthorized");
  if (who.status >= 300) return fail("unavailable");
  const email = (who.data as { email?: string } | null)?.email;
  if (!email) return fail("not_principal");
  const current = readPassword(body.current_password);
  const problem = newPasswordProblem(body.new_password, email, current);
  if (problem) return fail(problem);
  if (!current) return fail("wrong_password");
  const p = await checkPrincipal(e, req, email, current);
  if ("error" in p) return p.error === "invalid_principal_login" ? fail("wrong_password") : failWith(p);
  const fresh = p.session.access_token;
  const put = await auth(e, "user", { password: body.new_password }, fresh, "PUT");
  const user = (put.json as { id?: string; error_code?: string; code?: string } | null);
  if (put.status >= 300) {
    await auth(e, "logout?scope=local", {}, fresh).catch(() => null);
    const code = user?.error_code;
    if (code === "same_password" || code === "weak_password") return fail(code);
    console.error("auth principal password", put.status, code ?? "error");
    return fail("unavailable");
  }
  let changed = await rpc(e, "attendance_password_changed", { p_user_id: user?.id });
  if (changed.error) changed = await rpc(e, "attendance_password_changed", { p_user_id: user?.id });
  if (changed.error) {
    console.error("attendance_password_changed", changed.error);
    await auth(e, "user", { password: current }, fresh, "PUT").catch(() => null);
    await auth(e, "logout?scope=local", {}, fresh).catch(() => null);
    return fail("unavailable");
  }
  await auth(e, "logout?scope=local", {}, token).catch(() => null);
  return ok({ session: p.session, name: p.name, kind: p.kind });
}

// Auth accounts of the staff's sign-ins, with the service key.
async function account(e: Env, method: "POST" | "DELETE", id: string, body?: unknown): Promise<{ status: number; id?: string }> {
  const headers: Record<string, string> = { apikey: e.serviceKey, "Content-Type": "application/json" };
  if (e.serviceKey.startsWith("eyJ")) headers.Authorization = `Bearer ${e.serviceKey}`;
  const res = await fetch(`${e.supabaseUrl}/auth/v1/admin/users${id && `/${id}`}`, { method, headers, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(15000) });
  const json = await res.json().catch(() => null) as { id?: string } | null;
  return { status: res.status, id: json?.id };
}

function failedAs(action: string, res: { status: number; data: unknown }): Response {
  const code = dbError(res.data);
  if (code && ERRORS[code]) return fail(code);
  if (res.status === 401) return fail("unauthorized");
  if (res.status === 400) return fail("invalid_request");
  console.error("attendance", action, res.status, code ?? "error");
  return fail("unavailable");
}

// A sign-in for one of the staff, or a new password: always a new account, so that whoever had
// the one before (or its password) is out at once. The password comes back once and is kept nowhere.
async function giveSignIn(e: Env, token: string, body: Record<string, unknown>): Promise<Response> {
  if (typeof body.person !== "string" || body.person.length > 40) return fail("invalid_request");
  const ready = await asUser(e, token, "attendance_sign_in_ready", { p_person: body.person });
  if (ready.status >= 300) return failedAs("give-sign-in", ready);
  const password = firstPassword(crypto.getRandomValues(new Uint8Array(8)));
  const name = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, "0")).join("");
  const made = await account(e, "POST", "", { email: `e-${name}@staff-app.invalid`, password, email_confirm: true, app_metadata: { kind: "attendance_staff" } });
  if (made.status >= 300 || !made.id) {
    console.error("staff account", made.status);
    return fail("unavailable");
  }
  const saved = await asUser(e, token, "attendance_sign_in_saved", { p_person: body.person, p_user_id: made.id });
  if (saved.status >= 300) {
    await account(e, "DELETE", made.id).catch(() => null);
    return failedAs("give-sign-in", saved);
  }
  // It sees nothing any more; a leftover account harms nobody.
  if (typeof saved.data === "string") await account(e, "DELETE", saved.data).catch(() => null);
  return ok({ data: { login: ready.data, password } });
}

// Photos of tasks and recordings, in private buckets nobody else reaches. The path always comes from the database.
async function photoFile(e: Env, method: "GET" | "POST" | "DELETE", path: string, bytes?: Uint8Array<ArrayBuffer>): Promise<Response> {
  const headers: Record<string, string> = { apikey: e.serviceKey };
  if (e.serviceKey.startsWith("eyJ")) headers.Authorization = `Bearer ${e.serviceKey}`;
  const voice = isVoicePath(path);
  if (bytes) headers["Content-Type"] = voice ? "audio/mp4" : "image/jpeg";
  return await fetch(`${e.supabaseUrl}/storage/v1/object/${method === "GET" ? "authenticated/" : ""}${voice ? "task-voices" : "task-photos"}/${path}`, { method, headers, body: bytes, signal: AbortSignal.timeout(20000) });
}

// A file that stays behind is seen by nobody: its row is gone.
async function dropPhotos(e: Env, paths: unknown): Promise<void> {
  for (const path of Array.isArray(paths) ? paths.filter((p) => isPhotoPath(p) || isVoicePath(p)) : []) {
    const res = await photoFile(e, "DELETE", path).catch(() => null);
    await res?.body?.cancel();
    if (!res?.ok) console.error("task file delete", res?.status ?? "error");
  }
}

async function addPhoto(e: Env, req: Request, token: string): Promise<Response> {
  const task = new URL(req.url).searchParams.get("task") ?? "";
  if (!/^[0-9]{1,15}$/.test(task)) return fail("invalid_request");
  if (Number(req.headers.get("Content-Length") ?? 0) > PHOTO_MOST) return fail("too_large");
  const bytes = new Uint8Array(await req.arrayBuffer());
  if (bytes.byteLength > PHOTO_MOST) return fail("too_large");
  if (!isJpeg(bytes)) return fail("invalid_request");
  const place = await asUser(e, token, "attendance_my_photo", { p_id: Number(task) });
  if (place.status >= 300) return failedAs("my-photo", place);
  if (!isPhotoPath(place.data)) return fail("unavailable");
  const res = await photoFile(e, "POST", place.data, bytes).catch(() => null);
  await res?.body?.cancel();
  if (!res?.ok) {
    console.error("task photo", res?.status ?? "error");
    await asUser(e, token, "attendance_my_remove_photo", { p_photo: place.data.split("/")[1].slice(0, 36) }).catch(() => null);
    return fail("unavailable");
  }
  return ok({ data: null });
}

async function showFile(e: Env, token: string, kind: "photo" | "voice", id: string): Promise<Response> {
  if (!/^[0-9a-f-]{36}$/.test(id)) return fail("not_found");
  const place = kind === "photo" ? await asUser(e, token, "attendance_photo", { p_photo: id }) : await asUser(e, token, "attendance_voice_file", { p_id: id });
  if (place.status >= 300) return failedAs(kind, place);
  if (!(kind === "photo" ? isPhotoPath : isVoicePath)(place.data)) return fail("not_found");
  const res = await photoFile(e, "GET", place.data);
  if (!res.ok) {
    await res.body?.cancel();
    if (res.status === 400 || res.status === 404) return fail("not_found");
    console.error("task", kind, res.status);
    return fail("unavailable");
  }
  return new Response(await res.arrayBuffer(), { headers: { "Content-Type": kind === "photo" ? "image/jpeg" : "audio/mp4", "Cache-Control": "private, no-store" } });
}

// After the answer has gone, where the runtime can.
async function later(work: Promise<unknown>): Promise<void> {
  if (typeof EdgeRuntime !== "undefined") EdgeRuntime.waitUntil(work);
  else await work;
}

// Written down, kept, and as it now stands. problem: why it could not be written down; the
// recording is kept all the same, and voice-again tries it again.
async function writeDown(e: Env, token: string, id: string, names: unknown, bytes: Uint8Array<ArrayBuffer>, answer = false): Promise<Response> {
  const got = await hear(bytes, names);
  let problem = "error" in got ? got.error : null;
  if (!("error" in got)) {
    const kept = await rpc(e, "attendance_voice_heard", { p_id: id, p_seconds: got.seconds, p_heard: got.heard });
    if (kept.error) {
      console.error("voice heard", kept.error);
      problem = "unavailable";
    }
  }
  // The words of an answer come with its task.
  if (answer) return ok({ data: { id, problem } });
  const res = await asUser(e, token, "attendance_voice", { p_id: id });
  return res.status >= 300 ? failedAs("voice", res) : ok({ data: { ...res.data as Record<string, unknown>, problem } });
}

// task: whose answer it is; null: the principal's.
async function newVoice(e: Env, req: Request, token: string, task: string | null): Promise<Response> {
  if (task !== null && !/^[0-9]{1,15}$/.test(task)) return fail("invalid_request");
  if (Number(req.headers.get("Content-Length") ?? 0) > VOICE_MOST) return fail("too_large");
  const bytes = new Uint8Array(await req.arrayBuffer());
  if (bytes.byteLength > VOICE_MOST) return fail("too_large");
  if (!isM4a(bytes)) return fail("invalid_request");
  const made = await asUser(e, token, task === null ? "attendance_new_voice" : "attendance_my_new_voice", task === null ? {} : { p_id: Number(task) });
  if (made.status >= 300) return failedAs("new-voice", made);
  const { id, names, gone } = made.data as { id: string; names: unknown; gone?: unknown };
  const res = await photoFile(e, "POST", `${id}.m4a`, bytes).catch(() => null);
  await res?.body?.cancel();
  if (!res?.ok) {
    console.error("task voice", res?.status ?? "error");
    await asUser(e, token, task === null ? "attendance_remove_voice" : "attendance_my_remove_voice", { p_id: task === null ? id : Number(task) }).catch(() => null);
    await dropPhotos(e, gone);
    return fail("unavailable");
  }
  await later(rpc<string[]>(e, "attendance_voices_old", {}).then((old) => dropPhotos(e, [...(Array.isArray(gone) ? gone : []), ...(old.data ?? [])])).catch(() => null));
  return await writeDown(e, token, id, names, bytes, task !== null);
}

async function voiceAgain(e: Env, token: string, body: Record<string, unknown>): Promise<Response> {
  if (typeof body.id !== "string" || !/^[0-9a-f-]{36}$/.test(body.id)) return fail("invalid_request");
  const made = await asUser(e, token, "attendance_voice_again", { p_id: body.id });
  if (made.status >= 300) return failedAs("voice-again", made);
  const file = await photoFile(e, "GET", `${body.id}.m4a`).catch(() => null);
  if (!file?.ok) {
    await file?.body?.cancel();
    console.error("task voice", file?.status ?? "error");
    return fail("unavailable");
  }
  return await writeDown(e, token, body.id, (made.data as { names: unknown }).names, new Uint8Array(await file.arrayBuffer()));
}

// Tasks out of the words. Nobody hears of them: the principal looks them over and gives them (give-tasks).
async function voiceTasks(e: Env, token: string, body: Record<string, unknown>): Promise<Response> {
  if (typeof body.id !== "string" || !/^[0-9a-f-]{36}$/.test(body.id)) return fail("invalid_request");
  const res = await asUser(e, token, "attendance_voice_tasks", { p_id: body.id });
  if (res.status >= 300) return failedAs("voice-tasks", res);
  const said = res.data as Said;
  const got = await askAi(TASKS_SYSTEM, tasksAsk(said), TASKS_SCHEMA);
  if ("error" in got) return fail(got.error);
  const drafts = readDrafts(got.data, said);
  if (!drafts) return fail("ai_failed");
  // The app has them either way; kept, they need not be asked for again.
  const kept = await rpc(e, "attendance_voice_drafted", { p_id: body.id, p_text: said.text, p_drafts: drafts });
  if (kept.error) console.error("voice drafted", kept.error);
  return ok({ data: drafts });
}

async function ask(e: Env, token: string, body: Record<string, unknown>): Promise<Response> {
  const q = typeof body.q === "string" ? body.q.trim() : "";
  if (!q || q.length > 500) return fail("invalid_request");
  const res = await asUser(e, token, "attendance_facts", {});
  if (res.status >= 300) return failedAs("ask", res);
  const facts = res.data as Facts;
  const got = await askAi(ASK_SYSTEM, askText(facts, q), ASK_SCHEMA);
  const answer = "error" in got ? null : readAnswer(got.data, facts);
  if (answer) return ok({ data: answer });
  return fail("error" in got && got.error === "ai_busy" ? "ai_busy" : "error" in got && got.error === "ai_off" ? "ask_off" : "ask_failed");
}

// Speaking instead of typing: only the words come back, the sound is not kept here.
async function dictate(e: Env, req: Request, token: string): Promise<Response> {
  if (Number(req.headers.get("Content-Length") ?? 0) > VOICE_MOST) return fail("too_large");
  const bytes = new Uint8Array(await req.arrayBuffer());
  if (bytes.byteLength > VOICE_MOST) return fail("too_large");
  if (!isM4a(bytes)) return fail("invalid_request");
  const may = await asUser(e, token, "attendance_dictate", {});
  if (may.status >= 300) return failedAs("dictate", may);
  const got = await hear(bytes, (may.data as { names: unknown }).names);
  return "error" in got ? fail(got.error) : ok({ data: { text: textOf(got.heard) } });
}

// Wakes the phones that should hear of it. Never throws.
async function wake(e: Env, whom: "principal" | "staff", people: unknown): Promise<void> {
  const firebase = readAccount(Deno.env.get("FIREBASE_SERVICE_ACCOUNT"));
  if (!firebase || (whom === "staff" && !Array.isArray(people))) return;
  try {
    const { data } = await rpc<string[]>(e, "attendance_phones_of", { p_people: whom === "staff" ? people : null });
    if (!Array.isArray(data) || data.length === 0) return;
    const done = await push(firebase, data, whom === "staff" ? "mine" : "attendance");
    await rpc(e, "attendance_push_done", { p_ok: done.ok, p_gone: done.gone });
  } catch (err) {
    console.error("push", err instanceof Error ? err.message : "error");
  }
}

async function attendance(e: Env, req: Request, action: string): Promise<Response> {
  const file = /^(photo|voice)\/(.*)$/.exec(action);
  if (action === "my-photo" || action === "my-voice" || action === "new-voice" || action === "dictate" || file) {
    if (req.method !== (file ? "GET" : "POST")) return fail("method_not_allowed");
    const token = bearer(req.headers.get("Authorization"));
    if (!token) return fail("unauthorized");
    if (file) return await showFile(e, token, file[1] as "photo" | "voice", file[2]);
    if (action === "dictate") return await dictate(e, req, token);
    return action === "my-photo" ? await addPhoto(e, req, token) : await newVoice(e, req, token, action === "my-voice" ? new URL(req.url).searchParams.get("task") ?? "" : null);
  }
  const known = action === "login" || action === "password" || action === "give-sign-in" || action === "voice-again" || action === "voice-tasks" || action === "ask" || Object.hasOwn(ACTIONS, action);
  if (!known) return fail("not_found");
  if (req.method !== "POST") return fail("method_not_allowed");
  const text = await req.text();
  const body = text.length <= (action === "give-tasks" ? 200_000 : 20_000) ? readJson(text) : null;
  if (!body) return fail("invalid_request");
  if (action === "login") return await principalLogin(e, req, body);
  const token = bearer(req.headers.get("Authorization"));
  if (!token) return fail("unauthorized");
  if (action === "password") return await principalPassword(e, req, token, body);
  if (action === "give-sign-in") return await giveSignIn(e, token, body);
  if (action === "voice-again") return await voiceAgain(e, token, body);
  if (action === "voice-tasks") return await voiceTasks(e, token, body);
  if (action === "ask") return await ask(e, token, body);
  const args = actionArgs(action, body);
  if (!args) return fail("invalid_request");
  const res = await asUser(e, token, `attendance_${action.replaceAll("-", "_")}`, args);
  if (res.status < 300 && action === "test-push") {
    const account = readAccount(Deno.env.get("FIREBASE_SERVICE_ACCOUNT"));
    if (!account) return fail("push_off");
    const done = await push(account, [String(args.p_token)], "test").catch(() => ({ ok: false, sent: 0, gone: [] }));
    await rpc(e, "attendance_push_done", { p_ok: done.sent > 0, p_gone: done.gone });
    return done.sent > 0 ? ok({ data: null }) : fail("push_off");
  }
  if (res.status >= 300) return failedAs(action, res);
  if (action === "take-sign-in") {
    if (typeof res.data === "string") await account(e, "DELETE", res.data).catch(() => null);
    return ok({ data: null });
  }
  if (DROPS_FILES.includes(action)) {
    await dropPhotos(e, res.data);
    return ok({ data: null });
  }
  if (Object.hasOwn(WAKES, action)) {
    await later(wake(e, WAKES[action], res.data));
    return ok({ data: null });
  }
  return ok({ data: res.data ?? null });
}

async function refresh(e: Env, body: Record<string, unknown>): Promise<Response> {
  const token = typeof body.refresh_token === "string" && /^[A-Za-z0-9._-]{8,512}$/.test(body.refresh_token) ? body.refresh_token : null;
  if (!token) return fail("invalid_request");
  const res = await auth(e, "token?grant_type=refresh_token", { refresh_token: token });
  const session = res.status < 300 ? toSession(res.json, now()) : null;
  return session ? ok({ session }) : fail(refused(res.status, "unauthorized"));
}

type Mine = { students: { id?: unknown }[] } | { fail: Response };

async function myStudents(e: Env, token: string): Promise<Mine> {
  const res = await asUser(e, token, "app_me", {});
  if (res.status === 401 || res.status === 403) return { fail: fail("unauthorized") };
  if (res.status >= 300 || !Array.isArray(res.data)) return { fail: fail("unavailable") };
  if (res.data.length === 0) {
    const state = await asUser(e, token, "app_login_state", {});
    const s = state.data as { kind?: string; must_change?: boolean } | null;
    if (s?.kind === "password" && s.must_change === true) return { fail: fail("password_change_required") };
    return { fail: fail("not_registered") };
  }
  return { students: res.data };
}

async function me(e: Env, token: string): Promise<Response> {
  const mine = await myStudents(e, token);
  return "fail" in mine ? mine.fail : ok({ students: mine.students });
}

async function config(e: Env): Promise<Record<string, unknown> | null> {
  const c = await rpc<Record<string, unknown>>(e, "app_config", {});
  return c.data ? { api_version: API_VERSION, ...c.data } : null;
}

const isRecord = (v: unknown) => v !== null && typeof v === "object" && !Array.isArray(v);

// Everything the app shows on opening, asked of the database side by side. Each call is made with
// the student's token, as on the single routes. The profile and card are a head start: without
// them the app still opens.
async function home(e: Env, token: string, wanted: string | null, covers: boolean): Promise<Response> {
  const [conf, mine] = await Promise.all([config(e), myStudents(e, token)]);
  if ("fail" in mine) return mine.fail;
  if (!conf) return fail("unavailable");
  const id = pickStudent(mine.students, wanted);
  if (!id) return ok({ config: conf, students: mine.students, student_id: null, fees: null, profile: null, card: null, helplines: null, exams: null });
  const args = { p_student_id: id };
  const [fees, profile, card, help, exams] = await Promise.all([
    userData(e, token, "app_fees", args),
    userData(e, token, "app_profile", args),
    userData(e, token, "app_id_card", args),
    userData(e, token, "app_helplines", {}),
    userData(e, token, "app_exams", args),
  ]);
  // Never "not_found" here: to the app that means a server without this route.
  if ("fail" in fees) return fees.fail.status === 401 ? fees.fail : fail("unavailable");
  if (!isRecord(fees.data)) return fail("unavailable");
  return ok({
    config: conf,
    students: mine.students,
    student_id: id,
    fees: covers ? coverFees(fees.data as Record<string, unknown>) : fees.data,
    profile: "data" in profile && isRecord(profile.data) ? profile.data : null,
    card: "data" in card && isRecord(card.data) ? card.data : null,
    helplines: "data" in help && Array.isArray(help.data) ? help.data : null,
    exams: "data" in exams && Array.isArray(exams.data) ? exams.data : null,
  });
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

// The student's photo, from the private bucket, read with the student's own token (Storage checks
// student_photos_read again). The path comes from the database, never from the request.
async function photo(e: Env, token: string, studentId: string): Promise<Response> {
  const p = await userData(e, token, "app_photo_path", { p_student_id: studentId });
  if ("fail" in p) return p.fail;
  const path = p.data;
  if (typeof path !== "string" || !/^[0-9a-f-]{36}\/[0-9a-f-]{36}\.jpg$/.test(path)) return fail("not_found");
  const res = await fetch(`${e.supabaseUrl}/storage/v1/object/authenticated/student-photos/${path}`, {
    headers: { apikey: e.anonKey, Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(15000),
  });
  if (res.status === 400 || res.status === 404) {
    await res.body?.cancel();
    return fail("not_found");
  }
  if (!res.ok) {
    await res.body?.cancel();
    console.error("photo", res.status);
    return fail("unavailable");
  }
  const bytes = await res.arrayBuffer();
  if (bytes.byteLength > 512 * 1024) return fail("unavailable");
  return new Response(bytes, {
    headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, no-store" },
  });
}

// Whether an answer may change once EPS is asked about payments left open.
function mayBeOpen(part: string, data: unknown): boolean {
  if (part === "fees") return (data as { online?: { gateway?: unknown } } | null)?.online?.gateway === "eps";
  return part === "payments" && Array.isArray(data) && data.some((p) => p?.status === "started");
}

async function idRoutes(e: Env, req: Request, route: NonNullable<ReturnType<typeof idRoute>>): Promise<Response> {
  const token = bearer(req.headers.get("Authorization"));
  if (!token) return fail("unauthorized");
  if (route.kind === "payment") {
    if (req.method !== "GET") return fail("method_not_allowed");
    let r = await userData(e, token, "app_payment", { p_tran_id: route.tranId });
    if ("fail" in r) return r.fail;
    const p = r.data as { status?: unknown; student_id?: unknown } | null;
    if (p?.status === "started" && typeof p.student_id === "string" && (await epsCheckDue(e, { p_student_id: p.student_id }))) {
      r = await userData(e, token, "app_payment", { p_tran_id: route.tranId });
      if ("fail" in r) return r.fail;
    }
    return r.data ? ok({ payment: r.data }) : fail("not_found");
  }
  if (route.part === "pay") {
    if (req.method !== "POST") return fail("method_not_allowed");
    const text = await req.text();
    const body = text.length <= 4096 ? readJson(text) : null;
    return body ? await pay(e, token, route.studentId, body) : fail("invalid_request");
  }
  if (req.method !== "GET") return fail("method_not_allowed");
  if (route.part === "photo") return await photo(e, token, route.studentId);
  const fn = {
    fees: "app_fees",
    receipts: "app_receipts",
    payments: "app_payments",
    profile: "app_profile",
    "id-card": "app_id_card",
    statement: "app_statement",
    exams: "app_exams",
    "exam-card": "app_exam_card",
  }[route.part];
  if (route.part === "exam-card") {
    const exam = readExam(new URL(req.url).searchParams.get("exam"));
    if (!exam) return fail("invalid_request");
    const card = await userData(e, token, fn, { p_student_id: route.studentId, p_exam_id: exam });
    if ("fail" in card) return card.fail;
    return isRecord(card.data) ? ok({ card: card.data }) : fail("unavailable");
  }
  let r = await userData(e, token, fn, { p_student_id: route.studentId });
  if ("fail" in r) return r.fail;
  // Theirs (the database answered): a payment they left open at EPS may have been paid.
  if (mayBeOpen(route.part, r.data) && (await epsCheckDue(e, { p_student_id: route.studentId }))) {
    r = await userData(e, token, fn, { p_student_id: route.studentId });
    if ("fail" in r) return r.fail;
  }
  const isObject = r.data !== null && typeof r.data === "object" && !Array.isArray(r.data);
  if (route.part === "fees" || route.part === "statement") {
    if (!isRecord(r.data)) return fail("unavailable");
    const all = r.data as Record<string, unknown>;
    return ok(!req.headers.has(COVERS) ? all : route.part === "fees" ? coverFees(all) : coverStatement(all));
  }
  if (route.part === "profile") return isObject ? ok({ profile: r.data }) : fail("unavailable");
  if (route.part === "id-card") return isObject ? ok({ card: r.data }) : fail("unavailable");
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
      const c = await config(e);
      return c ? ok(c) : fail("unavailable");
    }
    if (route === "/v1/institution") {
      if (method !== "GET") return fail("method_not_allowed");
      // Public, as on the receipt check page: the name, address and logo for the app.
      const p = await rpc<Record<string, unknown>>(e, "institution_profile", {});
      return p.data && typeof p.data === "object" ? ok({ institution: p.data }) : fail("unavailable");
    }
    if (route === "/v1/me") {
      if (method !== "GET") return fail("method_not_allowed");
      const token = bearer(req.headers.get("Authorization"));
      return token ? await me(e, token) : fail("unauthorized");
    }
    if (route === "/v1/home") {
      if (method !== "GET") return fail("method_not_allowed");
      const token = bearer(req.headers.get("Authorization"));
      return token ? await home(e, token, new URL(req.url).searchParams.get("student"), req.headers.has(COVERS)) : fail("unauthorized");
    }
    if (route === "/v1/helplines") {
      if (method !== "GET") return fail("method_not_allowed");
      const token = bearer(req.headers.get("Authorization"));
      if (!token) return fail("unauthorized");
      const r = await userData(e, token, "app_helplines", {});
      if ("fail" in r) return r.fail;
      return Array.isArray(r.data) ? ok({ helplines: r.data }) : fail("unavailable");
    }
    if (route === "/v1/learn/wake") {
      // The website has news of the LMS for these phones. They then ask the website, which knows whose they are.
      if (method !== "POST") return fail("method_not_allowed");
      const text = await req.text();
      const phones = text.length <= 500_000 ? phonesOf(readJson(text)) : null;
      if (!phones) return fail("invalid_request");
      const firebase = readAccount(Deno.env.get("FIREBASE_SERVICE_ACCOUNT"));
      return ok({ gone: firebase && phones.length ? (await push(firebase, phones, "learn")).gone : [] });
    }
    if (route.startsWith("/v1/attendance/")) return await attendance(e, req, route.slice("/v1/attendance/".length));
    if (route === "/v1/auth/logout") {
      if (method !== "POST") return fail("method_not_allowed");
      const token = bearer(req.headers.get("Authorization"));
      // This phone or browser only: the others they are signed in on stay as they are.
      if (token) await auth(e, "logout?scope=local", {}, token);
      return ok({});
    }
    if (route === "/v1/auth/password/change") {
      if (method !== "POST") return fail("method_not_allowed");
      const token = bearer(req.headers.get("Authorization"));
      if (!token) return fail("unauthorized");
      const text = await req.text();
      const body = text.length <= 4096 ? readJson(text) : null;
      return body ? await passwordChange(e, req, token, body) : fail("invalid_request");
    }
    if (
      route === "/v1/auth/otp/request" || route === "/v1/auth/otp/verify" || route === "/v1/auth/refresh" ||
      route === "/v1/auth/password/login"
    ) {
      if (method !== "POST") return fail("method_not_allowed");
      const text = await req.text();
      if (text.length > 4096) return fail("invalid_request");
      const body = readJson(text);
      if (!body) return fail("invalid_request");
      if (route === "/v1/auth/otp/request") return await otpRequest(e, req, body);
      if (route === "/v1/auth/otp/verify") return await otpVerify(e, body);
      if (route === "/v1/auth/password/login") return await passwordLogin(e, req, body);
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
