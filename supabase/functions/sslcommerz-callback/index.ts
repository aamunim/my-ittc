// Where SSLCommerz reports back, and where staff ask it again. SSLCommerz has two callers, one
// form-encoded body (tran_id, val_id, status):
//   - the IPN, server to server (no ?r)
//   - the student's browser coming back from the gateway (?r=1&t=<pay link token>): after
//     recording, it is sent on to the panel's pay page to see the result.
// The staff panel's "ask again" sends JSON ({ recheck: tran_id }) with the staff member's own
// token, which the database checks (online_payment_recheck_gateway): the student closed the
// window and no IPN came, so SSLCommerz is asked for every try under that tran_id.
// Nothing posted here is trusted: a payment counts only once SSLCommerz's validation API
// confirms the val_id for this tran_id, and the database checks the amount. SSLCommerz sends no
// JWT, so verify_jwt is off in config.toml.
import {
  type Config,
  type Finish,
  TOKEN,
  TRAN,
  askAsStaff,
  finishPayment,
  gatewayHost,
  loadConfig,
  postedStatus,
  queryToTries,
  rpc,
  validationToFinish,
} from "../_shared/sslcommerz.ts";

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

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
  return (await finishPayment(c, finish)).ok;
}

// Asks SSLCommerz what happened under this tran_id and records it. False when it could not ask.
async function recheck(c: Config, tranId: string): Promise<{ ok: boolean; mismatch: boolean }> {
  const q = new URLSearchParams({ tran_id: tranId, store_id: c.storeId, store_passwd: c.storePassword, v: "1", format: "json" });
  let tries: ReturnType<typeof queryToTries>;
  try {
    const res = await fetch(`${gatewayHost(c.live)}/validator/api/merchantTransIDvalidationAPI.php?${q}`, { signal: AbortSignal.timeout(20000) });
    tries = res.ok ? queryToTries(await res.json()) : null;
    if (!tries) console.error("sslcommerz query", tranId, res.status);
  } catch {
    tries = null;
  }
  if (!tries) return { ok: false, mismatch: false };
  let ok = true;
  let mismatch = false;
  for (const valId of tries.valIds) {
    const finish = await validate(c, tranId, valId);
    if (finish?.p_status !== "paid") {
      // The two answers disagree, or the second did not come: record nothing, ask again later.
      ok = false;
      continue;
    }
    const done = await finishPayment(c, finish);
    ok = ok && done.ok;
    mismatch = mismatch || done.mismatch;
  }
  if (tries.valIds.length === 0 && tries.ended) {
    ok = (await finishPayment(c, { p_tran_id: tranId, p_status: tries.ended, p_note: "SSLCommerz: no paid try" })).ok;
  }
  return { ok, mismatch };
}

Deno.serve(async (req) => {
  const config = await loadConfig((k) => Deno.env.get(k));
  const url = new URL(req.url);
  const browser = url.searchParams.get("r") === "1";
  const token = url.searchParams.get("t") ?? "";
  if (!config) return new Response("not configured", { status: 503 });

  if (req.method === "POST" && (req.headers.get("Content-Type") ?? "").startsWith("application/json")) {
    const body = (await req.json().catch(() => null)) as { recheck?: unknown } | null;
    const tranId = typeof body?.recheck === "string" ? body.recheck : "";
    if (!TRAN.test(tranId)) return json(400, { error: "bad request" });
    const gateway = await askAsStaff(
      config.supabaseUrl,
      Deno.env.get("SUPABASE_ANON_KEY") ?? "",
      req.headers.get("Authorization") ?? "",
      "online_payment_recheck_gateway",
      tranId,
    );
    if (gateway !== "sslcommerz") return json(403, { error: "forbidden" });
    const { ok, mismatch } = await recheck(config, tranId);
    const after = await rpc<{ status: string }>(config, "online_payment_gateway_ids", { p_tran_id: tranId });
    return json(ok ? 200 : 502, { status: after.data?.status ?? "started", asked: true, mismatch });
  }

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
