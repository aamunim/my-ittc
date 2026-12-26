"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { Database } from "@/lib/database.types";
import { requireRole } from "@/lib/auth";
import { feeActionError, isReferenceUsed } from "@/lib/fee-errors";
import { METHOD_NAMES } from "@/lib/labels";
import { parseAmount } from "@/lib/money";
import { CAN } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";
import { say } from "@/lib/say";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Method = Database["public"]["Enums"]["payment_method"];

export type PaymentState =
  | { errors?: Record<string, string>; message?: string; values?: Record<string, string> }
  | undefined;

// Take money at the counter; on success, straight to the receipt.
export async function takePayment(studentId: string, _prev: PaymentState, formData: FormData): Promise<PaymentState> {
  await requireRole(CAN.takePayment);
  const values: Record<string, string> = {};
  for (const [k, v] of formData.entries()) if (typeof v === "string" && !k.startsWith("$")) values[k] = v;
  const get = (k: string) => (values[k] ?? "").trim();

  const errors: Record<string, string> = {};
  const amount = parseAmount(get("amount"));
  if (amount === null) errors.amount = say("Enter the amount (digits only, up to two decimals).", "টাকার পরিমাণ লিখুন (শুধু সংখ্যা, দুই দশমিক পর্যন্ত)।");
  const method = get("method") as Method;
  if (!Object.hasOwn(METHOD_NAMES, method) || method === "online") errors.method = say("Choose a method.", "মাধ্যম বাছুন।");
  const reference = get("reference").slice(0, 80);
  if (method !== "cash" && method !== "other" && !reference && !errors.method)
    errors.reference = say("Enter the bKash or bank transaction number (TrxID).", "বিকাশ/ব্যাংকের লেনদেন নম্বর (TrxID) লিখুন।");
  const installment = get("installment_id");
  if (installment && !UUID.test(installment)) errors.installment_id = say("Choose an instalment.", "কিস্তি বাছুন।");
  const requestId = get("request_id");
  if (!UUID.test(studentId)) return { message: say("The student was not found.", "স্টুডেন্টকে পাওয়া যায়নি।"), values };
  if (!UUID.test(requestId)) return { message: say("Open the page again and retry.", "পাতাটি আবার খুলে চেষ্টা করুন।"), values };
  if (Object.keys(errors).length) return { errors, values };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("record_payment", {
    p_student_id: studentId,
    p_amount: amount!,
    p_method: method,
    p_reference: reference || undefined,
    p_note: get("note").slice(0, 300) || undefined,
    p_installment_id: installment || undefined,
    p_client_request_id: requestId,
  });
  if (error) {
    if (error.message === "amount_exceeds_due") return { errors: { amount: feeActionError(error) }, values };
    if (isReferenceUsed(error)) return { errors: { reference: feeActionError(error) }, values };
    return { message: feeActionError(error), values };
  }
  const receiptId = (data as { receipt_id?: string } | null)?.receipt_id;
  if (!receiptId) return { message: say("The receipt was not found. Look on the student's page.", "রসিদ পাওয়া যায়নি। স্টুডেন্টের পাতায় দেখুন।"), values };
  revalidatePath("/", "layout");
  // With "print by itself" on, the receipt page prints and then comes back here.
  redirect(`/receipts/${receiptId}?new=1${get("auto_next") === "1" ? "&next=1" : ""}`);
}
