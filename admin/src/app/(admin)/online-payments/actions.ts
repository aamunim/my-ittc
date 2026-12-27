"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth";
import { type Gateway, gatewayName } from "@/lib/online-payments";
import { CAN } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";
import { say } from "@/lib/say";

export type RecheckState = { message?: string; tone?: "ok" | "warn" | "bad" } | undefined;

const TRAN = /^ITTC[0-9A-F]{20}$/;
const TXN = /^[A-Za-z0-9_.:-]{4,100}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const CALLBACKS = { sslcommerz: "sslcommerz-callback", moneybag: "moneybag-callback", eps: "eps-callback" } as const satisfies Record<Gateway, string>;

// Asks the payment's own gateway again about one that is not confirmed yet, through its edge
// function, which holds the gateway's secrets and checks this staff member's token itself. For
// Moneybag staff may paste the transaction ID from its portal when none is known here.
export async function recheckOnline(tranId: string, gateway: Gateway, studentId: string, _prev: RecheckState, formData: FormData): Promise<RecheckState> {
  await requireRole(CAN.takePayment);
  const name = gatewayName(gateway);
  const txn = gateway === "moneybag" ? String(formData.get("transaction_id") ?? "").trim() : "";
  if (!TRAN.test(tranId)) return { message: say("The payment was not found.", "পেমেন্টটা পাওয়া যায়নি।"), tone: "bad" };
  if (txn && !TXN.test(txn)) return { message: say("The transaction ID is not right.", "ট্রানজেকশন আইডি ঠিক নেই।"), tone: "bad" };
  const supabase = await createClient();
  const { data, error } = await supabase.functions.invoke(CALLBACKS[gateway], {
    body: txn ? { recheck: tranId, transaction_id: txn } : { recheck: tranId },
  });
  // Even without an answer something may have been recorded.
  if (UUID.test(studentId)) revalidatePath(`/students/${studentId}`);
  revalidatePath("/online-payments");
  if (error && !data) return { message: say(`${name} could not be reached. Please try again in a moment.`, `${name}-এর সাথে যোগাযোগ হয়নি। একটু পরে আবার চেষ্টা করুন।`), tone: "bad" };
  const answer = (data ?? {}) as { status?: string; asked?: boolean; mismatch?: boolean };
  if (answer.status === "paid") return { message: say("Confirmed, and the receipt is made.", "নিশ্চিত হয়েছে, রসিদ হয়ে গেছে।"), tone: "ok" };
  if (answer.mismatch) return { message: say("Money came in, but not the amount asked for, so no receipt was made. The office has to look at it.", "টাকা এসেছে, কিন্তু যত চাওয়া হয়েছিল তত নয়। তাই রসিদ হয়নি। অফিসকে দেখতে হবে।"), tone: "bad" };
  if (answer.status === "failed" || answer.status === "cancelled") return { message: say(`${name} says no money was taken.`, `${name} বলছে টাকা কাটা হয়নি।`), tone: "warn" };
  if (answer.asked === false) return { message: say("No Moneybag transaction is known yet. Bring the transaction ID from their portal and enter it.", "Moneybag-এর কোনো ট্রানজেকশন এখনো জানা নেই। পোর্টাল থেকে ট্রানজেকশন আইডি এনে বসান।"), tone: "warn" };
  return { message: say(`${name} has no confirmed payment for this. If the student's money was cut, look again in a while.`, `${name}-এ এর কোনো নিশ্চিত পেমেন্ট নেই। ছাত্রের টাকা কাটা গিয়ে থাকলে কিছুক্ষণ পরে আবার দেখুন।`), tone: "warn" };
}

export type ResolveState = { message?: string; values?: Record<string, string> } | undefined;

// A mismatch has been dealt with outside this page: what was done, for the record.
export async function resolveMismatch(id: string, _prev: ResolveState, formData: FormData): Promise<ResolveState> {
  await requireRole(CAN.approve);
  const note = String(formData.get("note") ?? "").trim().slice(0, 300);
  const values = { note };
  if (!UUID.test(id)) return { message: say("The payment was not found.", "পেমেন্টটা পাওয়া যায়নি।"), values };
  if (!note) return { message: say("Write what was done.", "কী করা হয়েছে লিখুন।"), values };
  const supabase = await createClient();
  const { error } = await supabase.rpc("resolve_online_mismatch", { p_id: id, p_note: note });
  if (error && error.message !== "nothing_to_resolve") return { message: say("It could not be saved. Please try again.", "সংরক্ষণ করা যায়নি। আবার চেষ্টা করুন।"), values };
  revalidatePath("/online-payments");
  revalidatePath("/");
  // Someone else was first: the page now shows what they wrote.
  return undefined;
}
