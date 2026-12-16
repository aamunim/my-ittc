// Where SSLCommerz reports back. Two callers, one form-encoded body (tran_id, val_id, status):
//   - the IPN, server to server (no ?r)
//   - the student's browser coming back from the gateway (?r=1&t=<pay link token>): after
//     recording, it is sent on to the panel's pay page to see the result.
// Nothing posted here is trusted: a payment counts only once SSLCommerz's validation API
// confirms the val_id for this tran_id, and the database checks the amount. SSLCommerz sends no
// JWT, so verify_jwt is off in config.toml.
import { type Config, type Finish, TOKEN, TRAN, gatewayHost, loadConfig, postedStatus, rpc, validationToFinish } from "../_shared/sslcommerz.ts";

async function validate(c: Config, tranId: string, valId: string): Promise<Finish | null> {
  const q = new URLSearchParams({ val_id: valId, store_id: c.storeId, store_passwd: c.storePassword, v: "1", format: "json" });
  try {
    const res = await fetch(`${gatewayHost(c.live)}/validator/api/validationserverAPI.php?${q}`, { signal: AbortSignal.timeout(20000) });
    if (!res.ok) return null;
    return validationToFinish(tranId, await res.json());
  } catch {
    return null; // could not ask: record nothing, the IPN or a later return tries again
  }
}

// Records what happened. False when it could not (worth a retry by the IPN).
async function record(c: Config, tranId: string, valId: string, status: string): Promise<boolean> {
  let finish: Finish | null = null;
  if (valId && (status === "VALID" || status === "VALIDATED")) {
    finish = await validate(c, tranId, valId);
    if (!finish) return false;
  } else {
    const s = postedStatus(status);
    if (!s) return true;
    finish = { p_tran_id: tranId, p_status: s, p_note: `SSLCommerz: ${status}` };
  }
  const { error } = await rpc(c, "online_payment_finish", finish);
  if (error) {
    console.error("online_payment_finish", tranId, error);
    // An unknown tran_id will never work; anything else (amount_mismatch is for staff) is logged.
    return error === "payment_not_found" || error === "amount_mismatch";
  }
  return true;
}

Deno.serve(async (req) => {
  const config = await loadConfig((k) => Deno.env.get(k));
  const url = new URL(req.url);
  const browser = url.searchParams.get("r") === "1";
  const token = url.searchParams.get("t") ?? "";
  if (!config) return new Response("not configured", { status: 503 });

  const form = req.method === "POST" ? await req.formData().catch(() => null) : null;
  const field = (k: string) => {
    const v = form?.get(k);
    return typeof v === "string" ? v.trim() : "";
  };
  const tranId = field("tran_id");
  const ok = TRAN.test(tranId) ? await record(config, tranId, field("val_id"), field("status")) : false;

  if (browser && TOKEN.test(token)) {
    const back = new URL(`${config.siteUrl}/pay/${token}`);
    if (TRAN.test(tranId)) back.searchParams.set("tran", tranId);
    return Response.redirect(back.toString(), 303);
  }
  return new Response(ok ? "ok" : "retry", { status: ok ? 200 : 500 });
});
