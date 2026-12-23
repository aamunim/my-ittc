"use server";

import { stepUpMessage, isStepUpError } from "@/lib/security";
import { revalidatePath, updateTag } from "next/cache";
import { requireRole } from "@/lib/auth";
import { type InstitutionInput, checkInstitution } from "@/lib/institution";
import { INSTITUTION_TAG } from "@/lib/institution-load";
import { CAN } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";
import { say } from "@/lib/say";

export type InstitutionState = { errors?: Record<string, string>; message?: string; saved?: boolean } | undefined;

const field = (fd: FormData, k: string) => String(fd.get(k) ?? "");

export async function saveInstitution(_prev: InstitutionState, formData: FormData): Promise<InstitutionState> {
  await requireRole(CAN.manageSettings);
  const input: InstitutionInput = {
    name_bn: field(formData, "name_bn"),
    name_en: field(formData, "name_en"),
    address: field(formData, "address"),
    phone: field(formData, "phone"),
    web: field(formData, "web"),
    receipt_footer: field(formData, "receipt_footer"),
    logo: field(formData, "logo"),
  };
  const checked = checkInstitution(input);
  if (!checked.ok) return { errors: checked.errors };
  const v = checked.value;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("app_settings")
    .update({
      institution_name_bn: v.name_bn,
      institution_name_en: v.name_en,
      institution_address: v.address,
      institution_phone: v.phone,
      institution_web: v.web,
      receipt_footer: v.receipt_footer,
      institution_logo: v.logo,
    })
    .eq("id", true)
    .select("id");
  // RLS lets only a super admin change the row; anyone else updates nothing.
  if (error || !data?.length) return { message: isStepUpError(error?.message) ? stepUpMessage() : say("It could not be saved. Please try again.", "সেভ করা যায়নি। আবার চেষ্টা করুন।") };

  updateTag(INSTITUTION_TAG);
  revalidatePath("/settings");
  revalidatePath("/receipts", "layout");
  return { saved: true };
}
