"use server";

import { redirect } from "next/navigation";
import { supabaseEnv } from "@/lib/env";
import { PAY_ERRORS, PAY_FAILED, PAY_TOKEN, chooseAmount, toPayInfo } from "@/lib/pay";
import { createClient } from "@/lib/supabase/server";

export type PayState = { message?: string } | undefined;

// Public, like the page: the link's token is the only key. The amount is checked here, again by
// the pay-start edge function's database call, and the gateway is opened there (the store's
// password lives only in the edge function's secrets).
export async function startOnlinePayment(token: string, _prev: PayState, formData: FormData): Promise<PayState> {
  if (!PAY_TOKEN.test(token)) return { message: PAY_ERRORS.link_not_found };
  const supabase = await createClient();
  const { data } = await supabase.rpc("pay_link_info", { p_token: token });
  const info = toPayInfo(data);
  if (!info) return { message: PAY_ERRORS.link_not_found };
  const chosen = chooseAmount(info, String(formData.get("choice") ?? ""), String(formData.get("other") ?? ""));
  if ("error" in chosen) return { message: chosen.error };

  const { url, anonKey } = supabaseEnv();
  let gateway: string | null = null;
  try {
    const res = await fetch(`${url}/functions/v1/pay-start`, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: anonKey },
      body: JSON.stringify({ token, amount: chosen.amount, installment_id: chosen.installmentId }),
      cache: "no-store",
      signal: AbortSignal.timeout(30000),
    });
    const body = (await res.json().catch(() => null)) as { url?: unknown; error?: unknown } | null;
    if (typeof body?.url === "string" && /^https:\/\/[a-z0-9.-]*sslcommerz\.com\//i.test(body.url)) gateway = body.url;
    else return { message: (typeof body?.error === "string" && PAY_ERRORS[body.error]) || PAY_FAILED };
  } catch {
    return { message: PAY_FAILED };
  }
  redirect(gateway);
}
