"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth";
import type { PaperHit } from "@/lib/paper-check";
import { CAN } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Record a receipt's office copy as found: by its QR token, or by hand (its id). */
export async function checkPaper(input: { token?: string; receiptId?: string }): Promise<PaperHit | { error: true }> {
  await requireRole(CAN.takePayment);
  const token = typeof input.token === "string" ? input.token : undefined;
  const receiptId = typeof input.receiptId === "string" && UUID.test(input.receiptId) ? input.receiptId : undefined;
  if (!token === !receiptId) return { error: true };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("check_receipt_paper", token ? { p_token: token } : { p_receipt_id: receiptId });
  if (error || !data) return { error: true };
  revalidatePath("/counter/close");
  const hit = data as PaperHit;
  return hit.found ? { ...hit, amount: Number(hit.amount) } : hit;
}

/** Undo a check made by mistake. */
export async function uncheckPaper(receiptId: string): Promise<boolean> {
  await requireRole(CAN.takePayment);
  if (!UUID.test(receiptId)) return false;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("uncheck_receipt_paper", { p_receipt_id: receiptId });
  revalidatePath("/counter/close");
  return !error && data === true;
}
