import { assertEquals } from "jsr:@std/assert@1";
import {
  finishPayment,
  postedStatus,
  queryToTries,
  readBase,
  readStartRequest,
  sessionForm,
  sessionResult,
  toConfig,
  validationToFinish,
} from "./sslcommerz.ts";

const base = readBase((k) => ({ SUPABASE_URL: "https://abc.supabase.co/", SUPABASE_SERVICE_ROLE_KEY: "x" })[k])!;
const db = { store_id: "teststore", store_password: "testpass", live: false, site_url: "https://panel.example.com/", enabled: true };
const config = toConfig(base, db)!;
const TRAN = "ITTC0123456789ABCDEF0123";
const TOKEN = "0123456789abcdef0123456789abcdef";

Deno.test("config from the database needs every value and an https site", () => {
  assertEquals(config.live, false);
  assertEquals(config.siteUrl, "https://panel.example.com");
  assertEquals(config.supabaseUrl, "https://abc.supabase.co");
  assertEquals(toConfig(base, { ...db, store_password: "" }), null);
  assertEquals(toConfig(base, { ...db, site_url: "http://x" }), null);
  assertEquals(toConfig(base, null), null);
  assertEquals(toConfig(base, { ...db, live: true })?.live, true);
  assertEquals(toConfig(base, { ...db, enabled: false })?.enabled, false);
  assertEquals(readBase(() => undefined), null);
});

Deno.test("start request is checked", () => {
  assertEquals(readStartRequest({ token: TOKEN, amount: 3000 }), { token: TOKEN, amount: 3000, installmentId: null });
  assertEquals(readStartRequest({ token: TOKEN, amount: 10.5, installment_id: "0b0e4a52-6f1d-4a7e-9a59-2b8d1c3e4f50" })?.amount, 10.5);
  for (const amount of [10.03, 10.12, 19999.99]) assertEquals(readStartRequest({ token: TOKEN, amount })?.amount, amount);
  assertEquals(readStartRequest({ token: TOKEN, amount: 10.555 }), null);
  assertEquals(readStartRequest({ token: TOKEN, amount: -1 }), null);
  assertEquals(readStartRequest({ token: "nope", amount: 1 }), null);
  assertEquals(readStartRequest({ token: TOKEN, amount: 1, installment_id: "x" }), null);
  assertEquals(readStartRequest(null), null);
});

Deno.test("session form", () => {
  const f = sessionForm(config, { tran_id: TRAN, amount: "3000", full_name: "Test Student", phone: null, student_code: "T-1" }, TOKEN);
  assertEquals(f.get("total_amount"), "3000.00");
  assertEquals(f.get("currency"), "BDT");
  assertEquals(f.get("success_url"), `https://abc.supabase.co/functions/v1/sslcommerz-callback?r=1&t=${TOKEN}`);
  assertEquals(f.get("ipn_url"), "https://abc.supabase.co/functions/v1/sslcommerz-callback");
  assertEquals(f.get("cus_email"), "noreply@panel.example.com");
  assertEquals(f.get("cus_phone"), "N/A");
  // With the student paying the gateway charge, SSLCommerz takes the total.
  const g = sessionForm(config, { tran_id: TRAN, amount: "1000", total: "1021", full_name: "T", phone: null, student_code: "T-1" }, TOKEN);
  assertEquals(g.get("total_amount"), "1021.00");
});

Deno.test("session result only trusts an sslcommerz page", () => {
  assertEquals(sessionResult({ status: "SUCCESS", GatewayPageURL: "https://sandbox.sslcommerz.com/EasyCheckOut/abc" }), {
    url: "https://sandbox.sslcommerz.com/EasyCheckOut/abc",
  });
  assertEquals(sessionResult({ status: "SUCCESS", GatewayPageURL: "https://evil.example.com/sslcommerz.com/" }), { error: "no gateway page" });
  assertEquals(sessionResult({ status: "FAILED", failedreason: "Store Credential Error" }), { error: "Store Credential Error" });
  assertEquals(sessionResult(null), { error: "no gateway page" });
});

Deno.test("validation answer", () => {
  const paid = validationToFinish(TRAN, {
    status: "VALID", tran_id: TRAN, val_id: "v1", amount: "3000.00", currency: "BDT",
    currency_type: "BDT", currency_amount: "3000.00", card_type: "BKASH-BKash", bank_tran_id: "B1", risk_level: "0",
  })!;
  assertEquals(paid.p_status, "paid");
  assertEquals(paid.p_amount, 3000);
  assertEquals(paid.p_currency, "BDT");
  assertEquals(paid.p_risk_level, 0);
  assertEquals(paid.p_note, undefined);
  assertEquals(validationToFinish(TRAN, { status: "VALIDATED", tran_id: TRAN, val_id: "v", amount: "1", currency: "BDT", risk_level: "1" })?.p_note !== undefined, true);
  // Someone else's val_id, or an invalid one, never pays this attempt.
  assertEquals(validationToFinish(TRAN, { status: "VALID", tran_id: "ITTCOTHER", amount: "3000" })?.p_status, "failed");
  assertEquals(validationToFinish(TRAN, { status: "INVALID_TRANSACTION" })?.p_status, "failed");
  // No word about the payment is not a no: the money may have been taken.
  assertEquals(validationToFinish(TRAN, null), null);
  assertEquals(validationToFinish(TRAN, { APIConnect: "FAILED" }), null);
});

Deno.test("posted statuses without a val_id", () => {
  assertEquals(postedStatus("CANCELLED"), "cancelled");
  assertEquals(postedStatus("FAILED"), "failed");
  assertEquals(postedStatus("VALID"), null);
  assertEquals(postedStatus(""), null);
});

Deno.test("transaction query: which tries are paid", () => {
  const q = (...element: unknown[]) => queryToTries({ APIConnect: "DONE", no_of_trans_found: element.length, element });
  assertEquals(q({ status: "FAILED", val_id: "" }, { status: "VALID", val_id: "v1" }, { status: "VALIDATED", val_id: "v1" }), { valIds: ["v1"], ended: null });
  // Ended only when every try has.
  assertEquals(q({ status: "FAILED" }, { status: "CANCELLED" }), { valIds: [], ended: "failed" });
  assertEquals(q({ status: "CANCELLED" }), { valIds: [], ended: "cancelled" });
  assertEquals(q({ status: "FAILED" }, { status: "PENDING" }), { valIds: [], ended: null });
  assertEquals(q({ status: "VALID" }), { valIds: [], ended: null });
  assertEquals(q(), { valIds: [], ended: null });
  // Not an answer about the payment.
  assertEquals(queryToTries({ APIConnect: "INVALID_REQUEST" }), null);
  assertEquals(queryToTries(null), null);
});

Deno.test("another amount is kept for staff", async () => {
  const real = globalThis.fetch;
  const calls: { fn: string; body: Record<string, unknown> }[] = [];
  let mismatchWorks = true;
  let first = "amount_mismatch";
  globalThis.fetch = ((url: string, init: RequestInit) => {
    const fn = String(url).split("/").pop()!;
    calls.push({ fn, body: JSON.parse(String(init.body)) });
    if (fn === "online_payment_finish" && first) return Promise.resolve(Response.json({ message: first }, { status: 400 }));
    return Promise.resolve(Response.json(null, { status: fn === "online_payment_mismatch" && !mismatchWorks ? 500 : 200 }));
  }) as typeof fetch;
  const finish = { p_tran_id: TRAN, p_status: "paid" as const, p_amount: 5, p_currency: "BDT", p_val_id: "v1" };
  try {
    assertEquals(await finishPayment(config, finish), { ok: true, mismatch: true });
    assertEquals(calls[1], { fn: "online_payment_mismatch", body: { p_tran_id: TRAN, p_amount: 5, p_currency: "BDT", p_ref: "v1", p_card_type: null, p_bank_tran_id: null } });
    mismatchWorks = false; // not kept: the gateway must tell us again
    assertEquals(await finishPayment(config, finish), { ok: false, mismatch: true });
    first = "payment_not_found";
    assertEquals(await finishPayment(config, finish), { ok: true, mismatch: false });
    first = "http_500";
    assertEquals(await finishPayment(config, finish), { ok: false, mismatch: false });
    first = "";
    assertEquals(await finishPayment(config, finish), { ok: true, mismatch: false });
  } finally {
    globalThis.fetch = real;
  }
});
