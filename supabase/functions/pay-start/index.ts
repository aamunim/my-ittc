// Opens an online payment: the panel's pay page (a server action) posts
// { token, amount, installment_id } and gets back { url } to send the student to, or
// { error } with a code the page shows in Bangla. The gateway is the one chosen on the Settings
// page (SSLCommerz, Moneybag or EPS); the attempt remembers it. Called without a user JWT (the pay
// link is the only key), so verify_jwt is off in config.toml.
import { chosenGateway, type Opened, openOrFail, START_ERRORS } from "../_shared/checkout.ts";
import { readBase, readStartRequest, rpc } from "../_shared/sslcommerz.ts";

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method !== "POST") return json(405, { error: "method_not_allowed" });
  const base = readBase((k) => Deno.env.get(k));
  if (!base) return json(503, { error: "not_configured" });
  const gateway = await chosenGateway(base);
  if (!gateway) return json(503, { error: "not_configured" });
  const start = readStartRequest(await req.json().catch(() => null));
  if (!start) return json(400, { error: "invalid_request" });

  const opened = await rpc<Opened>(base, "online_payment_start", {
    p_token: start.token,
    p_amount: start.amount,
    p_installment_id: start.installmentId,
  });
  if (opened.error || !opened.data) {
    const code = START_ERRORS.find((k) => opened.error === k);
    if (!code) console.error("online_payment_start", opened.error);
    return json(code ? 400 : 500, { error: code ?? "failed" });
  }

  const result = await openOrFail(base, gateway.raw, opened.data, start.token);
  if ("error" in result) return json(502, { error: "gateway_error" });
  return json(200, { url: result.url, tran_id: opened.data.tran_id });
});
