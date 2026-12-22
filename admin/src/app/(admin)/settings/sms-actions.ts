"use server";

import { STEP_UP_MESSAGE, isStepUpError } from "@/lib/security";
import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth";
import { CAN } from "@/lib/roles";
import { validUrlTemplate } from "@/lib/sms";
import { createClient } from "@/lib/supabase/server";

export type SmsSettingsState = { errors?: Record<string, string>; message?: string; saved?: string } | undefined;

const ERRORS: Record<string, [string, string]> = {
  invalid_url_template: ["url", "ঠিকানা http বা https দিয়ে শুরু হবে, আর এতে {to} ও {message} থাকতে হবে।"],
  invalid_template: ["template", "বার্তা লিখুন (৬০০ অক্ষরের মধ্যে)।"],
  invalid_api_key: ["api_key", "API key ৩০০ অক্ষরের বেশি নয়।"],
  sms_not_ready: ["", "চালু করার আগে প্রোভাইডারের ঠিকানা আর API key দিন।"],
  invalid_phone: ["test_phone", "একটা বাংলাদেশি মোবাইল নম্বর লিখুন, যেমন 01712345678।"],
  sms_off: ["", "আগে SMS চালু করে সেভ করুন।"],
};

// An error we have no words for carries its code, to say what went wrong when it is reported.
function known(message: string, code?: string): SmsSettingsState {
  if (isStepUpError(message)) return { message: STEP_UP_MESSAGE };
  const k = Object.keys(ERRORS).find((x) => message.includes(x));
  if (!k) return { message: `সেভ করা যায়নি। আবার চেষ্টা করুন।${code ? ` (ত্রুটি কোড: ${code})` : ""}` };
  const [field, text] = ERRORS[k];
  return field ? { errors: { [field]: text } } : { message: text };
}

// The API key goes straight to the database (Vault) and is never sent back to the browser.
export async function saveSmsSettings(_prev: SmsSettingsState, formData: FormData): Promise<SmsSettingsState> {
  await requireRole(CAN.manageSettings);
  const get = (k: string) => String(formData.get(k) ?? "").trim();
  const url = get("url");
  const template = get("template");
  const errors: Record<string, string> = {};
  if (url && !validUrlTemplate(url)) errors.url = ERRORS.invalid_url_template[1];
  if (!template || template.length > 600) errors.template = ERRORS.invalid_template[1];
  if (Object.keys(errors).length) return { errors };
  const supabase = await createClient();
  const { error } = await supabase.rpc("save_sms_settings", {
    p_enabled: formData.get("enabled") === "on",
    p_url_template: url || null,
    p_method: get("method") === "POST" ? "POST" : "GET",
    p_sender_id: get("sender_id") || null,
    p_success_match: get("success") || null,
    p_country_code: formData.get("country_code") !== "local",
    p_template: template,
    p_api_key: get("api_key") || undefined,
  });
  if (error) return known(error.message, error.code);
  revalidatePath("/settings");
  return { saved: "সেভ হয়েছে।" };
}

// One test message to a number, sent at once through the edge function.
export async function sendTestSms(_prev: SmsSettingsState, formData: FormData): Promise<SmsSettingsState> {
  await requireRole(CAN.manageSettings);
  const phone = String(formData.get("test_phone") ?? "").trim();
  const supabase = await createClient();
  const { data: batch, error } = await supabase.rpc("queue_test_sms", { p_phone: phone, p_body: "MY ITTC: SMS পরীক্ষা। এই বার্তা পেলে SMS ঠিকমতো কাজ করছে।" });
  if (error || !batch) return known(error?.message ?? "", error?.code);
  const { data, error: sendError } = await supabase.functions.invoke("sms-send", { body: { batch_id: batch, limit: 1 } });
  if (sendError) return { message: "পরীক্ষার বার্তা পাঠানো যায়নি: SMS পাঠানোর ফাংশন সাড়া দেয়নি। ডাটাবেস deploy হয়েছে কি না দেখুন।" };
  const r = data as { sent?: number; failed?: number };
  revalidatePath("/settings");
  if (r.sent) return { saved: "পরীক্ষার বার্তা প্রোভাইডার নিয়েছে। ফোনে এসেছে কি না দেখুন।" };
  const { data: row } = await supabase.from("sms_messages").select("provider_response").eq("batch_id", batch).maybeSingle();
  return { message: `প্রোভাইডার বার্তা নেয়নি। তাদের উত্তর: ${row?.provider_response ?? "পাওয়া যায়নি"}` };
}
