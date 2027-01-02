"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { checkDesign, isSignatureDataUrl } from "@/lib/id-card";
import { CAN } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";
import { say } from "@/lib/say";

export type DesignState = { errors?: Record<string, string>; message?: string } | undefined;

export async function saveDesign(_prev: DesignState, formData: FormData): Promise<DesignState> {
  await requireRole(CAN.idCards);
  let college: unknown;
  try {
    college = JSON.parse(String(formData.get("college") ?? "{}"));
  } catch {
    college = {};
  }
  const checked = checkDesign({
    style: String(formData.get("style") ?? ""),
    college,
    orientation: String(formData.get("orientation") ?? ""),
    color: String(formData.get("color") ?? ""),
    title: String(formData.get("title") ?? ""),
    valid_until: String(formData.get("valid_until") ?? ""),
    rules: String(formData.get("rules") ?? ""),
    signature_label: String(formData.get("signature_label") ?? ""),
    show: formData.getAll("show").map(String),
  });
  if (!checked.ok) return { errors: checked.errors };
  const signature = String(formData.get("signature") ?? "");
  if (signature && !isSignatureDataUrl(signature)) return { errors: { signature: say("The signature picture could not be used. Give a small PNG or JPG.", "সইয়ের ছবিটা নেওয়া গেল না। ছোট PNG বা JPG দিন।") } };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("id_card_design")
    .update({ config: checked.design, signature: signature || null })
    .eq("id", true)
    .select("id");
  if (error || !data?.length) return { message: say("It could not be saved. Please try again.", "সেভ করা যায়নি। আবার চেষ্টা করুন।") };
  revalidatePath("/id-cards");
  redirect("/id-cards/design?saved=1");
}
