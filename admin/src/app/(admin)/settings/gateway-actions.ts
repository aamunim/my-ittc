"use server";

import { stepUpMessage, isStepUpError } from "@/lib/security";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth";
import { publicSiteUrl } from "@/lib/env";
import { CAN } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";
import { say } from "@/lib/say";

export type GatewayState = { errors?: Record<string, string>; message?: string; saved?: boolean } | undefined;

const ERRORS: Record<string, [string, string]> = {
  get invalid_store_id(): [string, string] {
    return ["store_id", say("A store ID has only English letters, digits and - _ .", "store ID-তে শুধু ইংরেজি অক্ষর, সংখ্যা, - _ . থাকে।")];
  },
  get invalid_store_password(): [string, string] {
    return ["store_password", say("The password is not right (it cannot have spaces).", "password ঠিক নেই (ফাঁকা জায়গা থাকতে পারে না)।")];
  },
  get invalid_api_key(): [string, string] {
    return ["moneybag_api_key", say("The API key is not right (it cannot have spaces).", "API key ঠিক নেই (ফাঁকা জায়গা থাকতে পারে না)।")];
  },
  get invalid_webhook_secret(): [string, string] {
    return ["moneybag_webhook_secret", say("The webhook secret is not right (it cannot have spaces).", "Webhook secret ঠিক নেই (ফাঁকা জায়গা থাকতে পারে না)।")];
  },
  get invalid_site_url(): [string, string] {
    return ["", say("The panel's address must start with https. Correct PUBLIC_SITE_URL and deploy again.", "প্যানেলের ঠিকানা https দিয়ে হতে হবে। PUBLIC_SITE_URL ঠিক করে আবার deploy করুন।")];
  },
  get invalid_settings(): [string, string] {
    return ["", say("Choose a gateway.", "গেটওয়ে বাছুন।")];
  },
};

// The secrets go straight to the database (Vault) and are never sent back to the browser.
export async function saveGateway(_prev: GatewayState, formData: FormData): Promise<GatewayState> {
  await requireRole(CAN.manageSettings);
  const h = await headers();
  const site = publicSiteUrl(h.get("x-forwarded-host") ?? h.get("host"));
  const gateway = formData.get("gateway") === "moneybag" ? "moneybag" : "sslcommerz";
  const payer = formData.get("charge_payer") === "student" ? "student" : "institute";
  const percentText = String(formData.get("charge_percent") ?? "").trim().replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d)));
  const percent = percentText === "" ? 0 : Number(percentText);
  if (!/^\d{0,1}(\.\d{1,2})?$/.test(percentText) || !(percent >= 0 && percent <= 5)) {
    return { errors: { charge_percent: say("Enter from 0 to 5, such as 2 or 2.5.", "০ থেকে ৫-এর মধ্যে লিখুন, যেমন ২ বা ২.৫।") } };
  }
  if (payer === "student" && percent <= 0) return { errors: { charge_percent: say("When the student pays it, enter the gateway's rate.", "ছাত্র দিলে গেটওয়ের হার লিখুন।") } };

  const supabase = await createClient();
  const { error } = await supabase.rpc("save_payment_gateway", {
    p_gateway: gateway,
    p_enabled: formData.get("enabled") === "on",
    p_site_url: site,
    p_sslcommerz_live: formData.get("ssl_mode") === "live",
    p_moneybag_live: formData.get("mb_mode") === "live",
    p_store_id: String(formData.get("store_id") ?? "").trim(),
    p_store_password: String(formData.get("store_password") ?? ""),
    p_moneybag_api_key: String(formData.get("moneybag_api_key") ?? ""),
    p_moneybag_webhook_secret: String(formData.get("moneybag_webhook_secret") ?? ""),
  });
  if (error) {
    if (isStepUpError(error.message)) return { message: stepUpMessage() };
    if (error.message === "gateway_not_set") {
      return gateway === "moneybag"
        ? { errors: { moneybag_api_key: say("Enter Moneybag's API key before turning it on.", "চালু করার আগে Moneybag-এর API key দিন।") } }
        : { errors: { store_id: say("Enter the store ID and password before turning it on.", "চালু করার আগে store ID আর password দিন।") } };
    }
    const known = ERRORS[error.message];
    if (!known) return { message: say("It could not be saved. Please try again.", "সেভ করা যায়নি। আবার চেষ্টা করুন।") };
    return known[0] ? { errors: { [known[0]]: known[1] } } : { message: known[1] };
  }
  const { error: chargeError } = await supabase
    .from("app_settings")
    .update({ gateway_charge_payer: payer, gateway_charge_percent: percent })
    .eq("id", true);
  if (chargeError) return isStepUpError(chargeError.message) ? { message: stepUpMessage() } : { message: say("The gateway details are saved, but the charge setting is not. Please try again.", "গেটওয়ের তথ্য সেভ হয়েছে, কিন্তু চার্জের সেটিং হয়নি। আবার চেষ্টা করুন।") };
  revalidatePath("/settings");
  return { saved: true };
}
