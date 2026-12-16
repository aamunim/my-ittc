"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import type { Database } from "@/lib/database.types";
import { requireRole } from "@/lib/auth";
import { publicSiteUrl } from "@/lib/env";
import { feeActionError } from "@/lib/fee-errors";
import { bnNumber } from "@/lib/format";
import { STUDENT_STATUS_NAMES } from "@/lib/labels";
import { parseAmount, parseDate } from "@/lib/money";
import { CAN } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Status = Database["public"]["Enums"]["student_status"];

export type BulkState =
  | {
      message?: string;
      done?: string;
      skipped?: { name: string; reason: string }[];
      links?: { name: string; code: string; link: string }[];
      values?: Record<string, string>;
    }
  | undefined;

const REASONS: Record<string, string> = {
  other_course: "অন্য কোর্সের",
  already: "আগেই আছে",
  archived: "আর্কাইভ করা",
};

function read(formData: FormData) {
  const values: Record<string, string> = {};
  for (const [k, v] of formData.entries()) if (typeof v === "string" && !k.startsWith("$")) values[k] = v;
  const ids = [...new Set((values.ids ?? "").split(",").filter((x) => UUID.test(x)))];
  const requestId = UUID.test(values.request_id ?? "") ? values.request_id : undefined;
  return { values, ids, requestId, get: (k: string) => (values[k] ?? "").trim() };
}

// "3 জন বদলানো হয়েছে", and who was left alone and why, by name.
async function answer(result: unknown, done: (n: number) => string, values: Record<string, string>): Promise<BulkState> {
  const r = (result ?? {}) as { changed?: number; skipped?: { student_id: string; reason: string }[] };
  const skipped = r.skipped ?? [];
  let names = new Map<string, string>();
  if (skipped.length) {
    const supabase = await createClient();
    const { data } = await supabase.from("students").select("id, full_name, student_code").in("id", skipped.map((x) => x.student_id));
    names = new Map((data ?? []).map((s) => [s.id, `${s.full_name} (${s.student_code})`]));
  }
  revalidatePath("/students");
  return {
    done: done(r.changed ?? 0),
    skipped: skipped.map((x) => ({ name: names.get(x.student_id) ?? "—", reason: REASONS[x.reason] ?? x.reason })),
    values,
  };
}

export async function bulkBatch(_prev: BulkState, formData: FormData): Promise<BulkState> {
  await requireRole(CAN.editStudents);
  const { values, ids, requestId, get } = read(formData);
  const batch = get("batch_id");
  if (!UUID.test(batch)) return { message: "ব্যাচ বাছুন।", values };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("bulk_set_batch", { p_ids: ids, p_batch_id: batch, p_client_request_id: requestId });
  if (error) return { message: feeActionError(error), values };
  return answer(data, (n) => `${bnNumber(n)} জনের ব্যাচ বদলানো হয়েছে।`, values);
}

export async function bulkStatus(_prev: BulkState, formData: FormData): Promise<BulkState> {
  await requireRole(CAN.editStudents);
  const { values, ids, requestId, get } = read(formData);
  const status = get("status");
  if (!Object.hasOwn(STUDENT_STATUS_NAMES, status)) return { message: "অবস্থা বাছুন।", values };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("bulk_set_status", { p_ids: ids, p_status: status as Status, p_client_request_id: requestId });
  if (error) return { message: feeActionError(error), values };
  return answer(data, (n) => `${bnNumber(n)} জনকে "${STUDENT_STATUS_NAMES[status as Status]}" করা হয়েছে।`, values);
}

export async function bulkCharge(_prev: BulkState, formData: FormData): Promise<BulkState> {
  await requireRole(CAN.editFees);
  const { values, ids, requestId, get } = read(formData);
  const head = get("fee_head_id");
  const amount = parseAmount(get("amount"));
  const label = get("label").slice(0, 80);
  const due = parseDate(get("due_on"));
  if (!UUID.test(head)) return { message: "ফি হেড বাছুন।", values };
  if (amount === null) return { message: "টাকার পরিমাণ লিখুন।", values };
  if (!label) return { message: "কিস্তির নাম লিখুন।", values };
  if (!due) return { message: "শেষ তারিখ দিন।", values };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("bulk_add_charge", {
    p_ids: ids,
    p_fee_head_id: head,
    p_amount: amount,
    p_label: label,
    p_due_on: due,
    p_note: get("note").slice(0, 300) || undefined,
    p_client_request_id: requestId,
  });
  if (error) return { message: feeActionError(error), values };
  return answer(data, (n) => `${bnNumber(n)} জনের হিসাবে চার্জ যোগ হয়েছে।`, values);
}

export async function bulkPlan(_prev: BulkState, formData: FormData): Promise<BulkState> {
  await requireRole(CAN.editFees);
  const { values, ids, requestId, get } = read(formData);
  const plan = get("fee_plan_id");
  if (!UUID.test(plan)) return { message: "ফি প্ল্যান বাছুন।", values };
  const start = get("start_on") ? parseDate(get("start_on")) : null;
  if (get("start_on") && !start) return { message: "শুরুর তারিখটি ঠিক নেই।", values };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("bulk_assign_fee_plan", {
    p_ids: ids,
    p_fee_plan_id: plan,
    p_start_on: start ?? undefined,
    p_client_request_id: requestId,
  });
  if (error) return { message: feeActionError(error), values };
  return answer(data, (n) => `${bnNumber(n)} জনকে ফি প্ল্যান দেওয়া হয়েছে।`, values);
}

// Each student's pay link (made if they have none), to paste into WhatsApp or SMS.
export async function bulkPayLinks(_prev: BulkState, formData: FormData): Promise<BulkState> {
  await requireRole(CAN.takePayment);
  const { values, ids } = read(formData);
  if (ids.length === 0) return { message: "কাউকে বাছাই করা হয়নি।", values };
  if (ids.length > 100) return { message: "একবারে ১০০ জনের বেশি লিংক বানানো যায় না।", values };
  const supabase = await createClient();
  const { data: students } = await supabase.from("students").select("id, full_name, student_code, status").in("id", ids).order("student_code");
  const h = await headers();
  const base = publicSiteUrl(h.get("x-forwarded-host") ?? h.get("host"));
  const links: { name: string; code: string; link: string }[] = [];
  const skipped: { name: string; reason: string }[] = [];
  for (const s of students ?? []) {
    if (s.status === "archived") {
      skipped.push({ name: `${s.full_name} (${s.student_code})`, reason: REASONS.archived });
      continue;
    }
    const { data, error } = await supabase.rpc("staff_pay_link", { p_student_id: s.id, p_renew: false });
    if (error || !data) skipped.push({ name: `${s.full_name} (${s.student_code})`, reason: "লিংক বানানো যায়নি" });
    else links.push({ name: s.full_name, code: s.student_code, link: `${base}/pay/${data}` });
  }
  return { links, skipped, values };
}
