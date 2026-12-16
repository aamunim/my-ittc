"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth";
import { CAN } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";

// The email server lives in Supabase's dashboard; this only records that it was set up.
export async function markSmtp(formData: FormData): Promise<void> {
  await requireRole(CAN.manageSettings);
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_smtp_confirmed", { p_done: formData.get("done") === "1" });
  if (error) throw new Error(error.message);
  revalidatePath("/settings");
}
