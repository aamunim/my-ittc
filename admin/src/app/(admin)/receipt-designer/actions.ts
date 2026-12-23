"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { checkTemplate } from "@/lib/receipt-template";
import { CAN } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";
import { say } from "@/lib/say";

export type TemplateState = { errors?: Record<string, string>; message?: string } | undefined;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ERRORS: Record<string, string> = {
  get template_conflict() {
    return say("Another active design is for this course, or another design has this name.", "এই কোর্সের জন্য আরেকটা চালু নকশা আছে, অথবা এই নামে আরেকটা নকশা আছে।");
  },
  get default_has_no_course() {
    return say("The default design is for all courses. Set the course to \"All courses\".", "ডিফল্ট নকশা সব কোর্সের জন্য হয়। কোর্স \"সব কোর্স\" করুন।");
  },
  get course_not_found() {
    return say("The course was not found.", "কোর্সটা পাওয়া যায়নি।");
  },
};

// Every save is a new version; receipts already issued keep theirs.
export async function saveTemplate(templateId: string | null, _prev: TemplateState, formData: FormData): Promise<TemplateState> {
  await requireRole(CAN.designReceipts);
  if (templateId !== null && !UUID.test(templateId)) return { message: say("The design was not found.", "নকশাটা পাওয়া যায়নি।") };
  const checked = checkTemplate({
    name: String(formData.get("name") ?? ""),
    paper: String(formData.get("paper") ?? ""),
    title: String(formData.get("title") ?? ""),
    refund_title: String(formData.get("refund_title") ?? ""),
    color: String(formData.get("color") ?? ""),
    size: String(formData.get("size") ?? ""),
    show: formData.getAll("show").map(String),
    signature_label: String(formData.get("signature_label") ?? ""),
    where: Object.fromEntries(
      [...formData.entries()]
        .filter(([k, v]) => k.startsWith("where_") && typeof v === "string")
        .map(([k, v]) => [k.slice("where_".length), String(v)]),
    ),
    swap: formData.get("swap") === "on",
    copies: String(formData.get("copies") ?? "1"),
    thermal_cut: String(formData.get("thermal_cut") ?? "page"),
  });
  if (!checked.ok) return { errors: checked.errors };
  const course = String(formData.get("course_id") ?? "");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("save_receipt_template", {
    p_template_id: templateId,
    p_name: checked.name,
    p_course_id: UUID.test(course) ? course : null,
    p_is_default: formData.get("is_default") === "on",
    p_config: checked.config,
  });
  if (error) return { message: ERRORS[error.message] ?? say("It could not be saved. Please try again.", "সেভ করা যায়নি। আবার চেষ্টা করুন।") };
  const saved = data as { template_id: string; version: number };
  revalidatePath("/receipt-designer");
  redirect(`/receipt-designer/${saved.template_id}?saved=${saved.version}`);
}

// Switch a design off (its receipts keep drawing with it) or on again.
export async function setTemplateActive(templateId: string, active: boolean): Promise<{ message?: string }> {
  await requireRole(CAN.designReceipts);
  if (!UUID.test(templateId)) return { message: say("The design was not found.", "নকশাটা পাওয়া যায়নি।") };
  const supabase = await createClient();
  const { data, error } = await supabase.from("receipt_templates").update({ active }).eq("id", templateId).select("id");
  if (error) return { message: error.code === "23505" ? say("Another active design is for this course. Turn that off first.", "এই কোর্সের জন্য আরেকটা চালু নকশা আছে। আগে সেটা বন্ধ করুন।") : say("That did not work. Please try again.", "করা যায়নি। আবার চেষ্টা করুন।") };
  if (!data?.length) return { message: say("That did not work.", "করা যায়নি।") };
  revalidatePath("/receipt-designer");
  return {};
}
