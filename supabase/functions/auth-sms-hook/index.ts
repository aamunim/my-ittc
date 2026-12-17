// Supabase Auth's "Send SMS" hook: sends the student app's sign-in code through the SMS provider
// set on the panel (Settings -> SMS), instead of a provider of Supabase's own.
//
// Supabase Auth signs each call (Standard Webhooks) with the hook secret, which is kept as the
// function secret SEND_SMS_HOOK_SECRET; Deploy database sets both (.github/scripts/auth-setup.sh).
// A call that does not match is refused. Only a number the office has gets a code, at most six
// an hour (app_otp_sms_allowed): Auth can be asked for a code without the app. verify_jwt is off
// in config.toml (the signature is the check).
import { hookSigned, otpMessage, readHook, readJson } from "../_shared/app_api.ts";
import { smsAccepted, smsRequest, toSmsConfig } from "../_shared/sms.ts";
import { readBase, rpc } from "../_shared/sslcommerz.ts";

const answer = (status: number, message?: string) =>
  new Response(JSON.stringify(message ? { error: { http_code: status, message } } : {}), {
    status: message ? status : 200,
    headers: { "Content-Type": "application/json" },
  });

Deno.serve(async (req) => {
  if (req.method !== "POST") return answer(405, "method not allowed");
  const base = readBase((k) => Deno.env.get(k));
  const secret = Deno.env.get("SEND_SMS_HOOK_SECRET") ?? "";
  if (!base || !secret) return answer(500, "hook not configured");

  const body = await req.text();
  const signed = await hookSigned(
    secret,
    req.headers.get("webhook-id") ?? "",
    req.headers.get("webhook-timestamp") ?? "",
    body,
    req.headers.get("webhook-signature") ?? "",
    Math.floor(Date.now() / 1000),
  );
  if (!signed) return answer(401, "bad signature");

  const hook = readHook(readJson(body));
  if (!hook) return answer(400, "no phone or code");
  const allowed = await rpc<boolean>(base, "app_otp_sms_allowed", { p_phone: hook.phone });
  if (allowed.error) return answer(500, "could not check the number");
  // Unknown or too often: nothing is sent, and the caller is not told why.
  if (allowed.data !== true) return answer(200);

  const { data: raw } = await rpc<unknown>(base, "sms_config", {});
  const config = toSmsConfig(raw);
  if (!config) return answer(500, "sms provider not set");
  const { url, init } = smsRequest(config, hook.phone, otpMessage(hook.otp));
  try {
    const res = await fetch(url, { ...init, signal: AbortSignal.timeout(15000) });
    const text = await res.text().catch(() => "");
    if (!smsAccepted(res.status, text, config.successMatch)) {
      console.error("otp sms refused", res.status);
      return answer(502, "sms provider refused");
    }
  } catch {
    return answer(502, "sms provider unreachable");
  }
  return answer(200);
});
