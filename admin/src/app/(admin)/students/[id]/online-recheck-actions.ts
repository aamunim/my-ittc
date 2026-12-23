"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth";
import { CAN } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";
import { say } from "@/lib/say";

export type RecheckState = { message?: string; tone?: "ok" | "warn" | "bad" } | undefined;

const TRAN = /^ITTC[0-9A-F]{20}$/;
const TXN = /^[A-Za-z0-9_.:-]{4,100}$/;

// Asks Moneybag again about a payment that is not confirmed yet (through the moneybag-callback
// edge function, which holds the API key; it checks this staff member's token itself). Staff may
// paste the transaction ID from Moneybag's portal when none is known here.
export async function recheckOnline(tranId: string, studentId: string, _prev: RecheckState, formData: FormData): Promise<RecheckState> {
  await requireRole(CAN.takePayment);
  const txn = String(formData.get("transaction_id") ?? "").trim();
  if (!TRAN.test(tranId)) return { message: say("The payment was not found.", "পেমেন্টটা পাওয়া যায়নি।"), tone: "bad" };
  if (txn && !TXN.test(txn)) return { message: say("The transaction ID is not right.", "ট্রানজেকশন আইডি ঠিক নেই।"), tone: "bad" };
  const supabase = await createClient();
  const { data, error } = await supabase.functions.invoke("moneybag-callback", {
    body: txn ? { recheck: tranId, transaction_id: txn } : { recheck: tranId },
  });
  if (error && !data) return { message: say("Moneybag could not be reached. Please try again in a moment.", "Moneybag-এর সাথে যোগাযোগ হয়নি। একটু পরে আবার চেষ্টা করুন।"), tone: "bad" };
  const answer = (data ?? {}) as { status?: string; asked?: boolean };
  revalidatePath(`/students/${studentId}`);
  if (answer.status === "paid") return { message: say("Confirmed, and the receipt is made.", "নিশ্চিত হয়েছে, রসিদ হয়ে গেছে।"), tone: "ok" };
  if (answer.status === "failed" || answer.status === "cancelled") return { message: say("Moneybag says no money was taken.", "Moneybag বলছে টাকা কাটা হয়নি।"), tone: "warn" };
  if (answer.asked === false) return { message: say("No Moneybag transaction is known yet. Bring the transaction ID from their portal and enter it.", "Moneybag-এর কোনো ট্রানজেকশন এখনো জানা নেই। পোর্টাল থেকে ট্রানজেকশন আইডি এনে বসান।"), tone: "warn" };
  return { message: say("Moneybag has not confirmed it yet. Look again in a moment.", "Moneybag এখনো নিশ্চিত করেনি। একটু পরে আবার দেখুন।"), tone: "warn" };
}
