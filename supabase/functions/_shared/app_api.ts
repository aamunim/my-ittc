// The student app's API (app-api): what the function and its tests share. Pure functions here
// are unit tested (app_api_test.ts).
//
// The app only ever talks to this API, never to the database or to Supabase Auth itself. The API
// is versioned in its path (/v1/...), answers JSON, and reports errors as
// { "error": { "code": "...", "message": "<Bangla, for the screen>" } } with a fitting status.

export const API_VERSION = 1;

// Errors the app may see, with what to show the student.
export const ERRORS: Record<string, { status: number; message: string }> = {
  invalid_request: { status: 400, message: "অনুরোধটা ঠিক নেই। অ্যাপটা হালনাগাদ করুন।" },
  invalid_phone: { status: 400, message: "বাংলাদেশি মোবাইল নম্বর দিন, যেমন 01XXXXXXXXX।" },
  invalid_code: { status: 400, message: "কোডটা ঠিক নেই বা মেয়াদ শেষ। আবার কোড চান।" },
  too_many_requests: { status: 429, message: "অনেকবার চেষ্টা হয়েছে। একটু পরে আবার চেষ্টা করুন।" },
  not_registered: { status: 403, message: "এই নম্বরে কোনো ছাত্র পাওয়া যায়নি। অফিসে যে নম্বর দিয়েছেন সেটা দিন।" },
  unauthorized: { status: 401, message: "আবার লগইন করুন।" },
  not_found: { status: 404, message: "পাওয়া যায়নি।" },
  method_not_allowed: { status: 405, message: "অনুরোধটা ঠিক নেই।" },
  unavailable: { status: 503, message: "সার্ভারে সমস্যা হচ্ছে। একটু পরে আবার চেষ্টা করুন।" },
  otp_login_off: { status: 409, message: "SMS কোডে লগইন এখন বন্ধ। রোল নম্বর আর পাসওয়ার্ড দিয়ে লগইন করুন।" },
  // Roll number and password.
  password_login_off: { status: 409, message: "পাসওয়ার্ড দিয়ে লগইন এখন বন্ধ। SMS কোডে লগইন করুন।" },
  invalid_login: { status: 400, message: "রোল নম্বর বা পাসওয়ার্ড ঠিক নেই।" },
  account_locked: { status: 429, message: "অনেকবার ভুল পাসওয়ার্ড দেওয়া হয়েছে। কিছুক্ষণ পরে আবার চেষ্টা করুন।" },
  wrong_password: { status: 400, message: "এখনকার পাসওয়ার্ডটা ঠিক নেই।" },
  weak_password: { status: 400, message: "পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে, আর রোল নম্বর পাসওয়ার্ড হতে পারবে না।" },
  same_password: { status: 400, message: "নতুন পাসওয়ার্ড আগেরটা থেকে আলাদা হতে হবে।" },
  password_change_required: { status: 403, message: "আগে নিজের একটা নতুন পাসওয়ার্ড বানান।" },
  // The principal's staff attendance.
  invalid_principal_login: { status: 400, message: "মোবাইল নম্বর, ইমেইল বা পাসওয়ার্ড ঠিক নেই।" },
  not_principal: { status: 403, message: "হাজিরা শুধু প্রিন্সিপাল দেখতে পারেন।" },
  invalid_day: { status: 400, message: "তারিখটা ঠিক নেই।" },
  invalid_time: { status: 400, message: "সময়টা ঠিক নেই। শেষের সময় শুরুর পরে হতে হবে।" },
  invalid_name: { status: 400, message: "নাম লিখুন।" },
  reason_needed: { status: 400, message: "কারণ লিখুন।" },
  push_off: { status: 409, message: "সাথে সাথে খবর পাঠানো এখনো চালু হয়নি।" },
  time_ahead: { status: 400, message: "এই সময়টা এখনো আসেনি।" },
  no_working_day: { status: 409, message: "এই দিনগুলোতে অফিস বন্ধ।" },
  device_no_taken: { status: 409, message: "ডিভাইসের এই নম্বর আরেকজনের।" },
  phone_needed: { status: 409, message: "আগে তাঁর মোবাইল নম্বর লিখুন।" },
  phone_taken: { status: 409, message: "এই মোবাইল নম্বরে আরেকজনের লগইন আছে।" },
  already_asked: { status: 409, message: "এই দিনগুলোর ছুটি আগেই চাওয়া হয়েছে।" },
  web_unknown: { status: 400, message: "ওয়েবসাইটের স্টাফ লগইনে এই ইমেইল নেই। আগে অ্যাডমিন প্যানেলের স্টাফ পাতায় বানান।" },
  web_taken: { status: 409, message: "এই ইমেইল আরেকজনের সাথে জোড়া আছে।" },
  until_needed: { status: 400, message: "কখন ফিরবেন, বলুন।" },
  until_passed: { status: 400, message: "ফেরার সময়টা এখনকার পরে হতে হবে।" },
  out_late: { status: 409, message: "যে সময় বলেছিলেন তা পেরিয়ে গেছে। ফিরে এসে দেরির কারণ লিখুন।" },
  already_answered: { status: 409, message: "এর উত্তর আগেই দেওয়া হয়েছে।" },
  title_needed: { status: 400, message: "কাজটা কী, লিখুন।" },
  task_sent: { status: 409, message: "কাজটা আগেই পাঠানো হয়েছে।" },
  not_ticked: { status: 409, message: "আগে সবগুলোতে টিক দিন।" },
  photo_needed: { status: 409, message: "একটা ছবি যোগ করুন।" },
  photos_full: { status: 409, message: "একটা কাজে ৫টার বেশি ছবি দেওয়া যাবে না।" },
  too_large: { status: 413, message: "ফাইলটা অনেক বড়।" },
  voice_off: { status: 409, message: "মুখের কথা লেখা এখনো চালু হয়নি।" },
  time_asked: { status: 409, message: "সময় আগেই চাওয়া হয়েছে।" },
  week_over: { status: 409, message: "সাপ্তাহিক কাজ পরের বারের আগেই শেষ করতে হয়।" },
  voice_busy: { status: 503, message: "এখন অনেক চাপ। এক মিনিট পরে আবার চেষ্টা করুন।" },
  nothing_said: { status: 409, message: "এখনো কিছু লেখা হয়নি।" },
  already_given: { status: 409, message: "এই কাজগুলো আগেই দেওয়া হয়েছে।" },
  ai_off: { status: 409, message: "কথা থেকে কাজ বানানো এখনো চালু হয়নি।" },
  ask_off: { status: 409, message: "প্রশ্নের উত্তর দেওয়া এখনো চালু হয়নি।" },
  ask_failed: { status: 502, message: "এর উত্তর পাওয়া যায়নি। অন্যভাবে জিজ্ঞেস করে দেখুন।" },
  ai_busy: { status: 503, message: "এখন অনেক চাপ। এক মিনিট পরে আবার চেষ্টা করুন।" },
  ai_failed: { status: 502, message: "এই কথা থেকে কাজ বানানো যায়নি। আবার চেষ্টা করুন।" },
  asks_closed: { status: 409, message: "অ্যাপে ছুটি চাওয়া এখন বন্ধ।" },
  // Paying.
  online_disabled: { status: 409, message: "অনলাইনে টাকা দেওয়া এখন বন্ধ আছে। অফিসে টাকা দিন।" },
  invalid_amount: { status: 400, message: "টাকার অঙ্কটা ঠিক নেই।" },
  amount_exceeds_due: { status: 409, message: "বাকির চেয়ে বেশি টাকা দেওয়া যাবে না।" },
  installment_not_due: { status: 409, message: "এই কিস্তিতে এখন কিছু বাকি নেই।" },
  partial_not_allowed: { status: 409, message: "পুরো কিস্তির টাকা বা পুরো বাকি একসাথে দিতে হবে।" },
  amount_too_small: { status: 409, message: "অনলাইনে কমপক্ষে ১০ টাকা দিতে হবে।" },
  amount_too_large: { status: 409, message: "একবারে ৫,০০,০০০ টাকার বেশি দেওয়া যাবে না।" },
  too_many_attempts: { status: 429, message: "অনেকবার চেষ্টা হয়েছে। এক ঘণ্টা পরে আবার চেষ্টা করুন।" },
  gateway_error: { status: 502, message: "পেমেন্টের পাতা খোলা যায়নি। একটু পরে আবার চেষ্টা করুন।" },
  failed: { status: 500, message: "কিছু একটা ভুল হয়েছে। একটু পরে আবার চেষ্টা করুন।" },
};

const HEADERS = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" };

export function ok(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: HEADERS });
}

export function fail(code: string, extra?: Record<string, unknown>): Response {
  const e = ERRORS[code] ?? ERRORS.failed;
  const headers: Record<string, string> = { ...HEADERS };
  if (typeof extra?.retry_after === "number") headers["Retry-After"] = String(extra.retry_after);
  return new Response(JSON.stringify({ error: { code: ERRORS[code] ? code : "failed", message: e.message, ...extra } }), {
    status: e.status,
    headers,
  });
}

// The path after the function's name: "/functions/v1/app-api/v1/me" -> "/v1/me".
export function routeOf(pathname: string): string {
  const at = pathname.indexOf("/app-api");
  const rest = at < 0 ? pathname : pathname.slice(at + "/app-api".length);
  return ("/" + rest.replace(/^\/+/, "")).replace(/\/+$/, "") || "/";
}

const bnDigits = (s: string) => s.replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d)));

// A Bangladeshi mobile number as the office keeps it (01XXXXXXXXX), or null. Same rule as the
// database's normalize_bd_phone().
export function normalizePhone(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const d = bnDigits(raw).replace(/[^0-9]/g, "");
  return /^(88)?01[3-9][0-9]{8}$/.test(d) ? `0${d.slice(-10)}` : null;
}

// As Supabase Auth wants it.
export const e164 = (phone: string) => `+88${phone}`;

// A sign-in code: six digits (Bangla digits are fine).
export function readCode(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const c = bnDigits(raw).replace(/\s/g, "");
  return /^[0-9]{6}$/.test(c) ? c : null;
}

// A roll number as typed: the student_code, any case, Bangla digits fine. Upper-cased.
export function readRoll(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const c = bnDigits(raw).trim().toUpperCase();
  return /^[A-Z0-9][A-Z0-9._/-]{0,39}$/.test(c) ? c : null;
}

// Supabase Auth hashes at most 72 bytes of a password.
const bytes = (s: string) => new TextEncoder().encode(s).length;

// A password as typed, for checking. Not trimmed: spaces are part of it.
export function readPassword(raw: unknown): string | null {
  return typeof raw === "string" && raw.length > 0 && bytes(raw) <= 72 ? raw : null;
}

// What is wrong with a new password, as an error code, or null: 8 to 72 bytes, not the roll
// number, not the current password.
export function newPasswordProblem(next: unknown, roll: string, current: string | null): string | null {
  if (typeof next !== "string" || next.length < 8 || bytes(next) > 72) return "weak_password";
  const flat = bnDigits(next).trim().toUpperCase();
  if (flat === roll.toUpperCase() || /^(.)\1*$/.test(next)) return "weak_password";
  if (current !== null && next === current) return "same_password";
  return null;
}

// retry_after=<seconds> from a database exception's detail, or the fallback.
export function retryAfter(detail: string | undefined, fallback: number): number {
  const m = /retry_after=(\d{1,6})/.exec(detail ?? "");
  return m ? Math.max(1, Number(m[1])) : fallback;
}

export function readJson(text: string): Record<string, unknown> | null {
  try {
    const v = JSON.parse(text);
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

// Routes with an id in them:
//   /v1/students/<uuid>/<part>  and  /v1/payments/<tran_id>
export const STUDENT_PARTS = ["fees", "receipts", "payments", "pay", "profile", "photo", "id-card", "statement", "exams", "exam-card"] as const;
export type StudentPart = typeof STUDENT_PARTS[number];
export type IdRoute =
  | { kind: "student"; studentId: string; part: StudentPart }
  | { kind: "payment"; tranId: string };

export function idRoute(route: string): IdRoute | null {
  const s = /^\/v1\/students\/([^/]+)\/([a-z-]+)$/.exec(route);
  if (s) {
    const id = s[1].toLowerCase();
    const part = STUDENT_PARTS.find((p) => p === s[2]);
    return part && UUID.test(id) ? { kind: "student", studentId: id, part } : null;
  }
  const p = /^\/v1\/payments\/([A-Za-z0-9]{8,40})$/.exec(route);
  return p ? { kind: "payment", tranId: p[1] } : null;
}

// The exam of /exam-card?exam=<uuid>.
export function readExam(raw: string | null): string | null {
  const id = raw?.toLowerCase() ?? "";
  return UUID.test(id) ? id : null;
}

// Whose fees /v1/home answers with: the one asked for if they are among the signed-in person's
// students, else the only one, else none (the app asks which).
export function pickStudent(students: { id?: unknown }[], wanted: string | null): string | null {
  const ids = students.map((s) => s.id).filter((id): id is string => typeof id === "string");
  const asked = ids.find((id) => id === wanted?.toLowerCase());
  return asked ?? (ids.length === 1 ? ids[0] : null);
}

// What to pay: { amount, installment_id? }. Taka with at most two decimals.
export function readPay(body: Record<string, unknown>): { amount: number; installmentId: string | null } | null {
  const amount = typeof body.amount === "number" ? body.amount : NaN;
  const inst = body.installment_id ?? null;
  if (!Number.isFinite(amount) || amount <= 0 || amount > 10_000_000) return null;
  // Whole paisa only. 1.1 * 100 is 110.00000000000001 in floating point, so compare loosely.
  if (Math.abs(Math.round(amount * 100) - amount * 100) > 1e-6) return null;
  if (inst !== null && (typeof inst !== "string" || !UUID.test(inst.toLowerCase()))) return null;
  return { amount, installmentId: inst === null ? null : (inst as string).toLowerCase() };
}

// The exception name a database function raised (PostgREST puts it in message), or null.
export function dbError(data: unknown): string | null {
  const m = data && typeof data === "object" ? (data as Record<string, unknown>).message : null;
  return typeof m === "string" && /^[a-z_]{3,40}$/.test(m) ? m : null;
}

export function bearer(header: string | null): string | null {
  const m = /^Bearer\s+([A-Za-z0-9._-]{20,4096})$/.exec(header ?? "");
  return m ? m[1] : null;
}

export type Session = { access_token: string; refresh_token: string; expires_in: number; expires_at: number; token_type: "bearer" };

// Supabase Auth's session answer, as the app gets it (nothing else from Auth goes to the app).
export function toSession(raw: unknown, nowSeconds: number): Session | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const access = typeof r.access_token === "string" ? r.access_token : "";
  const refresh = typeof r.refresh_token === "string" ? r.refresh_token : "";
  const expiresIn = typeof r.expires_in === "number" && r.expires_in > 0 ? Math.floor(r.expires_in) : 3600;
  if (!access || !refresh) return null;
  const expiresAt = typeof r.expires_at === "number" ? Math.floor(r.expires_at) : nowSeconds + expiresIn;
  return { access_token: access, refresh_token: refresh, expires_in: expiresIn, expires_at: expiresAt, token_type: "bearer" };
}

// Supabase Auth gave no session. Only its own no ends a sign-in: when it is busy or down, the app
// must keep the session it has and try again.
export const refused = (status: number, no: string): string => (status === 429 || status >= 500 ? "unavailable" : no);

// The caller's IP, hashed: the rate limit needs to tell callers apart, not to know who they are.
export async function ipHash(forwardedFor: string | null): Promise<string | null> {
  const ip = (forwardedFor ?? "").split(",")[0].trim();
  if (!ip || ip.length > 64) return null;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`my-ittc-app:${ip}`));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// --- Supabase Auth's Send SMS hook (auth-sms-hook) -------------------------------------------

// Standard Webhooks, as Supabase Auth signs its hooks: the secret is "v1,whsec_<base64>", the
// signature header a space-separated list of "v1,<base64 HMAC-SHA256 of id.timestamp.body>".
// At most 5 minutes old.
export async function hookSigned(
  secret: string,
  id: string,
  timestamp: string,
  body: string,
  signatures: string,
  nowSeconds: number,
): Promise<boolean> {
  const b64 = secret.replace(/^v1,/, "").replace(/^whsec_/, "");
  if (!b64 || !id || !/^\d{9,12}$/.test(timestamp)) return false;
  if (Math.abs(nowSeconds - Number(timestamp)) > 300) return false;
  let keyBytes: Uint8Array<ArrayBuffer>;
  try {
    keyBytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  } catch {
    return false;
  }
  const key = await crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${id}.${timestamp}.${body}`)));
  const expected = btoa(String.fromCharCode(...mac));
  return signatures.split(" ").some((s) => {
    const got = s.startsWith("v1,") ? s.slice(3) : "";
    if (got.length !== expected.length) return false;
    let diff = 0;
    for (let i = 0; i < got.length; i++) diff |= got.charCodeAt(i) ^ expected.charCodeAt(i);
    return diff === 0;
  });
}

// The hook's payload: whom to send which code.
export function readHook(raw: Record<string, unknown> | null): { phone: string; otp: string } | null {
  const user = (raw?.user ?? {}) as Record<string, unknown>;
  const sms = (raw?.sms ?? {}) as Record<string, unknown>;
  const phone = normalizePhone(user.phone);
  const otp = typeof sms.otp === "string" && /^[0-9]{4,10}$/.test(sms.otp) ? sms.otp : null;
  return phone && otp ? { phone, otp } : null;
}

export const otpMessage = (otp: string) => `MY ITTC লগইন কোড: ${otp}। কাউকে বলবেন না। ৫ মিনিট পর্যন্ত চলবে।`;

// The fee amounts are covered (Settings → The students' app). An app that knows how says so with this header,
// and is not even sent what it must not show; to any other the answer stays as it always was.
export const COVERS = "x-covers-fees";

const list = (v: unknown) => (Array.isArray(v) ? v as Record<string, unknown>[] : []);

/** The fees without a total: of the instalments only which are paid, and to pay only the one(s) due by today, or the next. */
export function coverFees(fees: Record<string, unknown>): Record<string, unknown> {
  if (fees.hide_fees !== true) return fees;
  const today = String(fees.today ?? "");
  // The earliest first, as the database gives them: these are always the first ones, which pay_start takes together.
  const now = list(fees.due_now).filter((d, i) => i === 0 || (typeof d.due_on === "string" && d.due_on <= today));
  const payable = Number((fees.totals as { payable?: unknown } | null)?.payable ?? 0);
  const sum = Math.round(now.reduce((n, d) => n + Number(d.due), 0) * 100) / 100;
  return {
    ...fees,
    totals: { payable: Math.min(sum, payable) },
    installments: list(fees.installments).map((i) => ({ id: i.id, label: i.label, due_on: i.due_on, status: i.status })),
    due_now: now,
  };
}

/** The statement without a total: what was paid and given back, and nothing of what was charged. */
export function coverStatement(statement: Record<string, unknown>): Record<string, unknown> {
  if (statement.hide_fees !== true) return statement;
  return {
    hide_fees: true,
    totals: null,
    lines: list(statement.lines).filter((l) => l.kind === "payment" || l.kind === "refund").map(({ balance: _, ...l }) => l),
  };
}
