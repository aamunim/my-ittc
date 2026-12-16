// Opens an online payment: the panel's pay page (a server action) posts
// { token, amount, installment_id } and gets back { url } to send the student to, or
// { error } with a code the page shows in Bangla. Called without a user JWT (the pay link is
// the only key), so verify_jwt is off in config.toml.
import { type Attempt, gatewayHost, loadConfig, readStartRequest, rpc, sessionForm, sessionResult } from "../_shared/sslcommerz.ts";

// Database errors the page can explain; anything else is "try again".
const KNOWN = ["link_not_found", "invalid_amount", "amount_exceeds_due", "installment_not_due", "partial_not_allowed", "too_many_attempts", "student_archived"];

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method !== "POST") return json(405, { error: "method_not_allowed" });
  const config = await loadConfig((k) => Deno.env.get(k));
  if (!config?.enabled) return json(503, { error: "not_configured" });
  const start = readStartRequest(await req.json().catch(() => null));
  if (!start) return json(400, { error: "invalid_request" });

  const opened = await rpc<Attempt>(config, "online_payment_start", {
    p_token: start.token,
    p_amount: start.amount,
    p_installment_id: start.installmentId,
  });
  if (opened.error || !opened.data) {
    const code = KNOWN.find((k) => opened.error === k);
    if (!code) console.error("online_payment_start", opened.error);
    return json(code ? 400 : 500, { error: code ?? "failed" });
  }

  let result: { url: string } | { error: string };
  try {
    const res = await fetch(`${gatewayHost(config.live)}/gwprocess/v4/api.php`, {
      method: "POST",
      body: sessionForm(config, opened.data, start.token),
      signal: AbortSignal.timeout(20000),
    });
    result = sessionResult(await res.json().catch(() => null));
  } catch (e) {
    result = { error: e instanceof Error ? e.message : "gateway unreachable" };
  }
  if ("error" in result) {
    console.error("sslcommerz session", opened.data.tran_id, result.error);
    await rpc(config, "online_payment_finish", {
      p_tran_id: opened.data.tran_id,
      p_status: "failed",
      p_note: `gateway: ${result.error}`,
    });
    return json(502, { error: "gateway_error" });
  }
  return json(200, { url: result.url, tran_id: opened.data.tran_id });
});
