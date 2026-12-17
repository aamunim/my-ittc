"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth";
import { CAN } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";

export type SignOutState = { message?: string; done?: string } | undefined;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Sign a staff member out of every device at once (a lost phone, a doubt). They can sign in
// again with their password and code; to keep them out, switch their access off on the staff page.
export async function signOutEverywhere(userId: string, name: string): Promise<SignOutState> {
  await requireRole(CAN.manageStaff);
  if (!UUID.test(userId)) return { message: "স্টাফকে পাওয়া যায়নি।" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("sign_out_staff", { p_user: userId });
  if (error) return { message: "বের করা যায়নি। আবার চেষ্টা করুন।" };
  revalidatePath("/security");
  return { done: `${name}-কে সব ডিভাইস থেকে বের করা হয়েছে।` };
}
