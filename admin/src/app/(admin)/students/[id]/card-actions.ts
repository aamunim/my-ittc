"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { CAN } from "@/lib/roles";
import { isRevokeReason } from "@/lib/scan-types";
import { createClient } from "@/lib/supabase/server";

export type CardFormState =
  | { errors?: Record<string, string>; message?: string; done?: string; values?: Record<string, string> }
  | undefined;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Revoke the student's live ID card; with then=print, go on to print the new one. */
export async function revokeCard(studentId: string, _prev: CardFormState, formData: FormData): Promise<CardFormState> {
  await requireRole(CAN.idCards);
  if (!UUID.test(studentId)) return { message: "স্টুডেন্ট পাওয়া যায়নি।" };
  const reason = String(formData.get("reason") ?? "");
  const note = String(formData.get("note") ?? "").trim();
  const values = { reason, note };
  const errors: Record<string, string> = {};
  if (!isRevokeReason(reason)) errors.reason = "কারণ বেছে নিন।";
  if (note.length > 200) errors.note = "২০০ অক্ষরের মধ্যে লিখুন।";
  if (reason === "other" && !note) errors.note = "কারণটা লিখে দিন।";
  if (Object.keys(errors).length) return { errors, values };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("revoke_student_card", {
    p_student_id: studentId,
    p_reason: reason,
    p_note: note || undefined,
  });
  if (error) return { message: "কার্ড বাতিল করা যায়নি। আবার চেষ্টা করুন।", values };
  revalidatePath(`/students/${studentId}`);
  if (formData.get("then") === "print") redirect(`/id-cards?student=${studentId}`);
  return {
    done: data
      ? `কার্ড নং ${data.toLocaleString("bn-BD")} বাতিল হয়েছে। এটা স্ক্যান করলে এখন "বাতিল কার্ড" দেখাবে।`
      : "চালু কোনো কার্ড ছিল না।",
  };
}
