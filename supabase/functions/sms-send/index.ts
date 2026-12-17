// Sends the next few messages of an SMS batch. The admin panel calls this with the signed-in
// staff member's token and { batch_id, limit }, again and again until nothing is left, so no
// single call runs long. The caller must be accounts or super admin and the batch theirs
// (sms_batch_allowed, asked with their own token); the provider settings and API key come from
// sms_config(), which only the service role may call. The token is checked by that database
// call rather than by the gateway (verify_jwt off in config.toml).
import { readBase, rpc } from "../_shared/sslcommerz.ts";
import { logAnswer, readSendRequest, smsAccepted, smsRequest, toSmsConfig } from "../_shared/sms.ts";

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

// Asks the database as the caller, with their token.
async function allowed(supabaseUrl: string, anonKey: string, auth: string, batchId: string): Promise<boolean> {
  const res = await fetch(`${supabaseUrl}/rest/v1/rpc/sms_batch_allowed`, {
    method: "POST",
    headers: { apikey: anonKey, Authorization: auth, "Content-Type": "application/json" },
    body: JSON.stringify({ p_batch_id: batchId }),
  });
  return res.ok && (await res.json().catch(() => false)) === true;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json(405, { error: "method_not_allowed" });
  const base = readBase((k) => Deno.env.get(k));
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  const auth = req.headers.get("Authorization") ?? "";
  if (!base || !anonKey) return json(500, { error: "not_configured" });
  const ask = readSendRequest(await req.json().catch(() => null));
  if (!ask) return json(400, { error: "invalid_request" });
  if (!auth.startsWith("Bearer ") || !(await allowed(base.supabaseUrl, anonKey, auth, ask.batchId))) return json(403, { error: "forbidden" });

  const { data: raw } = await rpc<unknown>(base, "sms_config", {});
  const config = toSmsConfig(raw);
  if (!config?.enabled) return json(503, { error: "sms_off" });

  const claimed = await rpc<{ id: string; phone: string; body: string }[]>(base, "sms_claim", { p_batch_id: ask.batchId, p_limit: ask.limit });
  if (claimed.error) return json(500, { error: "claim_failed" });
  const list = claimed.data ?? [];

  let sent = 0;
  let failed = 0;
  // A few at a time, so a slow provider does not hold the whole batch.
  for (let i = 0; i < list.length; i += 5) {
    await Promise.all(
      list.slice(i, i + 5).map(async (m) => {
        const { url, init } = smsRequest(config, m.phone, m.body);
        let ok = false;
        let answer: string;
        try {
          const res = await fetch(url, { ...init, signal: AbortSignal.timeout(15000) });
          const text = await res.text().catch(() => "");
          ok = smsAccepted(res.status, text, config.successMatch);
          answer = logAnswer(res.status, text, config.apiKey);
        } catch (e) {
          answer = logAnswer(0, e instanceof Error ? e.message : "unreachable", config.apiKey);
        }
        const marked = await rpc(base, "sms_mark", { p_id: m.id, p_ok: ok, p_response: answer });
        if (marked.error) console.error("sms_mark", m.id, marked.error);
        if (ok) sent += 1;
        else failed += 1;
      }),
    );
  }
  return json(200, { sent, failed, claimed: list.length });
});
