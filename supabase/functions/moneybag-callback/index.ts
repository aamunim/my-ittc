// Where Moneybag reports back, and where staff ask it again. Four callers:
//   - the student's browser coming back from Moneybag (?r=1&t=<pay link token>&o=<tran_id>, and
//     Moneybag's transaction_id and status): after recording, it is sent on to the pay page
//   - Moneybag's notification (ipn_url), server to server
//   - a Moneybag webhook (X-Webhook-Signature): checked against the webhook secret, if one is
//     saved; a signed request that does not match is refused
//   - the staff panel's "ask again" ({ recheck: tran_id, transaction_id? }), with the staff
//     member's own token, which the database checks (online_payment_recheck_allowed)
// Each only names a transaction; Moneybag's verify API decides, for our order only, and the
// database checks the amount. Moneybag sends no JWT, so verify_jwt is off in config.toml.
import { type MoneybagConfig, TXN, moneybagApi, parseBody, readRecheck, toMoneybagConfig, txnFromBody, verifyToVerdict, webhookSigned } from "../_shared/moneybag.ts";
import { TOKEN, TRAN, readBase, rpc } from "../_shared/sslcommerz.ts";

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

async function loadConfig(): Promise<MoneybagConfig | null> {
  const base = readBase((k) => Deno.env.get(k));
  if (!base) return null;
  const { data } = await rpc<unknown>(base, "gateway_config", {});
  return toMoneybagConfig(base, data);
}

// Asks Moneybag about a transaction (or checkout session) and records the answer. False when it
// could not (worth asking again later).
async function settle(c: MoneybagConfig, id: string, expectedTran: string | null): Promise<boolean> {
  let answer: unknown;
  try {
    const res = await fetch(`${moneybagApi(c.live)}/payments/verify/${encodeURIComponent(id)}`, {
      headers: { "X-Merchant-API-Key": c.apiKey, Accept: "application/json" },
      signal: AbortSignal.timeout(20000),
    });
    if (res.status === 404) return true; // no such transaction: nothing to record
    if (!res.ok) {
      console.error("moneybag verify", res.status);
      return false;
    }
    answer = await res.json();
  } catch {
    return false; // could not ask: record nothing, a later notification or staff can ask again
  }
  const verdict = verifyToVerdict(answer, expectedTran);
  if (verdict.kind === "ignore") return true;
  const seen = await rpc(c, "online_payment_seen", { p_tran_id: verdict.tranId, p_txn_id: verdict.txnId });
  if (seen.error) console.error("online_payment_seen", verdict.tranId, seen.error);
  if (verdict.kind === "pending") return true;
  const { error } = await rpc(c, "online_payment_finish", verdict.finish);
  if (error) {
    console.error("online_payment_finish", verdict.tranId, error);
    // An unknown tran_id will never work; amount_mismatch is for staff to look at.
    return error === "payment_not_found" || error === "amount_mismatch";
  }
  return true;
}

// Staff: asks the database, as the caller, whether they may.
async function staffMay(supabaseUrl: string, anonKey: string, auth: string, tranId: string): Promise<boolean> {
  const res = await fetch(`${supabaseUrl}/rest/v1/rpc/online_payment_recheck_allowed`, {
    method: "POST",
    headers: { apikey: anonKey, Authorization: auth, "Content-Type": "application/json" },
    body: JSON.stringify({ p_tran_id: tranId }),
  });
  return res.ok && (await res.json().catch(() => false)) === true;
}

Deno.serve(async (req) => {
  const config = await loadConfig();
  if (!config) return new Response("not configured", { status: 503 });
  const url = new URL(req.url);

  // The student's browser.
  if (url.searchParams.get("r") === "1") {
    const token = url.searchParams.get("t") ?? "";
    const tranId = url.searchParams.get("o") ?? "";
    const txn = url.searchParams.get("transaction_id") ?? "";
    if (TRAN.test(tranId) && TXN.test(txn)) await settle(config, txn, tranId);
    if (!TOKEN.test(token)) return new Response("ok", { status: 200 });
    const back = new URL(`${config.siteUrl}/pay/${token}`);
    if (TRAN.test(tranId)) back.searchParams.set("tran", tranId);
    return Response.redirect(back.toString(), 303);
  }

  if (req.method !== "POST") return new Response("method not allowed", { status: 405 });
  const raw = await req.text();
  const body = parseBody(raw, req.headers.get("Content-Type") ?? "");

  // Staff asking again.
  const recheck = readRecheck(body);
  if (recheck) {
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
    const auth = req.headers.get("Authorization") ?? "";
    if (!anonKey || !auth.startsWith("Bearer ") || !(await staffMay(config.supabaseUrl, anonKey, auth, recheck.tranId))) {
      return json(403, { error: "forbidden" });
    }
    const ids = await rpc<{ status: string; session_id: string | null; txn_id: string | null }>(config, "online_payment_gateway_ids", {
      p_tran_id: recheck.tranId,
    });
    const ask = recheck.txnId ?? ids.data?.txn_id ?? ids.data?.session_id ?? null;
    if (!ask) return json(200, { status: ids.data?.status ?? "started", asked: false });
    const ok = await settle(config, ask, recheck.tranId);
    const after = await rpc<{ status: string }>(config, "online_payment_gateway_ids", { p_tran_id: recheck.tranId });
    return json(ok ? 200 : 502, { status: after.data?.status ?? "started", asked: true });
  }

  // A webhook or a notification.
  // Without a saved secret a signature cannot be checked; the verify API still decides.
  const signature = req.headers.get("X-Webhook-Signature");
  if (signature !== null && config.webhookSecret) {
    const now = Math.floor(Date.now() / 1000);
    const ok = await webhookSigned(config.webhookSecret, req.headers.get("X-Webhook-Timestamp") ?? "", raw, signature, now);
    if (!ok) return new Response("bad signature", { status: 401 });
  }
  const txn = txnFromBody(body);
  if (!txn) return new Response("ok", { status: 200 }); // an event we do not use
  const ok = await settle(config, txn, null);
  return new Response(ok ? "ok" : "retry", { status: ok ? 200 : 500 });
});
