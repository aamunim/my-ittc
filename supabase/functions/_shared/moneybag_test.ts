import { assertEquals } from "jsr:@std/assert@1";
import { checkoutBody, checkoutResult, parseBody, readRecheck, returnUrl, toMoneybagConfig, txnFromBody, verifyToVerdict, webhookSigned } from "./moneybag.ts";
import { readBase } from "./sslcommerz.ts";

const base = readBase((k) => ({ SUPABASE_URL: "https://abc.supabase.co/", SUPABASE_SERVICE_ROLE_KEY: "x" })[k])!;
const db = { gateway: "moneybag", moneybag_api_key: "test-key", moneybag_webhook_secret: "", moneybag_live: false, site_url: "https://panel.example.com/", enabled: true };
const config = toMoneybagConfig(base, db)!;
const TRAN = "ITTC0123456789ABCDEF0123";
const TOKEN = "ab".repeat(16);

Deno.test("config needs the key and an https site", () => {
  assertEquals(config.siteUrl, "https://panel.example.com");
  assertEquals(config.live, false);
  assertEquals(toMoneybagConfig(base, { ...db, moneybag_api_key: "" }), null);
  assertEquals(toMoneybagConfig(base, { ...db, site_url: "http://x" }), null);
  assertEquals(toMoneybagConfig(base, null), null);
  assertEquals(toMoneybagConfig(base, { ...db, moneybag_live: true })?.live, true);
});

Deno.test("checkout asks for the total, for our order, coming back to the callback", () => {
  const b = checkoutBody(config, { tran_id: TRAN, amount: 1000, total: 1021, full_name: "Test Student", phone: null, student_code: "ST-1" }, TOKEN);
  assertEquals(b.order_id, TRAN);
  assertEquals(b.order_amount, "1021.00");
  assertEquals(b.currency, "BDT");
  assertEquals(b.success_url, returnUrl(config, TOKEN, TRAN));
  assertEquals(b.fail_url, b.success_url);
  assertEquals(b.ipn_url, "https://abc.supabase.co/functions/v1/moneybag-callback");
  assertEquals((b.customer as Record<string, string>).email, "noreply@panel.example.com");
  assertEquals(String(b.success_url).length <= 255, true);
  const office = checkoutBody(config, { tran_id: TRAN, amount: 50, full_name: "T", phone: null, contact_phone: "01800000000", student_code: "ST-1" }, TOKEN);
  assertEquals((office.customer as Record<string, string>).phone, "01800000000");
});

Deno.test("only a Moneybag page is followed", () => {
  const ok = { success: true, data: { checkout_url: "https://sandbox.moneybag.com.bd/checkout/abc", session_id: "s1", expires_at: "x" } };
  assertEquals(checkoutResult(ok), { url: "https://sandbox.moneybag.com.bd/checkout/abc", sessionId: "s1" });
  assertEquals("error" in checkoutResult({ success: true, data: { checkout_url: "https://evil.example.com/moneybag.com.bd" } }), true);
  assertEquals("error" in checkoutResult({ success: true, data: { checkout_url: "http://moneybag.com.bd/x" } }), true);
  assertEquals(checkoutResult({ success: false, message: "Invalid amount" }), { error: "Invalid amount" });
  assertEquals("error" in checkoutResult(null), true);
});

const answer = (over: Record<string, unknown>) => ({
  success: true,
  data: { transaction_id: "TXN123", order_id: TRAN, verified: true, status: "SUCCESS", amount: "1021.00", currency: "BDT", payment_method: "bkash", payment_reference_id: "REF9", ...over },
});

Deno.test("paid only when verified SUCCESS for this order", () => {
  const v = verifyToVerdict(answer({}), TRAN);
  assertEquals(v.kind, "finish");
  if (v.kind === "finish") {
    assertEquals(v.finish.p_status, "paid");
    assertEquals(v.finish.p_amount, 1021);
    assertEquals(v.finish.p_currency, "BDT");
    assertEquals(v.finish.p_val_id, "TXN123");
    assertEquals(v.finish.p_card_type, "bkash");
  }
  assertEquals(verifyToVerdict(answer({ verified: false }), TRAN).kind, "pending");
  assertEquals(verifyToVerdict(answer({ status: "PENDING" }), TRAN).kind, "pending");
  assertEquals(verifyToVerdict(answer({ status: "COMPLETED" }), null).kind, "finish");
  assertEquals(verifyToVerdict(answer({}), "ITTCFFFFFFFFFFFFFFFFFFFF").kind, "ignore");
  assertEquals(verifyToVerdict(answer({ order_id: "WC-55" }), null).kind, "ignore");
  assertEquals(verifyToVerdict(answer({ transaction_id: "" }), TRAN).kind, "ignore");
  assertEquals(verifyToVerdict(null, TRAN).kind, "ignore");
  const failed = verifyToVerdict(answer({ status: "FAILED", verified: false }), TRAN);
  assertEquals(failed.kind === "finish" && failed.finish.p_status, "failed");
  const cancelled = verifyToVerdict(answer({ status: "cancelled" }), TRAN);
  assertEquals(cancelled.kind === "finish" && cancelled.finish.p_status, "cancelled");
});

Deno.test("a notification names a transaction, nothing more", () => {
  assertEquals(txnFromBody({ data: { transaction_id: "TXN1" } }), "TXN1");
  assertEquals(txnFromBody({ transaction_id: "TXN2" }), "TXN2");
  assertEquals(txnFromBody({ transaction_id: "bad id with spaces" }), null);
  assertEquals(txnFromBody(null), null);
  assertEquals(parseBody("transaction_id=TXN3&status=SUCCESS", "application/x-www-form-urlencoded"), { transaction_id: "TXN3", status: "SUCCESS" });
  assertEquals(parseBody('{"a":1}', "application/json"), { a: 1 });
  assertEquals(parseBody("not json", "application/json"), null);
});

Deno.test("webhook signature: HMAC over timestamp.body, fresh only", async () => {
  const secret = "whsec_test";
  const body = '{"data":{"transaction_id":"TXN1"}}';
  const ts = "1760000000";
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${ts}.${body}`));
  const sig = `sha256=${[...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, "0")).join("")}`;
  assertEquals(await webhookSigned(secret, ts, body, sig, 1760000010), true);
  assertEquals(await webhookSigned(secret, ts, body + " ", sig, 1760000010), false);
  assertEquals(await webhookSigned("other", ts, body, sig, 1760000010), false);
  assertEquals(await webhookSigned(secret, ts, body, sig, 1760001000), false);
  assertEquals(await webhookSigned("", ts, body, sig, 1760000010), false);
  assertEquals(await webhookSigned(secret, ts, body, "sha256=xyz", 1760000010), false);
});

Deno.test("staff ask-again body", () => {
  assertEquals(readRecheck({ recheck: TRAN }), { tranId: TRAN, txnId: null });
  assertEquals(readRecheck({ recheck: TRAN, transaction_id: " TXN9 " }), { tranId: TRAN, txnId: "TXN9" });
  assertEquals(readRecheck({ recheck: TRAN, transaction_id: "a b" }), null);
  assertEquals(readRecheck({ recheck: "x" }), null);
  assertEquals(readRecheck({ transaction_id: "TXN1" }), null);
});
