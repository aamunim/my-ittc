import { assertEquals } from "jsr:@std/assert@1";
import { epsApi, epsCheckDue, epsHash, epsReturnUrl, epsSettle, initBody, initResult, readReturn, statusToFinish, toEpsConfig } from "./eps.ts";
import { readBase } from "./sslcommerz.ts";

const base = readBase((k) => ({ SUPABASE_URL: "https://abc.supabase.co/", SUPABASE_SERVICE_ROLE_KEY: "x" })[k])!;
const db = {
  gateway: "eps",
  eps_merchant_id: "m-1",
  eps_store_id: "s-1",
  eps_username: "user",
  eps_password: "pass",
  eps_hash_key: "dGVzdA==",
  eps_live: false,
  site_url: "https://panel.example.com/",
  enabled: true,
};
const config = toEpsConfig(base, db)!;
const TRAN = "ITTC0123456789ABCDEF0123";
const TOKEN = "ab".repeat(16);
const REF = "20270204093015123456";
const attempt = { tran_id: TRAN, amount: 1000, total: 1021, full_name: "Test Student", phone: null, contact_phone: "01800000000", student_code: "ST-1", gateway_ref: REF };

Deno.test("config needs all five and an https site", () => {
  assertEquals(config.siteUrl, "https://panel.example.com");
  for (const k of ["eps_merchant_id", "eps_store_id", "eps_username", "eps_password", "eps_hash_key"]) assertEquals(toEpsConfig(base, { ...db, [k]: null }), null);
  assertEquals(toEpsConfig(base, { ...db, site_url: "http://x" }), null);
  assertEquals(epsApi(false), "https://sandboxpgapi.eps.com.bd/v1");
});

Deno.test("x-hash: HMAC-SHA512 with the key's own characters, in base64", async () => {
  // openssl dgst -sha512 -hmac 'dGVzdA==' -binary | base64
  assertEquals(await epsHash("dGVzdA==", "user"), "4Hyrjfwh65+cPrwyfR6EZ0wT+o1vjbRkAIW2jLKdzkt/ZWrw0UXAbuSgBoZPlQT9AZnNSFgTSbu/2zzdQAVhKg==");
});

Deno.test("opening asks for the total, under our number, coming back by path", () => {
  const b = initBody(config, attempt, TOKEN);
  assertEquals(b.totalAmount, 1021);
  assertEquals(b.merchantTransactionId, REF);
  assertEquals(b.CustomerOrderId, TRAN);
  assertEquals(b.customerPhone, "01800000000");
  assertEquals(b.successUrl, `https://abc.supabase.co/functions/v1/eps-callback/${TOKEN}/${TRAN}/ok`);
  assertEquals(b.cancelUrl, epsReturnUrl(config, TOKEN, TRAN, "cancel"));
  assertEquals(readReturn(new URL(`${b.failUrl}?Status=x&merchantTransactionId=1`).pathname), { token: TOKEN, tranId: TRAN, outcome: "fail" });
  assertEquals(readReturn("/eps-callback"), null);
  assertEquals(readReturn(`/eps-callback/${TOKEN}/${TRAN}/paid`), null);
});

Deno.test("only an EPS page is followed", () => {
  assertEquals(initResult({ TransactionId: "t1", RedirectURL: "https://pg.eps.com.bd/PG?data=t1" }), { url: "https://pg.eps.com.bd/PG?data=t1", txnId: "t1" });
  assertEquals("error" in initResult({ RedirectURL: "https://eps.com.bd.evil.example/x" }), true);
  assertEquals("error" in initResult({ RedirectURL: "http://pg.eps.com.bd/x" }), true);
  assertEquals(initResult({ redirectURL: null, errorMessage: "Invalid store" }), { error: "Invalid store" });
});

Deno.test("only Success for our number is paid", () => {
  const ok = { MerchantTransactionId: REF, Status: "Success", TotalAmount: "1,021.00", FinancialEntity: "bKash", EPSTransactionId: "E1" };
  assertEquals(statusToFinish(TRAN, REF, ok, "cancel"), { p_tran_id: TRAN, p_status: "paid", p_amount: 1021, p_currency: "BDT", p_val_id: "E1", p_card_type: "bKash" });
  assertEquals(statusToFinish(TRAN, REF, { ...ok, EPSTransactionId: undefined }, null)?.p_val_id, REF);
  assertEquals(statusToFinish(TRAN, REF, { ...ok, MerchantTransactionId: "20270204093015999999" }, "ok"), null);
  assertEquals(Number.isNaN(statusToFinish(TRAN, REF, { ...ok, TotalAmount: "" }, null)?.p_amount), true);
});

Deno.test("not paid: EPS's word first, then the page the student came back through", () => {
  const say = (Status: string | null, outcome: "ok" | "fail" | "cancel" | null) => statusToFinish(TRAN, REF, { MerchantTransactionId: REF, Status }, outcome)?.p_status ?? null;
  assertEquals(say("Failed", null), "failed");
  assertEquals(say("Cancelled", "fail"), "cancelled");
  assertEquals(say("Pending", null), null);
  assertEquals(say("Pending", "ok"), null);
  assertEquals(say(null, "cancel"), "cancelled");
  assertEquals(say("", "fail"), "failed");
});

// EPS and the database, answered here.
function stub(status: unknown, attemptRow: unknown): { calls: string[]; sent: Record<string, unknown>[]; restore: () => void } {
  const real = globalThis.fetch;
  const calls: string[] = [];
  const sent: Record<string, unknown>[] = [];
  globalThis.fetch = ((input: string, init?: RequestInit) => {
    const name = new URL(input).pathname.split("/").pop()!;
    calls.push(name);
    if (name === "online_payment_finish") sent.push(JSON.parse(String(init?.body)));
    const answer = { GetToken: { token: "t" }, CheckMerchantTransactionStatus: status, online_payment_gateway_ids: attemptRow }[name] ?? {};
    return Promise.resolve(new Response(JSON.stringify(answer), { status: 200 }));
  }) as typeof fetch;
  return { calls, sent, restore: () => (globalThis.fetch = real) };
}

Deno.test("settling asks EPS and records what it says; another gateway's attempt is left alone", async () => {
  const paid = { MerchantTransactionId: REF, Status: "Success", TotalAmount: "1021.00" };
  const s = stub(paid, { gateway: "eps", status: "started", session_id: REF });
  try {
    assertEquals(await epsSettle(config, TRAN, "ok"), { ok: true, mismatch: false });
    assertEquals(s.calls, ["online_payment_gateway_ids", "GetToken", "CheckMerchantTransactionStatus", "online_payment_finish"]);
    assertEquals([s.sent[0].p_status, s.sent[0].p_amount], ["paid", 1021]);
  } finally {
    s.restore();
  }
  const other = stub(paid, { gateway: "moneybag", status: "started", session_id: REF });
  try {
    assertEquals((await epsSettle(config, TRAN, "cancel")).ok, false);
    assertEquals(other.calls, ["online_payment_gateway_ids"]);
  } finally {
    other.restore();
  }
});

Deno.test("a slow or broken EPS never holds the student back", async () => {
  const real = globalThis.fetch;
  const timers: ReturnType<typeof setTimeout>[] = [];
  const answers: Record<string, unknown> = { online_payment_checks_due: [TRAN], gateway_config: db, online_payment_gateway_ids: { gateway: "eps", status: "started", session_id: REF } };
  globalThis.fetch = ((input: string) => {
    const name = new URL(input).pathname.split("/").pop()!;
    if (name in answers) return Promise.resolve(Response.json(answers[name]));
    return new Promise((done) => timers.push(setTimeout(() => done(Response.json({})), 300)));
  }) as typeof fetch;
  try {
    const start = Date.now();
    assertEquals(await epsCheckDue(base, { p_token: TOKEN }, 50), true);
    assertEquals(Date.now() - start < 250, true);
    await new Promise((done) => setTimeout(done, 400));
    globalThis.fetch = (() => Promise.reject(new Error("down"))) as typeof fetch;
    assertEquals(await epsCheckDue(base, { p_token: TOKEN }), false);
  } finally {
    timers.forEach(clearTimeout);
    globalThis.fetch = real;
  }
});
