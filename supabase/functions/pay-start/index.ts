// Opens an online payment: the panel's pay page (a server action) posts
// { token, amount, installment_id } and gets back { url } to send the student to, or
// { error } with a code the page shows in Bangla. The gateway is the one chosen on the Settings
// page (SSLCommerz or Moneybag); the attempt remembers it. Called without a user JWT (the pay
// link is the only key), so verify_jwt is off in config.toml.
import { checkoutBody, checkoutResult, moneybagApi, toMoneybagConfig } from "../_shared/moneybag.ts";
import { type Attempt, type Base, gatewayHost, readBase, readStartRequest, rpc, sessionForm, sessionResult, toConfig } from "../_shared/sslcommerz.ts";

// Database errors the page can explain; anything else is "try again".
const KNOWN = [
  "link_not_found",
  "invalid_amount",
  "amount_exceeds_due",
  "installment_not_due",
  "partial_not_allowed",
  "too_many_attempts",
  "student_archived",
  "amount_too_small",
  "amount_too_large",
];

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

type Opened = Attempt & { gateway?: string };

// Asks the gateway for its payment page. Moneybag also gives a checkout session, kept so staff
// can ask about it later.
async function openPage(base: Base, raw: unknown, a: Opened, token: string): Promise<{ url: string } | { error: string }> {
  try {
    if (a.gateway === "moneybag") {
      const c = toMoneybagConfig(base, raw);
      if (!c) return { error: "moneybag not set up" };
      const res = await fetch(`${moneybagApi(c.live)}/payments/checkout`, {
        method: "POST",
        headers: { "X-Merchant-API-Key": c.apiKey, "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(checkoutBody(c, a, token)),
        signal: AbortSignal.timeout(20000),
      });
      const result = checkoutResult(await res.json().catch(() => null));
      if ("url" in result && result.sessionId) {
        const kept = await rpc(c, "online_payment_opened", { p_tran_id: a.tran_id, p_session_id: result.sessionId });
        if (kept.error) console.error("online_payment_opened", a.tran_id, kept.error);
      }
      return "url" in result ? { url: result.url } : result;
    }
    const c = toConfig(base, raw);
    if (!c) return { error: "sslcommerz not set up" };
    const res = await fetch(`${gatewayHost(c.live)}/gwprocess/v4/api.php`, {
      method: "POST",
      body: sessionForm(c, a, token),
      signal: AbortSignal.timeout(20000),
    });
    return sessionResult(await res.json().catch(() => null));
  } catch (e) {
    return { error: e instanceof Error ? e.message : "gateway unreachable" };
  }
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json(405, { error: "method_not_allowed" });
  const base = readBase((k) => Deno.env.get(k));
  if (!base) return json(503, { error: "not_configured" });
  const { data: raw } = await rpc<Record<string, unknown> | null>(base, "gateway_config", {});
  const chosen = raw?.gateway === "moneybag" ? toMoneybagConfig(base, raw) : toConfig(base, raw);
  if (!chosen?.enabled) return json(503, { error: "not_configured" });
  const start = readStartRequest(await req.json().catch(() => null));
  if (!start) return json(400, { error: "invalid_request" });

  const opened = await rpc<Opened>(base, "online_payment_start", {
    p_token: start.token,
    p_amount: start.amount,
    p_installment_id: start.installmentId,
  });
  if (opened.error || !opened.data) {
    const code = KNOWN.find((k) => opened.error === k);
    if (!code) console.error("online_payment_start", opened.error);
    return json(code ? 400 : 500, { error: code ?? "failed" });
  }

  const result = await openPage(base, raw, opened.data, start.token);
  if ("error" in result) {
    console.error("gateway session", opened.data.gateway ?? "sslcommerz", opened.data.tran_id, result.error);
    await rpc(base, "online_payment_finish", {
      p_tran_id: opened.data.tran_id,
      p_status: "failed",
      p_note: `gateway: ${result.error}`,
    });
    return json(502, { error: "gateway_error" });
  }
  return json(200, { url: result.url, tran_id: opened.data.tran_id });
});
