"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth";
import { feeActionError } from "@/lib/fee-errors";
import { parseAmount, toAsciiDigits } from "@/lib/money";
import { CAN } from "@/lib/roles";
import { say } from "@/lib/say";
import { createClient } from "@/lib/supabase/server";

export type ServiceState = { message?: string; saved?: boolean } | undefined;

// Adds a service, or changes the one named by "id". Receipts already given keep their price.
export async function saveService(_prev: ServiceState, formData: FormData): Promise<ServiceState> {
  await requireRole(CAN.editFees);
  const get = (k: string) => String(formData.get(k) ?? "").trim();
  const price = parseAmount(get("price"));
  if (!get("name_bn")) return { message: say("Write the name in Bangla.", "বাংলায় নাম লিখুন।") };
  if (price === null) return { message: say("Enter the price (digits only, up to two decimals).", "দাম লিখুন (শুধু সংখ্যা, দুই দশমিক পর্যন্ত)।") };
  const order = Number.parseInt(toAsciiDigits(get("sort_order")), 10);
  const supabase = await createClient();
  const { error } = await supabase.rpc("save_service", {
    p_id: get("id") || null,
    p_name_bn: get("name_bn"),
    p_name_en: get("name_en"),
    p_price: price,
    p_active: formData.get("active") === "on",
    p_sort_order: Number.isInteger(order) && order >= 0 && order <= 9999 ? order : undefined,
  });
  if (error) return { message: feeActionError(error) };
  revalidatePath("/fees");
  revalidatePath("/counter");
  return { saved: true };
}
