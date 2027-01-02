"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth";
import { feeActionError } from "@/lib/fee-errors";
import { type ImportPayload, MAX_IMPORT_ROWS } from "@/lib/import";
import { CAN } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";
import { say } from "@/lib/say";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TEXT_KEYS = ["student_code", "full_name", "phone", "guardian_name", "guardian_phone", "course_id", "batch_id", "admitted_on", "fee_plan_id", "blood_group", "paid_on"] as const;

export type ImportResult =
  | { ok: true; created: number; updated: number; unchanged: number; skipped: number; openingCount: number; openingTotal: number; plansGiven: number; paidCount: number; paidTotal: number }
  | { ok: false; message: string };

// Only the shape is checked here; the browser checked the rows and the database checks them
// again (and writes all or nothing).
function cleanRow(x: unknown): ImportPayload | null {
  if (!x || typeof x !== "object") return null;
  const r = x as Record<string, unknown>;
  if (!Number.isInteger(r.row_no) || (r.row_no as number) < 1) return null;
  const out: Record<string, unknown> = { row_no: r.row_no };
  for (const k of TEXT_KEYS) {
    const v = r[k] ?? "";
    if (typeof v !== "string" || v.length > 200) return null;
    out[k] = v.trim();
  }
  if ((out.course_id && !UUID.test(out.course_id as string)) || (out.batch_id && !UUID.test(out.batch_id as string))) return null;
  if (out.fee_plan_id && !UUID.test(out.fee_plan_id as string)) return null;
  if (out.admitted_on && !/^\d{4}-\d{2}-\d{2}$/.test(out.admitted_on as string)) return null;
  const due = r.opening_due;
  if (due !== null && (typeof due !== "number" || !Number.isFinite(due) || due <= 0)) return null;
  out.opening_due = due;
  if (out.paid_on && !/^\d{4}-\d{2}-\d{2}$/.test(out.paid_on as string)) return null;
  const paid = r.paid_before ?? null;
  if (paid !== null && (typeof paid !== "number" || !Number.isFinite(paid) || paid <= 0)) return null;
  out.paid_before = paid;
  return out as ImportPayload;
}

export async function commitImport(input: {
  fileName: string;
  rows: unknown[];
  skipped: { row_no: number; problem: string }[];
  requestId: string;
}): Promise<ImportResult> {
  await requireRole(CAN.importStudents);
  const fileName = String(input.fileName ?? "").trim().slice(0, 200);
  if (!fileName) return { ok: false, message: say("The file has no name.", "ফাইলের নাম পাওয়া যায়নি।") };
  if (!Array.isArray(input.rows) || input.rows.length === 0) return { ok: false, message: say("There is no row to import.", "ইমপোর্ট করার মতো কোনো সারি নেই।") };
  if (input.rows.length > MAX_IMPORT_ROWS) return { ok: false, message: say(`At most ${MAX_IMPORT_ROWS} rows can be taken at a time.`, `একবারে ${MAX_IMPORT_ROWS}টির বেশি সারি নেওয়া যায় না।`) };
  const rows = input.rows.map(cleanRow);
  if (rows.some((r) => r === null)) return { ok: false, message: say("Some rows have wrong details. Open the page again and retry.", "কিছু সারির তথ্য ঠিক নেই। পাতাটি আবার খুলে চেষ্টা করুন।") };
  const skipped = (Array.isArray(input.skipped) ? input.skipped : [])
    .filter((s) => Number.isInteger(s?.row_no) && s.row_no >= 1)
    .slice(0, MAX_IMPORT_ROWS)
    .map((s) => ({ row_no: s.row_no, problem: String(s.problem ?? "").slice(0, 300) }));

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("import_students", {
    p_file_name: fileName,
    p_rows: rows,
    p_skipped: skipped,
    ...(UUID.test(input.requestId) ? { p_client_request_id: input.requestId } : {}),
  });
  if (error) {
    if (error.message === "import_row_invalid") {
      const m = /^row=(\d+)\s*([\s\S]*)$/.exec(error.details ?? "");
      return {
        ok: false,
        message: m
          ? say(`Row ${m[1]} could not be imported (${m[2].slice(0, 160)}). Nothing was imported; correct the row and try again.`, `সারি ${m[1]} ইমপোর্ট করা যায়নি (${m[2].slice(0, 160)})। কিছুই ইমপোর্ট হয়নি; সারিটি ঠিক করে আবার চেষ্টা করুন।`)
          : say("A row could not be imported. Nothing was imported.", "একটি সারি ইমপোর্ট করা যায়নি। কিছুই ইমপোর্ট হয়নি।"),
      };
    }
    if (error.message === "import_too_large") return { ok: false, message: say("The file has too many rows.", "ফাইলে অনেক বেশি সারি।") };
    return { ok: false, message: feeActionError(error) };
  }
  const d = (data ?? {}) as Record<string, number>;
  revalidatePath("/students");
  revalidatePath("/import");
  revalidatePath("/");
  return {
    ok: true,
    created: d.created ?? 0,
    updated: d.updated ?? 0,
    unchanged: d.unchanged ?? 0,
    skipped: d.skipped ?? 0,
    openingCount: d.opening_count ?? 0,
    openingTotal: Number(d.opening_total ?? 0),
    plansGiven: d.plans_given ?? 0,
    paidCount: d.paid_count ?? 0,
    paidTotal: Number(d.paid_total ?? 0),
  };
}
