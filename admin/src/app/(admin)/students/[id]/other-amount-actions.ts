"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth";
import { feeActionError } from "@/lib/fee-errors";
import { CAN } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";

export type OtherAmountState = { message?: string; done?: "on" | "off" } | undefined;

// Lets this student pay an amount of their own online, once or until turned off.
export async function setOtherAmount(studentId: string, _prev: OtherAmountState, formData: FormData): Promise<OtherAmountState> {
  await requireRole(CAN.editFees);
  const allow = formData.get("allow") === "1";
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_other_amount", {
    p_student_id: studentId,
    p_allow: allow,
    p_once: formData.get("until") !== "off",
    p_note: String(formData.get("note") ?? "").slice(0, 200) || undefined,
  });
  if (error) return { message: feeActionError(error) };
  revalidatePath(`/students/${studentId}`);
  return { done: allow ? "on" : "off" };
}
