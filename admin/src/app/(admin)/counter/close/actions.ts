"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth";
import { type CashNotes, DENOMINATIONS, cleanNotes, parseCount, parseLoose } from "@/lib/cash-close";
import { CAN } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";
import { say } from "@/lib/say";

export type CloseState = { errors?: Record<string, string>; message?: string; saved?: boolean; values?: Record<string, string> } | undefined;

export async function closeCash(_prev: CloseState, formData: FormData): Promise<CloseState> {
  await requireRole(CAN.takePayment);
  const values: Record<string, string> = {};
  for (const [k, v] of formData.entries()) if (typeof v === "string" && !k.startsWith("$")) values[k] = v;
  const get = (k: string) => (values[k] ?? "").trim();

  const errors: Record<string, string> = {};
  const opening = parseLoose(get("opening"));
  if (opening === null) errors.opening = say("Enter the amount (digits only).", "টাকার অঙ্ক লিখুন (শুধু সংখ্যা)।");
  const notes: CashNotes = {};
  for (const d of DENOMINATIONS) {
    const n = parseCount(get(`n${d}`));
    if (n === null) errors[`n${d}`] = say("A whole number", "পুরো সংখ্যা");
    else notes[`${d}`] = n;
  }
  const loose = parseLoose(get("loose"));
  if (loose === null) errors.loose = say("An amount", "টাকার অঙ্ক");
  else notes.loose = loose;
  if (Object.keys(errors).length) return { errors, values };

  const supabase = await createClient();
  const { error } = await supabase.rpc("close_cash", {
    p_opening: opening!,
    p_notes: cleanNotes(notes),
    p_note: get("note").slice(0, 300) || undefined,
  });
  if (error) return { message: say("It could not be sent. Please try again.", "জমা দেওয়া যায়নি। আবার চেষ্টা করুন।"), values };
  revalidatePath("/counter/close");
  return { saved: true, values };
}
