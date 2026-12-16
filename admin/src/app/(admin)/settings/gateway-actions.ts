"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth";
import { publicSiteUrl } from "@/lib/env";
import { CAN } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";

export type GatewayState = { errors?: Record<string, string>; message?: string; saved?: boolean } | undefined;

const ERRORS: Record<string, [string, string]> = {
  gateway_not_set: ["store_id", "চালু করার আগে store ID আর password দিন।"],
  invalid_store_id: ["store_id", "store ID-তে শুধু ইংরেজি অক্ষর, সংখ্যা, - _ . থাকে।"],
  invalid_store_password: ["store_password", "password ঠিক নেই (ফাঁকা জায়গা থাকতে পারে না)।"],
  invalid_site_url: ["", "প্যানেলের ঠিকানা https দিয়ে হতে হবে। PUBLIC_SITE_URL ঠিক করে আবার deploy করুন।"],
};

// The password goes straight to the database (Vault) and is never sent back to the browser.
export async function saveGateway(_prev: GatewayState, formData: FormData): Promise<GatewayState> {
  await requireRole(CAN.manageSettings);
  const h = await headers();
  const site = publicSiteUrl(h.get("x-forwarded-host") ?? h.get("host"));
  const supabase = await createClient();
  const { error } = await supabase.rpc("save_gateway_settings", {
    p_enabled: formData.get("enabled") === "on",
    p_live: formData.get("mode") === "live",
    p_site_url: site,
    p_store_id: String(formData.get("store_id") ?? "").trim(),
    p_store_password: String(formData.get("store_password") ?? ""),
  });
  if (error) {
    const known = ERRORS[error.message];
    if (!known) return { message: "সেভ করা যায়নি। আবার চেষ্টা করুন।" };
    return known[0] ? { errors: { [known[0]]: known[1] } } : { message: known[1] };
  }
  revalidatePath("/settings");
  return { saved: true };
}
