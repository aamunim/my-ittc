"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth";
import { checkGeneral } from "@/lib/general-settings";
import { CAN } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";

export type GeneralState = { errors?: Record<string, string>; message?: string; saved?: boolean } | undefined;

export async function saveGeneral(_prev: GeneralState, formData: FormData): Promise<GeneralState> {
  await requireRole(CAN.manageSettings);
  const checked = checkGeneral({
    threshold: String(formData.get("threshold") ?? ""),
    partial: formData.get("partial") === "on",
    prefix: String(formData.get("prefix") ?? ""),
    lateOn: formData.get("late_on") === "on",
    lateAmount: String(formData.get("late_amount") ?? ""),
    lateDays: String(formData.get("late_days") ?? ""),
  });
  if (!checked.ok) return { errors: checked.errors };
  const supabase = await createClient();
  const { data, error } = await supabase.from("app_settings").update(checked.value).eq("id", true).select("id");
  // RLS lets only a super admin change the row; anyone else updates nothing.
  if (error || !data?.length) return { message: "সেভ করা যায়নি। আবার চেষ্টা করুন।" };
  revalidatePath("/settings");
  return { saved: true };
}
