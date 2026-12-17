"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth";
import { requestInfo } from "@/lib/auth-events";
import { parseMoneyLimits } from "@/lib/money-safety";
import { CAN } from "@/lib/roles";
import { STEP_UP_MESSAGE, isStepUpError } from "@/lib/security";
import { createClient } from "@/lib/supabase/server";

export type SecurityState = { message?: string; saved?: string; errors?: Record<string, string>; values?: Record<string, string> } | undefined;

const ERRORS: Record<string, [string | null, string]> = {
  invalid_idle: ["idle", "লকের সময় ৫ থেকে ২৪০ মিনিটের মধ্যে হবে।"],
  invalid_hours: ["hours", "সেশন ১ থেকে ২৪ ঘণ্টার মধ্যে হবে।"],
  invalid_limit: [null, "সীমার অঙ্ক ঠিক নেই।"],
  invalid_ip: ["cidr", "IP ঠিক নেই। যেমন 203.0.113.10 বা 203.0.113.0/28।"],
  too_wide: ["cidr", "এত বড় পরিসর দেওয়া যায় না (IPv4-এ /16-এর চেয়ে ছোট, IPv6-এ /48)।"],
  invalid_label: ["label", "একটা নাম দিন, যেমন: অফিস।"],
  duplicate_ip: ["cidr", "এই IP আগেই তালিকায় আছে।"],
  would_lock_out: [null, "এতে আপনি নিজেই আটকে যাবেন: আপনার এখনকার IP তালিকায় নেই। আগে নিজের IP যোগ করুন।"],
  not_found: [null, "এটি আর তালিকায় নেই। পাতাটি আবার খুলুন।"],
};

function failed(message: string, values?: Record<string, string>): SecurityState {
  if (isStepUpError(message)) return { message: STEP_UP_MESSAGE, values };
  const k = Object.keys(ERRORS).find((x) => message.includes(x));
  if (!k) return { message: "সেভ করা যায়নি। আবার চেষ্টা করুন।", values };
  const [field, text] = ERRORS[k];
  return field ? { errors: { [field]: text }, values } : { message: text, values };
}

const int = (v: FormDataEntryValue | null) => Number.parseInt(String(v ?? ""), 10);

export async function saveSessionSettings(_prev: SecurityState, formData: FormData): Promise<SecurityState> {
  await requireRole(CAN.manageSettings);
  const supabase = await createClient();
  const { error } = await supabase.rpc("save_security_settings", {
    p_idle_cashier: int(formData.get("idle_cashier")),
    p_idle_other: int(formData.get("idle_other")),
    p_max_hours: int(formData.get("hours")),
    p_step_up: formData.get("step_up") === "on",
  });
  if (error) return failed(error.message);
  revalidatePath("/settings");
  return { saved: "সেশনের নিয়ম সেভ হয়েছে। নতুন নিয়ম সবার পরের পাতা খোলা থেকে চলবে।" };
}

export async function addAllowedIp(_prev: SecurityState, formData: FormData): Promise<SecurityState> {
  await requireRole(CAN.manageSettings);
  const cidr = String(formData.get("cidr") ?? "").trim();
  const label = String(formData.get("label") ?? "").trim().replace(/\s+/g, " ");
  const values = { cidr, label };
  if (!cidr) return { errors: { cidr: "IP লিখুন।" }, values };
  if (!label) return { errors: { label: ERRORS.invalid_label[1] }, values };
  const supabase = await createClient();
  const { error } = await supabase.rpc("add_allowed_ip", { p_cidr: cidr, p_label: label.slice(0, 60) });
  if (error) return failed(error.message, values);
  revalidatePath("/settings");
  return { saved: `${label} (${cidr}) তালিকায় যোগ হয়েছে।` };
}

export async function removeAllowedIp(_prev: SecurityState, formData: FormData): Promise<SecurityState> {
  await requireRole(CAN.manageSettings);
  const id = String(formData.get("id") ?? "");
  const { ip } = await requestInfo();
  const supabase = await createClient();
  const { error } = await supabase.rpc("remove_allowed_ip", { p_id: id, p_current_ip: ip });
  if (error) return failed(error.message);
  revalidatePath("/settings");
  return { saved: "তালিকা থেকে সরানো হয়েছে।" };
}

export async function setIpLock(_prev: SecurityState, formData: FormData): Promise<SecurityState> {
  await requireRole(CAN.manageSettings);
  const enabled = formData.get("enabled") === "1";
  const { ip } = await requestInfo();
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_ip_lock", { p_enabled: enabled, p_current_ip: ip });
  if (error) return failed(error.message);
  revalidatePath("/settings");
  return {
    saved: enabled
      ? "চালু হয়েছে। এখন শুধু তালিকার জায়গা থেকে প্যানেল খুলবে (এক মিনিটের মধ্যে সবখানে কার্যকর)।"
      : "বন্ধ হয়েছে। এখন যেকোনো জায়গা থেকে প্যানেল খোলা যাবে।",
  };
}

export async function saveMoneyLimits(_prev: SecurityState, formData: FormData): Promise<SecurityState> {
  await requireRole(CAN.manageSettings);
  const values = Object.fromEntries(
    ["refund", "cancel", "discount", "start", "end"].map((k) => [k, String(formData.get(k) ?? "").slice(0, 40)]),
  );
  const { limits, errors } = parseMoneyLimits(values);
  if (!limits) return { errors, values };
  const supabase = await createClient();
  const { error } = await supabase.rpc("save_money_limits", {
    p_refund_limit: limits.refundLimit,
    p_cancel_limit: limits.cancelLimit,
    p_large_discount: limits.largeDiscount,
    p_office_start: limits.officeStart,
    p_office_end: limits.officeEnd,
  });
  if (error) {
    if (error.message.includes("invalid_hours")) return { errors: { hours: "অফিস শুরুর সময় শেষের আগে হবে।" }, values };
    return failed(error.message, values);
  }
  revalidatePath("/settings");
  return { saved: "টাকার সীমা আর অফিস সময় সেভ হয়েছে।" };
}
