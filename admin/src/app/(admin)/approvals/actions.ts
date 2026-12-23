"use server";

import { revalidatePath } from "next/cache";
import { requireRole, requireStaff } from "@/lib/auth";
import { BULK_APPROVE_MAX, isOwnReceipt } from "@/lib/approval-inbox";
import { feeActionError } from "@/lib/fee-errors";
import { bnNumber, taka } from "@/lib/format";
import { parseAmount } from "@/lib/money";
import { CAN } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";
import { say } from "@/lib/say";
import { loadApprovals } from "./load";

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
  if (!UUID.test(approvalId)) return { message: say("The request was not found.", "অনুরোধটি পাওয়া যায়নি।"), values };
  if (decision !== "approve" && decision !== "reject" && decision !== "partial") return { message: say("Choose approve or refuse.", "অনুমোদন না নাকচ, বাছুন।"), values };
  const approve = decision !== "reject";
  if (!approve && !note) return { message: say("Write the reason when you refuse.", "নাকচ করলে কারণ লিখুন।"), values };
  // "Approve less": a smaller amount for a discount or refund.
  let amount: number | null = null;
  if (decision === "partial") {
    amount = parseAmount(String(formData.get("amount") ?? ""));
    if (amount === null || amount <= 0) return { message: say("Write how much you approve.", "কত টাকা অনুমোদন দেবেন, লিখুন।"), values: { ...values, amount: String(formData.get("amount") ?? "") } };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("decide_approval", {
    p_approval_id: approvalId,
    p_approve: approve,
    ...(note ? { p_note: note } : {}),
    ...(amount !== null ? { p_amount: amount } : {}),
  });
  if (error) return { message: feeActionError(error, "discount"), values };
  refresh(studentId);
  return { done: amount !== null ? say(`${taka(amount)} approved.`, `${taka(amount)} অনুমোদন দেওয়া হয়েছে।`) : approve ? say("Approved.", "অনুমোদন দেওয়া হয়েছে।") : say("Refused.", "নাকচ করা হয়েছে।") };
}

// Take back one's own pending request. Any staff member may, for their own.
export async function withdrawApproval(approvalId: string, studentId: string | null): Promise<DecisionState> {
  await requireStaff();
  if (!UUID.test(approvalId)) return { message: say("The request was not found.", "অনুরোধটি পাওয়া যায়নি।") };
  const supabase = await createClient();
  const { error } = await supabase.rpc("withdraw_approval", { p_approval_id: approvalId });
  if (error) return { message: feeActionError(error) };
  refresh(studentId);
  return { done: say("The request has been withdrawn.", "অনুরোধ তুলে নেওয়া হয়েছে।") };
}

function message(formData: FormData, field: string): string {
  return String(formData.get(field) ?? "")
    .trim()
    .replace(/\s+/g, " ");
}

// A decider asks the person who asked, instead of rejecting.
export async function askApproval(approvalId: string, studentId: string | null, _prev: DecisionState, formData: FormData): Promise<DecisionState> {
  await requireRole(CAN.approve);
  const question = message(formData, "question");
  const values = { question };
  if (!UUID.test(approvalId)) return { message: say("The request was not found.", "অনুরোধটি পাওয়া যায়নি।"), values };
  if (!question) return { message: say("Write the question.", "প্রশ্নটা লিখুন।"), values };
  if (question.length > 500) return { message: say("Keep it within 500 characters.", "৫০০ অক্ষরের মধ্যে রাখুন।"), values };
  const supabase = await createClient();
  const { error } = await supabase.rpc("ask_approval", { p_approval_id: approvalId, p_question: question });
  if (error) return { message: feeActionError(error), values };
  refresh(studentId);
  return { done: say("The question has been sent. The request will show again when it is answered.", "প্রশ্ন পাঠানো হয়েছে। উত্তর এলে অনুরোধটা আবার দেখা যাবে।") };
}

// The person who asked answers; the request goes back to the deciders.
export async function answerApproval(approvalId: string, studentId: string | null, _prev: DecisionState, formData: FormData): Promise<DecisionState> {
  await requireStaff();
  const answer = message(formData, "answer");
  const values = { answer };
  if (!UUID.test(approvalId)) return { message: say("The request was not found.", "অনুরোধটি পাওয়া যায়নি।"), values };
  if (!answer) return { message: say("Write the answer.", "উত্তরটা লিখুন।"), values };
  if (answer.length > 500) return { message: say("Keep it within 500 characters.", "৫০০ অক্ষরের মধ্যে রাখুন।"), values };
  const supabase = await createClient();
  const { error } = await supabase.rpc("answer_approval", { p_approval_id: approvalId, p_answer: answer });
  if (error) return { message: feeActionError(error), values };
  refresh(studentId);
  return { done: say("The answer has been sent.", "উত্তর পাঠানো হয়েছে।") };
}

export type BulkApproveState = { done?: string; message?: string; failed?: { name: string; why: string }[] } | undefined;

// Approve several at once. Only requests the page would offer: still pending, someone else's,
// no warnings, no open question. Each goes through decide_approval on its own, so one that
// fails leaves the others approved; the answer lists it.
export async function bulkApprove(ids: string[]): Promise<BulkApproveState> {
  const me = await requireRole(CAN.approve);
  const wanted = [...new Set(ids)].filter((id) => UUID.test(id));
  if (wanted.length === 0) return { message: say("Nothing is selected.", "কিছু বাছাই করা হয়নি।") };
  if (wanted.length > BULK_APPROVE_MAX) return { message: say(`No more than ${bnNumber(BULK_APPROVE_MAX)} at a time.`, `একবারে ${bnNumber(BULK_APPROVE_MAX)}টির বেশি নয়।`) };
  const items = (await loadApprovals({ tab: "pending" }, 500)).filter((i) => wanted.includes(i.id));
  const failed: { name: string; why: string }[] = [];
  let done = 0;
  const supabase = await createClient();
  for (const id of wanted) {
    const item = items.find((i) => i.id === id);
    if (!item) {
      failed.push({ name: "—", why: say("No longer waiting", "আর অপেক্ষায় নেই") });
      continue;
    }
    const why =
      item.requestedBy === me.id
        ? say("Your own request", "নিজের অনুরোধ")
        : isOwnReceipt(item, me.id)
          ? say("A receipt you issued", "নিজের কাটা রসিদ")
          : item.questionOpen
          ? say("A question is unanswered", "প্রশ্নের উত্তর বাকি")
          : item.flags.length > 0
            ? say("Has a warning, look at it separately", "সতর্কতা আছে, আলাদা করে দেখুন")
            : null;
    if (why) {
      failed.push({ name: item.student.name, why });
      continue;
    }
    const { error } = await supabase.rpc("decide_approval", { p_approval_id: id, p_approve: true });
    if (error) failed.push({ name: item.student.name, why: feeActionError(error, "discount") });
    else done += 1;
  }
  refresh(null);
  return {
    done: done ? say(`${bnNumber(done)} approved.`, `${bnNumber(done)}টি অনুমোদন দেওয়া হয়েছে।`) : undefined,
    message: done ? undefined : say("None were approved.", "কোনোটিই অনুমোদন হয়নি।"),
    failed,
  };
}
