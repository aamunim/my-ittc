import { assert, assertEquals } from "jsr:@std/assert@1";
import {
  bearer,
  dbError,
  e164,
  ERRORS,
  fail,
  hookSigned,
  idRoute,
  ipHash,
  normalizePhone,
  readCode,
  readHook,
  readJson,
  readPay,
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

Deno.test("idRoute reads student and payment routes", () => {
  const id = "0f8fad5b-d9cb-469f-a165-70867728950e";
  assertEquals(idRoute(`/v1/students/${id}/fees`), { kind: "student", studentId: id, part: "fees" });
  assertEquals(idRoute(`/v1/students/${id.toUpperCase()}/pay`), { kind: "student", studentId: id, part: "pay" });
  assertEquals(idRoute(`/v1/students/${id}/secrets`), null);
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
