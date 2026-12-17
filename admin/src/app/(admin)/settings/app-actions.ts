"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth";
import { CAN } from "@/lib/roles";
import { STEP_UP_MESSAGE, isStepUpError } from "@/lib/security";
import { createClient } from "@/lib/supabase/server";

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
  if (error || !data?.length) return { message: isStepUpError(error?.message) ? STEP_UP_MESSAGE : "সেভ করা যায়নি। আবার চেষ্টা করুন।" };
  revalidatePath("/settings");
  return { saved: true };
}
