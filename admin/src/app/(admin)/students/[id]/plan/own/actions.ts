"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { PlanState } from "@/app/(admin)/fees/actions";
import { requireRole } from "@/lib/auth";
import { checkPlan, readDraft } from "@/lib/fee-plan";
import { feeActionError } from "@/lib/fee-errors";
import { parseDate } from "@/lib/money";
import { CAN } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";
import { say } from "@/lib/say";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// A plan for this student only. save_student_plan applies it, or sends it for approval when
// it is too far below the base plan.
export async function saveOwnPlan(
  studentId: string,
  basePlanId: string,
  requestId: string,
  _prev: PlanState,
  formData: FormData,
): Promise<PlanState> {
  await requireRole(CAN.editFees);
  const draft = readDraft(String(formData.get("draft") ?? ""));
  const reason = String(formData.get("reason") ?? "").trim().replace(/\s+/g, " ").slice(0, 300);
  const startRaw = String(formData.get("start_on") ?? "").trim();
  const own = { reason, start: startRaw };
  if (!draft) return { errors: { form: say("The form could not be read. Open the page again.", "ফর্মটি পড়া যায়নি। পাতাটি আবার খুলুন।") }, own };
  if (!UUID.test(studentId) || !UUID.test(basePlanId)) return { errors: { form: say("The student or the plan was not found.", "স্টুডেন্ট বা প্ল্যান পাওয়া যায়নি।") }, draft, own };
  const checked = checkPlan(draft);
  const start = startRaw ? parseDate(startRaw) : null;
  const errors = checked.ok ? {} : { ...checked.errors };
  const extra: { reason?: string; start?: string } = {};
  if (!reason) extra.reason = say("Write the reason.", "কারণ লিখুন।");
  if (startRaw && !start) extra.start = say("The date is not right.", "তারিখটি ঠিক নেই।");
  if (!checked.ok || extra.reason || extra.start) return { errors: { ...errors, ...extra }, draft, own };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("save_student_plan", {
    p_student_id: studentId,
    p_base_plan_id: basePlanId,
    p_installments: checked.installments,
    p_reason: reason,
    ...(start ? { p_start_on: start } : {}),
    ...(UUID.test(requestId) ? { p_client_request_id: requestId } : {}),
  });
  if (error) return { errors: { form: feeActionError(error) }, draft, own };
  const status = (data as { status?: string } | null)?.status;
  revalidatePath(`/students/${studentId}`);
  revalidatePath("/approvals");
  redirect(`/students/${studentId}?tab=installments&done=${status === "pending_approval" ? "own_pending" : "own"}`);
}
