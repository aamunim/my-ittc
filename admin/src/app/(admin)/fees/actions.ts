"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { checkRule, type RuleErrors, type RuleValues } from "@/lib/discount-rules";
import { checkPlan, planSaveError, readDraft, type PlanDraft, type PlanErrors } from "@/lib/fee-plan";
import { parseAmount, toAsciiDigits } from "@/lib/money";
import { CAN } from "@/lib/roles";
import { bulkPlan, type BulkState } from "../students/bulk-actions";
import { createClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// ---------------------------------------------------------------------------
// Fee heads
// ---------------------------------------------------------------------------

export type HeadErrors = Partial<Record<"name_bn" | "name_en" | "code" | "sort_order" | "default_amount", string>>;
export type HeadState = { errors?: HeadErrors; message?: string; values?: Record<string, string> } | undefined;

function text(formData: FormData, key: string): string {
  return String(formData.get(key) ?? "")
    .trim()
    .replace(/\s+/g, " ");
}

// `id` null makes a new head (with a code); otherwise that head's names and order change.
export async function saveHead(id: string | null, _prev: HeadState, formData: FormData): Promise<HeadState> {
  await requireRole(CAN.editFees);
  const values = {
    name_bn: text(formData, "name_bn"),
    name_en: text(formData, "name_en"),
    code: text(formData, "code").toUpperCase(),
    sort_order: toAsciiDigits(text(formData, "sort_order")),
    default_amount: text(formData, "default_amount"),
  };
  const errors: HeadErrors = {};
  if (!values.name_bn) errors.name_bn = "বাংলা নাম লিখুন।";
  else if (values.name_bn.length > 60) errors.name_bn = "৬০ অক্ষরের মধ্যে রাখুন।";
  if (!values.name_en) errors.name_en = "ইংরেজি নাম লিখুন (রসিদের ইংরেজি অংশে লাগে)।";
  else if (values.name_en.length > 60) errors.name_en = "৬০ অক্ষরের মধ্যে রাখুন।";
  if (id === null && !/^[A-Z][A-Z0-9_]{1,31}$/.test(values.code))
    errors.code = "ইংরেজি বড় হাতের অক্ষর, সংখ্যা আর _ দিয়ে, অক্ষর দিয়ে শুরু (যেমন LAB_FEE)।";
  const order = values.sort_order === "" ? 100 : Number(values.sort_order);
  if (!Number.isInteger(order) || order < 0 || order > 10000) errors.sort_order = "০ থেকে ১০০০০-এর মধ্যে একটি সংখ্যা।";
  const defaultAmount = values.default_amount === "" ? null : parseAmount(values.default_amount);
  if (values.default_amount !== "" && defaultAmount === null) errors.default_amount = "টাকা সংখ্যায় লিখুন, বা খালি রাখুন।";
  if (Object.keys(errors).length) return { errors, values };
  if (id !== null && !UUID.test(id)) return { message: "ফি হেডটি পাওয়া যায়নি।", values };

  const supabase = await createClient();
  const row = { name_bn: values.name_bn, name_en: values.name_en, sort_order: order, default_amount: defaultAmount };
  const { error } =
    id === null
      ? await supabase.from("fee_heads").insert({ ...row, code: values.code })
      : await supabase.from("fee_heads").update(row).eq("id", id).select("id").single();
  if (error) {
    if (error.code === "23505") return { errors: { code: "এই কোড আগে থেকেই আছে।" }, values };
    if (error.code === "42501") return { message: "ফি হেড বদলানোর অনুমতি আপনার নেই।", values };
    if (error.code === "PGRST116") return { message: "ফি হেডটি পাওয়া যায়নি।", values };
    return { message: "সেভ করা যায়নি। আবার চেষ্টা করুন।", values };
  }
  revalidatePath("/fees");
  redirect("/fees?done=head");
}

export async function setHeadActive(formData: FormData): Promise<void> {
  await requireRole(CAN.editFees);
  const id = String(formData.get("id") ?? "");
  if (!UUID.test(id)) return;
  const supabase = await createClient();
  // The opening-balance head stays on: imports need it.
  const { error } = await supabase
    .from("fee_heads")
    .update({ active: formData.get("active") === "true" })
    .eq("id", id)
    .neq("code", "OPENING");
  if (error) throw new Error("ফি হেড বদলানো যায়নি।");
  revalidatePath("/fees");
}

// The heads' new order, as a comma-separated list of ids.
export async function reorderHeads(formData: FormData): Promise<void> {
  await requireRole(CAN.editFees);
  const ids = String(formData.get("ids") ?? "")
    .split(",")
    .filter((x) => UUID.test(x));
  if (ids.length === 0 || ids.length > 200) return;
  const supabase = await createClient();
  const { error } = await supabase.rpc("reorder_fee_heads", { p_ids: ids });
  if (error) throw new Error("ক্রম সেভ করা যায়নি।");
  revalidatePath("/fees");
  redirect("/fees?tab=heads&done=order");
}

// A plan for the students ticked on the "assign" tab: the students page's bulk assignment,
// then this page shown afresh.
export async function assignChosen(prev: BulkState, formData: FormData): Promise<BulkState> {
  const result = await bulkPlan(prev, formData);
  if (result?.done) revalidatePath("/fees");
  return result;
}

// ---------------------------------------------------------------------------
// Discount rules
// ---------------------------------------------------------------------------

export type RuleState = { errors?: RuleErrors; message?: string; values?: RuleValues } | undefined;

// `id` null makes a new rule; otherwise that rule changes. Discounts already given stay as they are.
export async function saveRule(id: string | null, _prev: RuleState, formData: FormData): Promise<RuleState> {
  await requireRole(CAN.editFees);
  const values: RuleValues = {
    name: String(formData.get("name") ?? ""),
    note: String(formData.get("note") ?? ""),
    kind: String(formData.get("kind") ?? ""),
    value: String(formData.get("value") ?? ""),
    fee_head_id: String(formData.get("fee_head_id") ?? ""),
    always_approve: String(formData.get("always_approve") ?? ""),
    sort_order: String(formData.get("sort_order") ?? ""),
  };
  const checked = checkRule(values);
  if (!checked.ok) return { errors: checked.errors, values };
  if (id !== null && !UUID.test(id)) return { message: "নিয়মটি পাওয়া যায়নি।", values };

  const supabase = await createClient();
  const { error } =
    id === null
      ? await supabase.from("discount_rules").insert(checked.row)
      : await supabase.from("discount_rules").update(checked.row).eq("id", id).select("id").single();
  if (error) {
    if (error.code === "23505") return { errors: { name: "এই নামে আরেকটি নিয়ম আছে।" }, values };
    if (error.code === "42501") return { message: "ছাড়ের নিয়ম বদলানোর অনুমতি আপনার নেই।", values };
    if (error.code === "PGRST116") return { message: "নিয়মটি পাওয়া যায়নি।", values };
    return { message: "সেভ করা যায়নি। আবার চেষ্টা করুন।", values };
  }
  revalidatePath("/fees");
  redirect("/fees?tab=rules&done=rule");
}

export async function setRuleActive(formData: FormData): Promise<void> {
  await requireRole(CAN.editFees);
  const id = String(formData.get("id") ?? "");
  if (!UUID.test(id)) return;
  const supabase = await createClient();
  const { error } = await supabase
    .from("discount_rules")
    .update({ active: formData.get("active") === "true" })
    .eq("id", id);
  if (error) throw new Error("নিয়মটি বদলানো যায়নি।");
  revalidatePath("/fees");
}

// ---------------------------------------------------------------------------
// Fee plans
// ---------------------------------------------------------------------------

export type PlanState = { errors?: PlanErrors; draft?: PlanDraft } | undefined;

// `id` null makes a new plan. The editor sends the whole plan as JSON in "draft".
export async function savePlan(id: string | null, _prev: PlanState, formData: FormData): Promise<PlanState> {
  await requireRole(CAN.editFees);
  const draft = readDraft(String(formData.get("draft") ?? ""));
  if (!draft) return { errors: { form: "ফর্মটি পড়া যায়নি। পাতাটি আবার খুলুন।" } };
  if (id !== null && !UUID.test(id)) return { errors: { form: "প্ল্যানটি পাওয়া যায়নি।" }, draft };
  const checked = checkPlan(draft);
  if (!checked.ok) return { errors: checked.errors, draft };

  // Which button: "draft" saves a new plan switched off; "activate" also switches a draft on.
  const as = String(formData.get("as") ?? "");

  const supabase = await createClient();
  const { data: planId, error } = await supabase.rpc("save_fee_plan", {
    p_course_id: checked.courseId,
    p_name: checked.name,
    p_installments: checked.installments,
    ...(id ? { p_fee_plan_id: id } : { p_draft: as === "draft" }),
  });
  if (error) return { errors: planSaveError(error), draft };
  if (id && as === "activate") {
    const { error: on } = await supabase
      .from("fee_plans")
      .update({ active: true })
      .eq("id", planId ?? id);
    if (on) return { errors: { form: "প্ল্যান সেভ হয়েছে, কিন্তু চালু করা যায়নি। তালিকা থেকে চালু করুন।" }, draft };
  }
  revalidatePath("/fees");
  redirect(as === "draft" ? "/fees?done=draft" : "/fees?done=plan");
}

export async function setPlanActive(formData: FormData): Promise<void> {
  await requireRole(CAN.editFees);
  const id = String(formData.get("id") ?? "");
  if (!UUID.test(id)) return;
  const supabase = await createClient();
  const { error } = await supabase
    .from("fee_plans")
    .update({ active: formData.get("active") === "true" })
    .eq("id", id);
  if (error) throw new Error("প্ল্যান বদলানো যায়নি।");
  revalidatePath("/fees");
}
