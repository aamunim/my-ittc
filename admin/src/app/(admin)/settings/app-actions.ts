"use server";

import { revalidatePath } from "next/cache";
import { appVersion } from "@/lib/app-version";
import { requireRole } from "@/lib/auth";
import { CAN } from "@/lib/roles";
import { stepUpMessage, isStepUpError } from "@/lib/security";
import { createClient } from "@/lib/supabase/server";
import { say } from "@/lib/say";

export type AppLoginSettingsState = { message?: string; saved?: boolean } | undefined;

// The student app's ways in: the roll number and password, and (while that is on) the SMS code
// as a second way. With password sign-in off the app uses the SMS code, whatever the second says.
export async function saveAppLogin(_prev: AppLoginSettingsState, formData: FormData): Promise<AppLoginSettingsState> {
  await requireRole(CAN.manageSettings);
  const value = {
    app_password_login: formData.get("password") === "on",
    app_otp_with_password: formData.get("otp") === "on",
  };
  const supabase = await createClient();
  const { data, error } = await supabase.from("app_settings").update(value).eq("id", true).select("id");
  // RLS lets only a super admin change the row; anyone else updates nothing.
  if (error || !data?.length) return { message: isStepUpError(error?.message) ? stepUpMessage() : say("It could not be saved. Please try again.", "সেভ করা যায়নি। আবার চেষ্টা করুন।") };
  revalidatePath("/settings");
  return { saved: true };
}

export type AppFeesState = { message?: string; saved?: boolean } | undefined;

// Whether the students' app covers the fee amounts and leaves the totals out.
export async function saveAppFees(_prev: AppFeesState, formData: FormData): Promise<AppFeesState> {
  await requireRole(CAN.manageSettings);
  const supabase = await createClient();
  const { data, error } = await supabase.from("app_settings").update({ app_hide_fees: formData.get("hide") === "on" }).eq("id", true).select("id");
  if (error || !data?.length) return { message: isStepUpError(error?.message) ? stepUpMessage() : say("It could not be saved. Please try again.", "সেভ করা যায়নি। আবার চেষ্টা করুন।") };
  revalidatePath("/settings");
  return { saved: true };
}

export type AppVersionState = { message?: string; saved?: boolean; value?: string } | undefined;

// The oldest version of the app that still works. An older one asks its user to update.
export async function saveAppVersion(_prev: AppVersionState, formData: FormData): Promise<AppVersionState> {
  await requireRole(CAN.manageSettings);
  const value = String(formData.get("version") ?? "").slice(0, 12);
  const version = appVersion(value);
  if (version === null) return { value, message: say("Enter the number in brackets after the version, such as 1571.", "সংস্করণের পাশে ব্র্যাকেটের নম্বরটা লিখুন, যেমন 1571।") };
  if (version > 1 && formData.get("sure") !== "on") return { value, message: say("Tick the box to say you have checked the number.", "নম্বরটা মিলিয়ে দেখেছেন, সেই ঘরে টিক দিন।") };
  const supabase = await createClient();
  const { data, error } = await supabase.from("app_settings").update({ app_min_version: version }).eq("id", true).select("id");
  if (error || !data?.length) return { value, message: isStepUpError(error?.message) ? stepUpMessage() : say("It could not be saved. Please try again.", "সেভ করা যায়নি। আবার চেষ্টা করুন।") };
  revalidatePath("/settings");
  return { saved: true };
}
