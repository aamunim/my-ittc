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
  get invalid_eps_merchant_id(): [string, string] {
    return ["eps_merchant_id", say("The merchant ID is not right (English letters, digits and - _ . only).", "Merchant ID ঠিক নেই (শুধু ইংরেজি অক্ষর, সংখ্যা, - _ . থাকে)।")];
  },
  get invalid_eps_store_id(): [string, string] {
    return ["eps_store_id", say("The store ID is not right (English letters, digits and - _ . only).", "Store ID ঠিক নেই (শুধু ইংরেজি অক্ষর, সংখ্যা, - _ . থাকে)।")];
  },
  get invalid_eps_username(): [string, string] {
    return ["eps_username", say("The user name is not right (it cannot have spaces).", "User name ঠিক নেই (ফাঁকা জায়গা থাকতে পারে না)।")];
  },
  get invalid_eps_password(): [string, string] {
    return ["eps_password", say("The password is not right (it cannot have spaces).", "password ঠিক নেই (ফাঁকা জায়গা থাকতে পারে না)।")];
  },
  get invalid_eps_hash_key(): [string, string] {
    return ["eps_hash_key", say("The hash key is not right (it cannot have spaces).", "Hash Key ঠিক নেই (ফাঁকা জায়গা থাকতে পারে না)।")];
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
  const chosen = formData.get("gateway");
  const gateway = chosen === "moneybag" || chosen === "eps" ? chosen : "sslcommerz";
  const payer = formData.get("charge_payer") === "student" ? "student" : "institute";
  const percentText = String(formData.get("charge_percent") ?? "").trim().replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d)));
  const percent = percentText === "" ? 0 : Number(percentText);
  if (!/^\d{0,1}(\.\d{1,2})?$/.test(percentText) || !(percent >= 0 && percent <= 5)) {
    return { errors: { charge_percent: say("Enter from 0 to 5, such as 2 or 2.5.", "০ থেকে ৫-এর মধ্যে লিখুন, যেমন ২ বা ২.৫।") } };
  }
  if (payer === "student" && percent <= 0) return { errors: { charge_percent: say("When the student pays it, enter the gateway's rate.", "ছাত্র দিলে গেটওয়ের হার লিখুন।") } };

  const supabase = await createClient();
  const text = (name: string) => String(formData.get(name) ?? "");
  // EPS's own details first: choosing it below checks that they are all there.
  const eps =
    gateway === "eps"
      ? await supabase.rpc("save_eps_settings", {
          p_live: text("eps_mode") === "live",
          p_merchant_id: text("eps_merchant_id"),
          p_store_id: text("eps_store_id"),
          p_username: text("eps_username"),
          p_password: text("eps_password"),
          p_hash_key: text("eps_hash_key"),
        })
      : null;
  const { error } = eps?.error ? eps : await supabase.rpc("save_payment_gateway", {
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
        : gateway === "eps"
        ? { message: say("Enter all five of EPS's details before turning it on.", "চালু করার আগে EPS-এর পাঁচটা তথ্যই দিন।") }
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

export type TestState = { message: string; tone: "ok" | "bad" } | undefined;

// Signs in to EPS with the saved details, through its edge function, which holds them and checks
// that this is a super admin. It proves the user name, password and hash key; the merchant and
// store ID are first used when a payment is opened.
export async function testEps(): Promise<TestState> {
  await requireRole(CAN.manageSettings);
  const supabase = await createClient();
  const { data } = await supabase.functions.invoke("eps-callback", { body: { test: true } });
  const answer = (data ?? {}) as { ok?: boolean; live?: boolean; why?: string };
  if (answer.ok) {
    return {
      message: answer.live
        ? say("EPS (live) accepts the user name, password and hash key.", "EPS (live) User name, Password আর Hash Key মেনে নিয়েছে।")
        : say("EPS (sandbox) accepts the user name, password and hash key. Now try one payment.", "EPS (sandbox) User name, Password আর Hash Key মেনে নিয়েছে। এবার একটা পেমেন্ট করে দেখুন।"),
      tone: "ok",
    };
  }
  if (answer.ok === false && answer.why !== "unreachable") {
    return { message: say(`EPS did not accept the details. Check the user name, password and hash key, and whether they are for the sandbox or live. EPS says: ${answer.why ?? ""}`, `EPS তথ্যগুলো মানেনি। User name, Password আর Hash Key মিলিয়ে দেখুন, আর এগুলো sandbox না live-এর তাও। EPS বলছে: ${answer.why ?? ""}`), tone: "bad" };
  }
  return { message: say("EPS could not be reached. Please try again in a moment.", "EPS-এর সাথে যোগাযোগ হয়নি। একটু পরে আবার চেষ্টা করুন।"), tone: "bad" };
}
