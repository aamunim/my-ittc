// Where EPS brings the student back, and where it is asked again. Four callers:
//   - the student's browser, back from EPS (/<pay link token>/<tran_id>/<ok|fail|cancel>): after
//     recording, it is sent on to the pay page
//   - the pay page, when the student opens it with a payment still open ({ check: token })
//   - the staff panel's "ask again" ({ recheck: tran_id }), with the staff member's own token,
//     which the database checks (online_payment_recheck_gateway)
//   - the Settings page's "test the connection" ({ test: true }), super admin only
//     (gateway_test_allowed)
// Each only names an attempt; EPS's status API decides, and the database checks the amount. EPS
// sends no JWT, so verify_jwt is off in config.toml.
import { type EpsConfig, epsCheckDue, epsSettle, epsToken, readReturn, toEpsConfig } from "../_shared/eps.ts";
import { TOKEN, TRAN, askAsStaff, readBase, rpc } from "../_shared/sslcommerz.ts";

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

async function loadConfig(): Promise<EpsConfig | null> {
  const base = readBase((k) => Deno.env.get(k));
  if (!base) return null;
  const { data } = await rpc<unknown>(base, "gateway_config", {});
  return toEpsConfig(base, data);
}

Deno.serve(async (req) => {
  const config = await loadConfig();
  if (!config) return json(503, { error: "not_configured" });

  // The student's browser.
  const back = readReturn(new URL(req.url).pathname);
  if (back) {
    // Whatever happens, the student goes on to the pay page.
    await epsSettle(config, back.tranId, back.outcome).catch((e) => console.error("eps return", back.tranId, e));
    return Response.redirect(`${config.siteUrl}/pay/${back.token}?tran=${back.tranId}`, 303);
  }

  if (req.method !== "POST") return new Response("method not allowed", { status: 405 });
  const body = (await req.json().catch(() => null)) as { check?: unknown; recheck?: unknown; test?: unknown } | null;

  if (typeof body?.check === "string") {
    if (!TOKEN.test(body.check)) return json(400, { error: "bad request" });
    return json(200, { checked: await epsCheckDue(config, { p_token: body.check }) });
  }

  const asStaff = (fn: string, tranId?: string) =>
    askAsStaff(config.supabaseUrl, Deno.env.get("SUPABASE_ANON_KEY") ?? "", req.headers.get("Authorization") ?? "", fn, tranId);

  if (body?.test === true) {
    if ((await asStaff("gateway_test_allowed")) !== true) return json(403, { error: "forbidden" });
    const auth = await epsToken(config);
    return json(200, "token" in auth ? { ok: true, live: config.live } : { ok: false, live: config.live, why: auth.error });
  }

  const tranId = typeof body?.recheck === "string" ? body.recheck : "";
  if (!TRAN.test(tranId)) return json(400, { error: "bad request" });
  if ((await asStaff("online_payment_recheck_gateway", tranId)) !== "eps") return json(403, { error: "forbidden" });
  const { ok, mismatch } = await epsSettle(config, tranId, null);
  const after = await rpc<{ status: string }>(config, "online_payment_gateway_ids", { p_tran_id: tranId });
  return json(ok ? 200 : 502, { status: after.data?.status ?? "started", asked: true, mismatch });
});
