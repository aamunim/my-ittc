"use server";

import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Note one print of a receipt; the next print of it is stamped a duplicate.
export async function logReceiptPrint(receiptId: string): Promise<number | null> {
  await requireStaff();
  if (!UUID.test(receiptId)) return null;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("log_receipt_print", { p_receipt_id: receiptId });
  return error ? null : (data as number);
}
