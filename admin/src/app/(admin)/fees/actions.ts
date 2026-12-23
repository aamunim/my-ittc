"use server";

import { stepUpMessage, isStepUpError } from "@/lib/security";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { checkRule, type RuleErrors, type RuleValues } from "@/lib/discount-rules";
import { checkLateFee, exemptKind, type LateFeeErrors } from "@/lib/late-fee";
import { updateDoneText, updateMode } from "@/lib/plan-update";
import { checkPlan, planSaveError, readDraft, type PlanDraft, type PlanErrors } from "@/lib/fee-plan";
import { feeActionError } from "@/lib/fee-errors";
import { bnNumber } from "@/lib/format";
import { parseAmount, toAsciiDigits } from "@/lib/money";
import { CAN } from "@/lib/roles";
import { bulkPlan, type BulkState } from "../students/bulk-actions";
import { createClient } from "@/lib/supabase/server";
import { say } from "@/lib/say";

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
  if (!values.name_bn) errors.name_bn = say("Write the Bangla name.", "বাংলা নাম লিখুন।");
  else if (values.name_bn.length > 60) errors.name_bn = say("Keep it within 60 characters.", "৬০ অক্ষরের মধ্যে রাখুন।");
  if (!values.name_en) errors.name_en = say("Write the English name (used in the English part of the receipt).", "ইংরেজি নাম লিখুন (রসিদের ইংরেজি অংশে লাগে)।");
  else if (values.name_en.length > 60) errors.name_en = say("Keep it within 60 characters.", "৬০ অক্ষরের মধ্যে রাখুন।");
  if (id === null && !/^[A-Z][A-Z0-9_]{1,31}$/.test(values.code))
    errors.code = say("Capital English letters, digits and _, starting with a letter (such as LAB_FEE).", "ইংরেজি বড় হাতের অক্ষর, সংখ্যা আর _ দিয়ে, অক্ষর দিয়ে শুরু (যেমন LAB_FEE)।");
  const order = values.sort_order === "" ? 100 : Number(values.sort_order);
  if (!Number.isInteger(order) || order < 0 || order > 10000) errors.sort_order = say("A number from 0 to 10000.", "০ থেকে ১০০০০-এর মধ্যে একটি সংখ্যা।");
  const defaultAmount = values.default_amount === "" ? null : parseAmount(values.default_amount);
  if (values.default_amount !== "" && defaultAmount === null) errors.default_amount = say("Write the amount in digits, or leave it empty.", "টাকা সংখ্যায় লিখুন, বা খালি রাখুন।");
  if (Object.keys(errors).length) return { errors, values };
  if (id !== null && !UUID.test(id)) return { message: say("The fee head was not found.", "ফি হেডটি পাওয়া যায়নি।"), values };

  const supabase = await createClient();
  const row = { name_bn: values.name_bn, name_en: values.name_en, sort_order: order, default_amount: defaultAmount };
  const { error } =
    id === null
      ? await supabase.from("fee_heads").insert({ ...row, code: values.code })
      : await supabase.from("fee_heads").update(row).eq("id", id).select("id").single();
  if (error) {
    if (error.code === "23505") return { errors: { code: say("This code is already used.", "এই কোড আগে থেকেই আছে।") }, values };
    if (error.code === "42501") return { message: say("You are not allowed to change fee heads.", "ফি হেড বদলানোর অনুমতি আপনার নেই।"), values };
    if (error.code === "PGRST116") return { message: say("The fee head was not found.", "ফি হেডটি পাওয়া যায়নি।"), values };
    return { message: say("It could not be saved. Please try again.", "সেভ করা যায়নি। আবার চেষ্টা করুন।"), values };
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
  if (error) throw new Error(say("The fee head could not be changed.", "ফি হেড বদলানো যায়নি।"));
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
  if (error) throw new Error(say("The order could not be saved.", "ক্রম সেভ করা যায়নি।"));
  revalidatePath("/fees");
  redirect("/fees?tab=heads&done=order");
}

// A plan for the students ticked on the "assign" tab: the students page's bulk assignment,
// then this page shown afresh.
// With a discount rule picked, the students who got the plan now (not those who had it) also
// get the rule's discount on what they owe.
export async function assignChosen(prev: BulkState, formData: FormData): Promise<BulkState> {
  const ruleId = String(formData.get("rule_id") ?? "");
  const planId = String(formData.get("fee_plan_id") ?? "");
  const ids = String(formData.get("ids") ?? "")
    .split(",")
    .filter((x) => UUID.test(x));
  const withRule = UUID.test(ruleId) && UUID.test(planId) && ids.length > 0;
  const supabase = await createClient();
  const had = async () => {
    const { data, error } = await supabase.from("student_fee_plans").select("student_id").eq("fee_plan_id", planId).in("student_id", ids);
    if (error) throw new Error(error.message);
    return new Set((data ?? []).map((r) => r.student_id));
  };
  const before = withRule ? await had() : new Set<string>();

  const result = await bulkPlan(prev, formData);
  if (!result?.done) return result;
  revalidatePath("/fees");
  if (!withRule) return result;

  const now = await had();
  const fresh = ids.filter((id) => now.has(id) && !before.has(id));
  if (fresh.length === 0) return result;
  const requestId = String(formData.get("rule_request_id") ?? "");
  const { data, error } = await supabase.rpc("bulk_give_rule_discount", {
    p_ids: fresh,
    p_rule_id: ruleId,
    ...(UUID.test(requestId) ? { p_client_request_id: requestId } : {}),
  });
  if (error) return { ...result, done: say(`${result.done} But the discount could not be given: ${feeActionError(error, "discount")}`, `${result.done} কিন্তু ছাড় দেওয়া যায়নি: ${feeActionError(error, "discount")}`) };
  const r = (data ?? {}) as { applied?: number; pending?: number; skipped?: unknown[] };
  const parts = [
    r.applied ? say(`${bnNumber(r.applied)} got the discount`, `${bnNumber(r.applied)} জনকে ছাড় দেওয়া হয়েছে`) : "",
    r.pending ? say(`${bnNumber(r.pending)} waiting for approval`, `${bnNumber(r.pending)} জনের ছাড় অনুমোদনের অপেক্ষায়`) : "",
    r.skipped?.length ? say(`${bnNumber(r.skipped.length)} had nothing due, so got no discount`, `${bnNumber(r.skipped.length)} জনের বাকি না থাকায় ছাড় বসেনি`) : "",
  ].filter(Boolean);
  revalidatePath("/approvals");
  return { ...result, done: say(`${result.done} ${parts.join(", ")}.`, `${result.done} ${parts.join(", ")}।`) };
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
  if (id !== null && !UUID.test(id)) return { message: say("The rule was not found.", "নিয়মটি পাওয়া যায়নি।"), values };

  const supabase = await createClient();
  const { error } =
    id === null
      ? await supabase.from("discount_rules").insert(checked.row)
      : await supabase.from("discount_rules").update(checked.row).eq("id", id).select("id").single();
  if (error) {
    if (error.code === "23505") return { errors: { name: say("Another rule has this name.", "এই নামে আরেকটি নিয়ম আছে।") }, values };
    if (error.code === "42501") return { message: say("You are not allowed to change discount rules.", "ছাড়ের নিয়ম বদলানোর অনুমতি আপনার নেই।"), values };
    if (error.code === "PGRST116") return { message: say("The rule was not found.", "নিয়মটি পাওয়া যায়নি।"), values };
    return { message: say("It could not be saved. Please try again.", "সেভ করা যায়নি। আবার চেষ্টা করুন।"), values };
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
  if (error) throw new Error(say("The rule could not be changed.", "নিয়মটি বদলানো যায়নি।"));
  revalidatePath("/fees");
}

// ---------------------------------------------------------------------------
// Late fees
// ---------------------------------------------------------------------------

export type LateFeeState = { errors?: LateFeeErrors; message?: string; saved?: boolean } | undefined;

// The late fee settings live in app_settings, which only a super admin changes.
export async function saveLateFee(_prev: LateFeeState, formData: FormData): Promise<LateFeeState> {
  await requireRole(CAN.manageSettings);
  const checked = checkLateFee({
    on: formData.get("on") === "on",
    amount: String(formData.get("amount") ?? ""),
    days: String(formData.get("days") ?? ""),
    tier2: formData.get("tier2") === "on",
    tier2Amount: String(formData.get("tier2_amount") ?? ""),
    tier2Days: String(formData.get("tier2_days") ?? ""),
  });
  if (!checked.ok) return { errors: checked.errors };
  const supabase = await createClient();
  const { data, error } = await supabase.from("app_settings").update(checked.value).eq("id", true).select("id");
  // RLS lets only a super admin change the row; anyone else updates nothing.
  if (error || !data?.length) return { message: isStepUpError(error?.message) ? stepUpMessage() : say("It could not be saved. Please try again.", "সেভ করা যায়নি। আবার চেষ্টা করুন।") };
  revalidatePath("/fees");
  return { saved: true };
}

export type ExemptState = { message?: string; done?: boolean } | undefined;

// Someone or something that never gets a late fee: a student (by id or by student code), a
// plan, a course or a discount rule.
export async function addExemption(_prev: ExemptState, formData: FormData): Promise<ExemptState> {
  await requireRole(CAN.editFees);
  const kind = exemptKind(String(formData.get("kind") ?? ""));
  let target = String(formData.get("target") ?? "").trim();
  const reason = text(formData, "reason").slice(0, 200) || null;
  if (!kind) return { message: say("Choose what to leave out.", "কী বাদ দেবেন, বাছুন।") };
  const supabase = await createClient();
  if (kind === "student" && !UUID.test(target)) {
    const code = target.toUpperCase();
    if (!code) return { message: say("Enter the student's ID.", "স্টুডেন্টের আইডি লিখুন।") };
    const { data, error } = await supabase.from("students").select("id").eq("student_code", code).maybeSingle();
    if (error) return { message: say("The search did not work. Please try again.", "খোঁজা যায়নি। আবার চেষ্টা করুন।") };
    if (!data) return { message: say(`No student has the ID ${code}.`, `${code} আইডির কোনো স্টুডেন্ট পাওয়া যায়নি।`) };
    target = data.id;
  }
  if (!UUID.test(target)) return { message: say("Choose who to leave out.", "কাকে বাদ দেবেন, বাছুন।") };
  const row = {
    student_id: kind === "student" ? target : null,
    fee_plan_id: kind === "plan" ? target : null,
    course_id: kind === "course" ? target : null,
    discount_rule_id: kind === "rule" ? target : null,
    reason,
  };
  const { error } = await supabase.from("late_fee_exemptions").insert(row);
  if (error) {
    if (error.code === "23505") return { message: say("This is already on the list.", "এটি আগেই বাদের তালিকায় আছে।") };
    if (error.code === "42501") return { message: say("You are not allowed to leave anyone out.", "বাদ দেওয়ার অনুমতি আপনার নেই।") };
    if (error.code === "23503") return { message: say("The one you chose was not found.", "যাকে বাছলেন তাকে পাওয়া যায়নি।") };
    return { message: say("It could not be saved. Please try again.", "সেভ করা যায়নি। আবার চেষ্টা করুন।") };
  }
  revalidatePath("/fees");
  return { done: true };
}

export async function removeExemption(formData: FormData): Promise<void> {
  await requireRole(CAN.editFees);
  const id = String(formData.get("id") ?? "");
  if (!UUID.test(id)) return;
  const supabase = await createClient();
  const { error } = await supabase.from("late_fee_exemptions").delete().eq("id", id);
  if (error) throw new Error(say("It could not be taken off the list.", "বাদের তালিকা থেকে সরানো যায়নি।"));
  revalidatePath("/fees");
}

// "Leave out" next to a student in tonight's list.
export async function exemptStudent(formData: FormData): Promise<void> {
  await requireRole(CAN.editFees);
  const id = String(formData.get("student_id") ?? "");
  if (!UUID.test(id)) return;
  const supabase = await createClient();
  const { error } = await supabase.from("late_fee_exemptions").insert({ student_id: id, reason: say("Left out from tonight's list", "আজ রাতের তালিকা থেকে বাদ") });
  if (error && error.code !== "23505") throw new Error(say("It could not be left out.", "বাদ দেওয়া যায়নি।"));
  revalidatePath("/fees");
}

// ---------------------------------------------------------------------------
// Fee plans
// ---------------------------------------------------------------------------

// `own` carries the reason and start date typed on a student's own-plan page.
export type PlanState = { errors?: PlanErrors; draft?: PlanDraft; own?: { reason: string; start: string } } | undefined;

// `id` null makes a new plan. The editor sends the whole plan as JSON in "draft".
export async function savePlan(id: string | null, _prev: PlanState, formData: FormData): Promise<PlanState> {
  await requireRole(CAN.editFees);
  const draft = readDraft(String(formData.get("draft") ?? ""));
  if (!draft) return { errors: { form: say("The form could not be read. Open the page again.", "ফর্মটি পড়া যায়নি। পাতাটি আবার খুলুন।") } };
  if (id !== null && !UUID.test(id)) return { errors: { form: say("The plan was not found.", "প্ল্যানটি পাওয়া যায়নি।") }, draft };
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
    if (on) return { errors: { form: say("The plan is saved but could not be turned on. Turn it on from the list.", "প্ল্যান সেভ হয়েছে, কিন্তু চালু করা যায়নি। তালিকা থেকে চালু করুন।") }, draft };
  }
  revalidatePath("/fees");
  // A plan some students already have: offer to bring them up to the new version.
  if (id && as !== "draft") {
    const { count } = await supabase.from("student_fee_plans").select("student_id", { count: "exact", head: true }).eq("fee_plan_id", id);
    const { data: live } = await supabase.from("fee_plans").select("active").eq("id", id).maybeSingle();
    if (count && live?.active) redirect(`/fees/plans/${id}/update?saved=1`);
  }
  redirect(as === "draft" ? "/fees?done=draft" : "/fees?done=plan");
}

export type PlanUpdateState = { message?: string; done?: string; values?: Record<string, string> } | undefined;

// Bring the ticked students up to the plan's latest version.
export async function applyPlanUpdate(planId: string, _prev: PlanUpdateState, formData: FormData): Promise<PlanUpdateState> {
  await requireRole(CAN.editFees);
  if (!UUID.test(planId)) return { message: say("The plan was not found.", "প্ল্যানটি পাওয়া যায়নি।") };
  const ids = [
    ...new Set(
      String(formData.get("ids") ?? "")
        .split(",")
        .filter((x) => UUID.test(x)),
    ),
  ];
  if (ids.length === 0) return { message: say("Nobody is selected.", "কাউকে বাছাই করা হয়নি।") };
  const requestId = String(formData.get("request_id") ?? "");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("apply_plan_update", {
    p_fee_plan_id: planId,
    p_ids: ids,
    p_mode: updateMode(String(formData.get("mode") ?? "")),
    p_dates: formData.get("dates") === "1",
    ...(UUID.test(requestId) ? { p_client_request_id: requestId } : {}),
  });
  if (error) return { message: feeActionError(error) };
  revalidatePath("/fees");
  revalidatePath("/students");
  return { done: updateDoneText((data ?? {}) as { students?: number; installments?: number; amount_change?: number }) };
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
  if (error) throw new Error(say("The plan could not be changed.", "প্ল্যান বদলানো যায়নি।"));
  revalidatePath("/fees");
}
