"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth";
import { requestInfo } from "@/lib/auth-events";
import { parseMoneyLimits } from "@/lib/money-safety";
import { CAN } from "@/lib/roles";
import { stepUpMessage, isStepUpError } from "@/lib/security";
import { createClient } from "@/lib/supabase/server";
import { say } from "@/lib/say";

export type SecurityState = { message?: string; saved?: string; errors?: Record<string, string>; values?: Record<string, string> } | undefined;

const ERRORS: Record<string, [string | null, string]> = {
  get invalid_idle(): [string | null, string] {
    return ["idle", say("The lock time must be from 5 to 240 minutes.", "লকের সময় ৫ থেকে ২৪০ মিনিটের মধ্যে হবে।")];
  },
  get invalid_hours(): [string | null, string] {
    return ["hours", say("The session must be from 1 to 24 hours.", "সেশন ১ থেকে ২৪ ঘণ্টার মধ্যে হবে।")];
  },
  get invalid_limit(): [string | null, string] {
    return [null, say("The limit is not right.", "সীমার অঙ্ক ঠিক নেই।")];
  },
  get invalid_ip(): [string | null, string] {
    return ["cidr", say("The IP is not right. For example 203.0.113.10 or 203.0.113.0/28.", "IP ঠিক নেই। যেমন 203.0.113.10 বা 203.0.113.0/28।")];
  },
  get too_wide(): [string | null, string] {
    return ["cidr", say("The range is too large (IPv4 must be smaller than /16, IPv6 than /48).", "এত বড় পরিসর দেওয়া যায় না (IPv4-এ /16-এর চেয়ে ছোট, IPv6-এ /48)।")];
  },
  get invalid_label(): [string | null, string] {
    return ["label", say("Give it a name, such as: Office.", "একটা নাম দিন, যেমন: অফিস।")];
  },
  get duplicate_ip(): [string | null, string] {
    return ["cidr", say("This IP is already on the list.", "এই IP আগেই তালিকায় আছে।")];
  },
  get would_lock_out(): [string | null, string] {
    return [null, say("This would lock you out: your present IP is not on the list. Add your own IP first.", "এতে আপনি নিজেই আটকে যাবেন: আপনার এখনকার IP তালিকায় নেই। আগে নিজের IP যোগ করুন।")];
  },
  get not_found(): [string | null, string] {
    return [null, say("This is no longer on the list. Open the page again.", "এটি আর তালিকায় নেই। পাতাটি আবার খুলুন।")];
  },
};

function failed(message: string, values?: Record<string, string>): SecurityState {
  if (isStepUpError(message)) return { message: stepUpMessage(), values };
  const k = Object.keys(ERRORS).find((x) => message.includes(x));
  if (!k) return { message: say("It could not be saved. Please try again.", "সেভ করা যায়নি। আবার চেষ্টা করুন।"), values };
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
  return { saved: say("The session rules are saved. They apply to everyone from the next page they open.", "সেশনের নিয়ম সেভ হয়েছে। নতুন নিয়ম সবার পরের পাতা খোলা থেকে চলবে।") };
}

export async function addAllowedIp(_prev: SecurityState, formData: FormData): Promise<SecurityState> {
  await requireRole(CAN.manageSettings);
  const cidr = String(formData.get("cidr") ?? "").trim();
  const label = String(formData.get("label") ?? "").trim().replace(/\s+/g, " ");
  const values = { cidr, label };
  if (!cidr) return { errors: { cidr: say("Enter the IP.", "IP লিখুন।") }, values };
  if (!label) return { errors: { label: ERRORS.invalid_label[1] }, values };
  const supabase = await createClient();
  const { error } = await supabase.rpc("add_allowed_ip", { p_cidr: cidr, p_label: label.slice(0, 60) });
  if (error) return failed(error.message, values);
  revalidatePath("/settings");
  return { saved: say(`${label} (${cidr}) added to the list.`, `${label} (${cidr}) তালিকায় যোগ হয়েছে।`) };
}

export async function removeAllowedIp(_prev: SecurityState, formData: FormData): Promise<SecurityState> {
  await requireRole(CAN.manageSettings);
  const id = String(formData.get("id") ?? "");
  const { ip } = await requestInfo();
  const supabase = await createClient();
  const { error } = await supabase.rpc("remove_allowed_ip", { p_id: id, p_current_ip: ip });
  if (error) return failed(error.message);
  revalidatePath("/settings");
  return { saved: say("Taken off the list.", "তালিকা থেকে সরানো হয়েছে।") };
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
      ? say("Turned on. The panel now opens only from the places on the list (everywhere within a minute).", "চালু হয়েছে। এখন শুধু তালিকার জায়গা থেকে প্যানেল খুলবে (এক মিনিটের মধ্যে সবখানে কার্যকর)।")
      : say("Turned off. The panel now opens from anywhere.", "বন্ধ হয়েছে। এখন যেকোনো জায়গা থেকে প্যানেল খোলা যাবে।"),
  };
}

/** Does the list hold for the website's staff pages too? */
export async function setIpLockWebsite(_prev: SecurityState, formData: FormData): Promise<SecurityState> {
  await requireRole(CAN.manageSettings);
  const enabled = formData.get("website") === "1";
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_ip_lock_website", { p_enabled: enabled });
  if (error) return failed(error.message);
  revalidatePath("/settings");
  return {
    saved: enabled
      ? say("The website's Staff only now follows the list too, within a minute.", "ওয়েবসাইটের Staff only-ও এখন তালিকা মেনে চলবে, এক মিনিটের মধ্যে।")
      : say("The website's Staff only opens from anywhere.", "ওয়েবসাইটের Staff only যেকোনো জায়গা থেকে খুলবে।"),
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
    if (error.message.includes("invalid_hours")) return { errors: { hours: say("Office hours must start before they end.", "অফিস শুরুর সময় শেষের আগে হবে।") }, values };
    return failed(error.message, values);
  }
  revalidatePath("/settings");
  return { saved: say("The money limits and office hours are saved.", "টাকার সীমা আর অফিস সময় সেভ হয়েছে।") };
}
