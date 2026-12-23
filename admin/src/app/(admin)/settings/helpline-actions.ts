"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth";
import { parseHelpline } from "@/lib/helpline";
import { CAN } from "@/lib/roles";
import { stepUpMessage, isStepUpError } from "@/lib/security";
import { createClient } from "@/lib/supabase/server";
import { say } from "@/lib/say";

export type HelplineState = { message?: string; saved?: boolean } | undefined;

const failed = (error?: string): HelplineState => ({
  message: isStepUpError(error) ? stepUpMessage() : say("It could not be saved. Please try again.", "সেভ করা যায়নি। আবার চেষ্টা করুন।"),
});

// Adds a helpline number, or changes the one named by "id".
export async function saveHelpline(_prev: HelplineState, formData: FormData): Promise<HelplineState> {
  await requireRole(CAN.manageSettings);
  const parsed = parseHelpline(formData);
  if ("message" in parsed) return parsed;
  const id = String(formData.get("id") ?? "");
  const supabase = await createClient();
  const table = supabase.from("app_helplines");
  const { data, error } = id ? await table.update(parsed.value).eq("id", id).select("id") : await table.insert(parsed.value).select("id");
  // RLS lets only a super admin change the table.
  if (error || !data?.length) return failed(error?.message);
  revalidatePath("/settings");
  return { saved: true };
}

export async function deleteHelpline(_prev: HelplineState, formData: FormData): Promise<HelplineState> {
  await requireRole(CAN.manageSettings);
  const supabase = await createClient();
  const { data, error } = await supabase.from("app_helplines").delete().eq("id", String(formData.get("id") ?? "")).select("id");
  if (error || !data?.length) return failed(error?.message);
  revalidatePath("/settings");
  return { saved: true };
}
