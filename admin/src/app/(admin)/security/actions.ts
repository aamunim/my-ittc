"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth";
import { CAN } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";
import { say } from "@/lib/say";

export type SignOutState = { message?: string; done?: string } | undefined;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Sign a staff member out of every device at once (a lost phone, a doubt). They can sign in
// again with their password and code; to keep them out, switch their access off on the staff page.
export async function signOutEverywhere(userId: string, name: string): Promise<SignOutState> {
  await requireRole(CAN.manageStaff);
  if (!UUID.test(userId)) return { message: say("The staff member was not found.", "স্টাফকে পাওয়া যায়নি।") };
  const supabase = await createClient();
  const { error } = await supabase.rpc("sign_out_staff", { p_user: userId });
  if (error) return { message: say("They could not be signed out. Please try again.", "বের করা যায়নি। আবার চেষ্টা করুন।") };
  revalidatePath("/security");
  return { done: say(`${name} has been signed out of all devices.`, `${name}-কে সব ডিভাইস থেকে বের করা হয়েছে।`) };
}

export type CheckState = { message?: string; done?: string } | undefined;

// Run the nightly check of the books now (at most once a minute).
export async function checkIntegrityNow(): Promise<CheckState> {
  await requireRole(CAN.manageStaff);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("check_integrity_now");
  if (error) {
    if (error.message.includes("too_soon")) return { message: say("It cannot be checked again within a minute. Press again in a moment.", "এক মিনিটের মধ্যে আবার যাচাই করা যায় না। একটু পরে চাপুন।") };
    return { message: say("The check did not work. Please try again.", "যাচাই করা যায়নি। আবার চেষ্টা করুন।") };
  }
  revalidatePath("/security");
  revalidatePath("/");
  const ok = (data as { ok?: boolean } | null)?.ok;
  return { done: ok ? say("Check finished: everything matches.", "যাচাই শেষ: সব মিলেছে।") : say("Check finished: something does not match. See below.", "যাচাই শেষ: গরমিল পাওয়া গেছে। নিচে দেখুন।") };
}
