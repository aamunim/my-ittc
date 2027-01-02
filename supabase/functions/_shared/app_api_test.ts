import { assert, assertEquals } from "jsr:@std/assert@1";
import {
  bearer,
  coverFees,
  coverStatement,
  dbError,
  e164,
  ERRORS,
  fail,
  hookSigned,
  idRoute,
  ipHash,
  newPasswordProblem,
  normalizePhone,
  pickStudent,
  readCode,
  readHook,
  readJson,
  readPassword,
  readPay,
  readExam,
  readRoll,
  refused,
  retryAfter,
  routeOf,
  toSession,
} from "./app_api.ts";

Deno.test("routes after the function's name", () => {
  assertEquals(routeOf("/functions/v1/app-api/v1/me"), "/v1/me");
  assertEquals(routeOf("/app-api/v1/auth/otp/request/"), "/v1/auth/otp/request");
  assertEquals(routeOf("/functions/v1/app-api"), "/");
});

Deno.test("phones as the office keeps them", () => {
  assertEquals(normalizePhone("01711000001"), "01711000001");
  assertEquals(normalizePhone("+880 1711-000001"), "01711000001");
  assertEquals(normalizePhone("০১৭১১০০০০০১"), "01711000001");
  assertEquals(normalizePhone("01211000001"), null);
  assertEquals(normalizePhone("12345"), null);
  assertEquals(normalizePhone(5), null);
  assertEquals(e164("01711000001"), "+8801711000001");
});

Deno.test("six-digit codes, Bangla digits too", () => {
  assertEquals(readCode("123456"), "123456");
  assertEquals(readCode("১২৩ ৪৫৬"), "123456");
  assertEquals(readCode("12345"), null);
  assertEquals(readCode(123456), null);
});

Deno.test("only the session goes to the app", () => {
  const s = toSession({ access_token: "a".repeat(30), refresh_token: "r1", expires_in: 3600, user: { phone: "x" } }, 1000);
  assertEquals(s, { access_token: "a".repeat(30), refresh_token: "r1", expires_in: 3600, expires_at: 4600, token_type: "bearer" });
  assertEquals(toSession({ access_token: "a" }, 1000), null);
  assertEquals(toSession(null, 1000), null);
});

Deno.test("bearer tokens and bodies", () => {
  assertEquals(bearer(`Bearer ${"x".repeat(30)}`), "x".repeat(30));
  assertEquals(bearer("Bearer short"), null);
  assertEquals(bearer(null), null);
  assertEquals(readJson('{"phone":"1"}'), { phone: "1" });
  assertEquals(readJson("[1]"), null);
  assertEquals(readJson("nope"), null);
});

Deno.test("errors carry a code and a Bangla message", async () => {
  const r = fail("too_many_requests", { retry_after: 42 });
  assertEquals(r.status, 429);
  assertEquals(r.headers.get("Retry-After"), "42");
  const j = await r.json();
  assertEquals(j.error.code, "too_many_requests");
  assertEquals(typeof j.error.message, "string");
  assertEquals((await fail("whatever").json()).error.code, "failed");
});

Deno.test("IP is hashed, not kept", async () => {
  const h = await ipHash("203.0.113.5, 10.0.0.1");
  assertEquals(h?.length, 64);
  assertEquals(h, await ipHash("203.0.113.5"));
  assertEquals(await ipHash(null), null);
});

Deno.test("hook: Standard Webhooks signature", async () => {
  const keyBytes = new TextEncoder().encode("test-hook-key-material-0123");
  const secret = `v1,whsec_${btoa(String.fromCharCode(...keyBytes))}`;
  const body = '{"user":{"phone":"8801711000001"},"sms":{"otp":"123456"}}';
  const key = await crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`msg_1.1760000000.${body}`)));
  const sig = `v1,${btoa(String.fromCharCode(...mac))}`;
  assertEquals(await hookSigned(secret, "msg_1", "1760000000", body, sig, 1760000030), true);
  assertEquals(await hookSigned(secret, "msg_1", "1760000000", body, `v1,AAAA ${sig}`, 1760000030), true);
  assertEquals(await hookSigned(secret, "msg_2", "1760000000", body, sig, 1760000030), false);
  assertEquals(await hookSigned(secret, "msg_1", "1760000000", body + " ", sig, 1760000030), false);
  assertEquals(await hookSigned(secret, "msg_1", "1760000000", body, sig, 1760009999), false);
  assertEquals(await hookSigned("", "msg_1", "1760000000", body, sig, 1760000030), false);
  assertEquals(readHook(readJson(body)), { phone: "01711000001", otp: "123456" });
  assertEquals(readHook({ user: {}, sms: { otp: "1" } }), null);
});

Deno.test("readExam takes an id only", () => {
  assertEquals(readExam("0F8FAD5B-d9cb-469f-a165-70867728950e"), "0f8fad5b-d9cb-469f-a165-70867728950e");
  assertEquals([readExam(null), readExam(""), readExam("1 or 1")], [null, null, null]);
});

Deno.test("idRoute reads student and payment routes", () => {
  const id = "0f8fad5b-d9cb-469f-a165-70867728950e";
  assertEquals(idRoute(`/v1/students/${id}/fees`), { kind: "student", studentId: id, part: "fees" });
  assertEquals(idRoute(`/v1/students/${id.toUpperCase()}/pay`), { kind: "student", studentId: id, part: "pay" });
  for (const part of ["profile", "photo", "id-card", "statement", "exams", "exam-card"] as const) {
    assertEquals(idRoute(`/v1/students/${id}/${part}`), { kind: "student", studentId: id, part });
  }
  assertEquals(idRoute(`/v1/students/${id}/secrets`), null);
  assertEquals(idRoute(`/v1/students/${id}/id-card/x`), null);
  assertEquals(idRoute("/v1/students/not-a-uuid/fees"), null);
  assertEquals(idRoute("/v1/payments/ITTC0123456789ABCDEF0123"), { kind: "payment", tranId: "ITTC0123456789ABCDEF0123" });
  assertEquals(idRoute("/v1/payments/x';--"), null);
  assertEquals(idRoute("/v1/me"), null);
});

Deno.test("readPay takes taka with at most two decimals", () => {
  const inst = "0f8fad5b-d9cb-469f-a165-70867728950e";
  assertEquals(readPay({ amount: 1500 }), { amount: 1500, installmentId: null });
  assertEquals(readPay({ amount: 99.5, installment_id: inst }), { amount: 99.5, installmentId: inst });
  assertEquals(readPay({ amount: "1500" }), null);
  assertEquals(readPay({ amount: 0 }), null);
  assertEquals(readPay({ amount: -5 }), null);
  assertEquals(readPay({ amount: 10.005 }), null);
  assertEquals(readPay({ amount: 1.1 }), { amount: 1.1, installmentId: null });
  assertEquals(readPay({ amount: 0.29 }), { amount: 0.29, installmentId: null });
  assertEquals(readPay({ amount: 1e9 }), null);
  assertEquals(readPay({ amount: 100, installment_id: "nope" }), null);
});

Deno.test("dbError gives only a plain exception name", () => {
  assertEquals(dbError({ code: "P0002", message: "not_found" }), "not_found");
  assertEquals(dbError({ message: "JWT expired" }), null);
  assertEquals(dbError(null), null);
});

Deno.test("every payment error has a Bangla message", () => {
  for (const code of ["online_disabled", "amount_exceeds_due", "partial_not_allowed", "gateway_error", "too_many_attempts"]) {
    assert(ERRORS[code]?.message, code);
  }
});

Deno.test("roll numbers as typed", () => {
  assertEquals(readRoll(" ittc-25-0042 "), "ITTC-25-0042");
  assertEquals(readRoll("ITTC-২৫-০০৪২"), "ITTC-25-0042");
  assertEquals(readRoll("-bad"), null);
  assertEquals(readRoll("a b"), null);
  assertEquals(readRoll(42), null);
  assertEquals(readRoll("X".repeat(41)), null);
});

Deno.test("passwords: kept as typed, at most 72 bytes", () => {
  assertEquals(readPassword(" with spaces "), " with spaces ");
  assertEquals(readPassword(""), null);
  assertEquals(readPassword("x".repeat(72)), "x".repeat(72));
  assertEquals(readPassword("x".repeat(73)), null);
  assertEquals(readPassword("অ".repeat(25)), null); // 75 bytes
  assertEquals(readPassword(null), null);
});

Deno.test("a new password: long enough, not the roll number, not the old one", () => {
  assertEquals(newPasswordProblem("garden-lamp-7", "ITTC-25-0042", "office-pw-1"), null);
  assertEquals(newPasswordProblem("short1", "ITTC-25-0042", null), "weak_password");
  assertEquals(newPasswordProblem("ittc-25-0042", "ITTC-25-0042", null), "weak_password");
  assertEquals(newPasswordProblem("aaaaaaaaaa", "ITTC-25-0042", null), "weak_password");
  assertEquals(newPasswordProblem(12345678, "ITTC-25-0042", null), "weak_password");
  assertEquals(newPasswordProblem("x".repeat(73), "ITTC-25-0042", null), "weak_password");
  assertEquals(newPasswordProblem("office-pw-1", "ITTC-25-0042", "office-pw-1"), "same_password");
});

Deno.test("retry_after from a database detail", () => {
  assertEquals(retryAfter("retry_after=840", 900), 840);
  assertEquals(retryAfter(undefined, 900), 900);
  assertEquals(retryAfter("nothing", 60), 60);
});

Deno.test("every sign-in error has a Bangla message", () => {
  for (const code of ["otp_login_off", "password_login_off", "invalid_login", "account_locked", "wrong_password", "weak_password", "same_password", "password_change_required"]) {
    assert(ERRORS[code]?.message, code);
  }
});

Deno.test("the student /v1/home answers for", () => {
  const two = [{ id: "a1" }, { id: "b2" }];
  assertEquals(pickStudent(two, "B2"), "b2");
  assertEquals(pickStudent(two, "c3"), null);
  assertEquals(pickStudent(two, null), null);
  assertEquals(pickStudent([{ id: "a1" }], "c3"), "a1");
  assertEquals(pickStudent([], null), null);
});

Deno.test("only a no of Supabase Auth ends a sign-in, not a bad moment of it", () => {
  for (const status of [429, 500, 502, 503, 504]) assertEquals(refused(status, "unauthorized"), "unavailable");
  for (const status of [400, 401, 403, 404]) assertEquals(refused(status, "unauthorized"), "unauthorized");
});

Deno.test("covered fees leave without a total, and only what is to be paid now", () => {
  const inst = (id: string, due_on: string, status: string) => ({ id, label: id, due_on, charged: 3000, discounted: 0, paid: 0, balance: 3000, status });
  const due = (id: string, due_on: string, sum = 3000) => ({ id, label: id, due_on, due: sum });
  const fees = {
    hide_fees: true,
    today: "2027-02-05",
    totals: { charged: 12000, discounted: 500, paid: 2000, balance: 10000, payable: 10000 },
    installments: [inst("a", "2027-01-05", "overdue"), inst("b", "2027-02-05", "due"), inst("c", "2027-03-05", "due"), inst("d", "2027-04-05", "due")],
    due_now: [due("a", "2027-01-05", 1000), due("b", "2027-02-05"), due("c", "2027-03-05"), due("d", "2027-04-05")],
    late_fees: [],
  };
  const covered = coverFees(fees);
  assertEquals(covered.totals, { payable: 4000 });
  assertEquals((covered.due_now as { id: string }[]).map((d) => d.id), ["a", "b"]);
  assertEquals((covered.installments as unknown[])[2], { id: "c", label: "c", due_on: "2027-03-05", status: "due" });
  // Nothing due yet: the next one alone.
  const next = coverFees({ ...fees, today: "2027-01-01" });
  assertEquals([next.totals, (next.due_now as unknown[]).length], [{ payable: 1000 }, 1]);
  // All paid, and never more than the whole.
  assertEquals(coverFees({ ...fees, due_now: [], totals: { payable: 0 } }).totals, { payable: 0 });
  assertEquals(coverFees({ ...fees, totals: { payable: 3500 } }).totals, { payable: 3500 });
  // The rule off: as it always was.
  const open = { ...fees, hide_fees: false };
  assertEquals(coverFees(open), open);
});

Deno.test("a covered statement tells only what was paid", () => {
  const line = (kind: string) => ({ date: "2027-01-05", kind, debit: 0, credit: 2000, balance: 10000 });
  const s = { hide_fees: true, totals: { charged: 12000 }, lines: [line("charge"), line("discount"), line("payment"), line("late_fee"), line("refund")] };
  const covered = coverStatement(s);
  assertEquals(covered.totals, null);
  assertEquals((covered.lines as { kind: string }[]).map((l) => l.kind), ["payment", "refund"]);
  assert(!("balance" in (covered.lines as object[])[0]));
  assertEquals(coverStatement({ ...s, hide_fees: false }).lines, s.lines);
});
