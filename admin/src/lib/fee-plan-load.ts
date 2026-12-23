import "server-only";
import type { PlanDraft } from "@/lib/fee-plan";
import type { createClient } from "@/lib/supabase/server";

type Client = Awaited<ReturnType<typeof createClient>>;

export type HeadRow = { id: string; code: string; name_bn: string; name_en: string; active: boolean; sort_order: number };

export async function loadHeads(supabase: Client): Promise<HeadRow[]> {
  const { data, error } = await supabase
    .from("fee_heads")
    .select("id, code, name_bn, name_en, active, sort_order")
    .order("sort_order")
    .order("name_bn");
  if (error) throw new Error(error.message);
  return data ?? [];
}

// Heads a new plan starts with: the first three that plans use (not the opening balance).
export function defaultHeads(heads: HeadRow[]): string[] {
  return heads
    .filter((h) => h.active && h.code !== "OPENING")
    .slice(0, 3)
    .map((h) => h.id);
}

// Active courses, plus the plan's own course if it has been switched off.
export async function loadPlanCourses(supabase: Client, keep?: string) {
  const { data, error } = await supabase.from("courses").select("id, name, active").order("name");
  if (error) throw new Error(error.message);
  return (data ?? []).filter((c) => c.active || c.id === keep).map((c) => ({ id: c.id, name: c.name }));
}

// A saved plan as the editor's draft, or null if there is no such plan.
export async function loadPlan(supabase: Client, id: string, heads: HeadRow[]) {
  const { data: plan, error } = await supabase
    .from("fee_plans")
    .select(
      "id, name, course_id, active, activated_at, courses(name), fee_plan_installments(seq, label, due_offset_days, due_on, fee_plan_items(fee_head_id, amount))",
    )
    .eq("id", id)
    .is("student_id", null)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!plan) return null;

  const installments = [...plan.fee_plan_installments].sort((a, b) => a.seq - b.seq);
  const used = new Set(installments.flatMap((i) => i.fee_plan_items.map((x) => x.fee_head_id)));
  const order = new Map(heads.map((h, i) => [h.id, i]));
  const draft: PlanDraft = {
    name: plan.name,
    courseId: plan.course_id,
    mode: installments.some((i) => i.due_on) ? "date" : "offset",
    heads: [...used].sort((a, b) => (order.get(a) ?? 999) - (order.get(b) ?? 999)),
    rows: installments.map((i) => ({
      label: i.label,
      due: i.due_on ?? String(i.due_offset_days ?? ""),
      amounts: Object.fromEntries(i.fee_plan_items.map((x) => [x.fee_head_id, String(x.amount)])),
    })),
  };
  const { data: summary } = await supabase
    .from("fee_plan_summary")
    .select("students")
    .eq("fee_plan_id", id)
    .maybeSingle();
  return { plan, draft, students: summary?.students ?? 0 };
}

// A course's active plans, with each installment's total, for the assign forms.
export async function loadPlanOptions(supabase: Client, courseId: string) {
  const { data, error } = await supabase
    .from("fee_plans")
    .select("id, name, fee_plan_installments(seq, label, due_offset_days, due_on, fee_plan_items(amount))")
    .eq("course_id", courseId)
    .eq("active", true)
    .is("student_id", null)
    .order("name");
  if (error) throw new Error(error.message);
  return (data ?? [])
    .map((p) => {
      const rows = [...p.fee_plan_installments]
        .sort((a, b) => a.seq - b.seq)
        .map((i) => ({
          label: i.label,
          due_offset_days: i.due_offset_days,
          due_on: i.due_on,
          total: i.fee_plan_items.reduce((s, x) => s + Number(x.amount), 0),
        }))
        .filter((r) => r.total > 0);
      return { id: p.id, name: p.name, rows, total: rows.reduce((s, r) => s + r.total, 0) };
    })
    .filter((p) => p.rows.length > 0);
}
