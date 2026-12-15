"use server";

import { revalidatePath } from "next/cache";
import { requireRole, requireStaff } from "@/lib/auth";
import { feeActionError } from "@/lib/fee-errors";
import { CAN } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type DecisionState = { message?: string; values?: Record<string, string>; done?: string } | undefined;

function refresh(studentId: string | null) {
  revalidatePath("/approvals");
  revalidatePath("/", "layout"); // the menu's pending count
  if (studentId && UUID.test(studentId)) revalidatePath(`/students/${studentId}`);
}

// Approve or reject someone else's request. A note is required to reject, so the person who
// asked learns why.
export async function decideApproval(
  approvalId: string,
  studentId: string | null,
  _prev: DecisionState,
  formData: FormData,
): Promise<DecisionState> {
  await requireRole(CAN.approve);
  const note = String(formData.get("note") ?? "").trim().replace(/\s+/g, " ").slice(0, 300);
  const values = { note };
  const decision = String(formData.get("decision") ?? "");
  if (!UUID.test(approvalId)) return { message: "অনুরোধটি পাওয়া যায়নি।", values };
  if (decision !== "approve" && decision !== "reject") return { message: "অনুমোদন না নাকচ, বাছুন।", values };
  const approve = decision === "approve";
  if (!approve && !note) return { message: "নাকচ করলে কারণ লিখুন।", values };

  const supabase = await createClient();
  const { error } = await supabase.rpc("decide_approval", {
    p_approval_id: approvalId,
    p_approve: approve,
    ...(note ? { p_note: note } : {}),
  });
  if (error) return { message: feeActionError(error, "discount"), values };
  refresh(studentId);
  return { done: approve ? "অনুমোদন দেওয়া হয়েছে।" : "নাকচ করা হয়েছে।" };
}

// Take back one's own pending request. Any staff member may, for their own.
export async function withdrawApproval(approvalId: string, studentId: string | null): Promise<DecisionState> {
  await requireStaff();
  if (!UUID.test(approvalId)) return { message: "অনুরোধটি পাওয়া যায়নি।" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("withdraw_approval", { p_approval_id: approvalId });
  if (error) return { message: feeActionError(error) };
  refresh(studentId);
  return { done: "অনুরোধ তুলে নেওয়া হয়েছে।" };
}
