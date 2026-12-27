// Opening a payment at the gateway chosen on the Settings page (SSLCommerz, Moneybag or EPS), once
// online_payment_start has made the attempt. Shared by pay-start (the pay link) and app-api.
import { type EpsAttempt, epsOpen, toEpsConfig } from "./eps.ts";
import { checkoutBody, checkoutResult, moneybagApi, toMoneybagConfig } from "./moneybag.ts";
import { type Base, gatewayHost, rpc, sessionForm, sessionResult, toConfig } from "./sslcommerz.ts";

// Database errors from online_payment_start that the student can be told about.
export const START_ERRORS = [
  "link_not_found",
  "invalid_amount",
  "amount_exceeds_due",
  "installment_not_due",
  "partial_not_allowed",
  "too_many_attempts",
  "student_archived",
  "amount_too_small",
  "amount_too_large",
] as const;

export type Opened = EpsAttempt & { gateway?: string };

// The chosen gateway's settings, if it is switched on and set up.
export async function chosenGateway(base: Base): Promise<{ raw: Record<string, unknown> } | null> {
  const { data: raw } = await rpc<Record<string, unknown> | null>(base, "gateway_config", {});
  const chosen = raw?.gateway === "moneybag" ? toMoneybagConfig(base, raw) : raw?.gateway === "eps" ? toEpsConfig(base, raw) : toConfig(base, raw);
  return raw && chosen?.enabled ? { raw } : null;
}

// Asks the gateway for its payment page. Moneybag also gives a checkout session, kept so staff
// can ask about it later. The gateway brings the student back through the callback to the pay
// page of this pay link token.
export async function openCheckout(base: Base, raw: unknown, a: Opened, token: string): Promise<{ url: string } | { error: string }> {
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
    if (a.gateway === "eps") {
      const c = toEpsConfig(base, raw);
      return c ? await epsOpen(c, a, token) : { error: "eps not set up" };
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

// Opens the page, or marks the attempt failed when the gateway would not.
export async function openOrFail(base: Base, raw: unknown, a: Opened, token: string): Promise<{ url: string } | { error: string }> {
  const result = await openCheckout(base, raw, a, token);
  if ("error" in result) {
    console.error("gateway session", a.gateway ?? "sslcommerz", a.tran_id, result.error);
    await rpc(base, "online_payment_finish", { p_tran_id: a.tran_id, p_status: "failed", p_note: `gateway: ${result.error}` });
  }
  return result;
}
