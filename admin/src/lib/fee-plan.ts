import { parseAmount, parseDate, parseDays } from "@/lib/money";

// A fee plan as the editor holds it: one row per installment, one column per fee head, the
// amounts as typed. The same checks run in the browser (to show errors at once) and on the
// server (which trusts nothing from the form); the database checks again in save_fee_plan.

export type DueMode = "offset" | "date";

export type PlanRow = { label: string; due: string; amounts: Record<string, string> };

export type PlanDraft = {
  name: string;
  courseId: string;
  mode: DueMode;
  heads: string[];
  rows: PlanRow[];
};

export type PlanInstallment = {
  label: string;
  due_offset_days: number | null;
  due_on: string | null;
  items: { fee_head_id: string; amount: number }[];
};

export type PlanErrors = {
  name?: string;
  courseId?: string;
  rows?: Record<number, string>;
  form?: string;
  reason?: string; // a student's own plan only
  start?: string;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const MAX_INSTALLMENTS = 120;

export function checkPlan(
  draft: PlanDraft,
): { ok: true; name: string; courseId: string; installments: PlanInstallment[] } | { ok: false; errors: PlanErrors } {
  const errors: PlanErrors = {};
  const rowErrors: Record<number, string> = {};

  const name = draft.name.trim().replace(/\s+/g, " ");
  if (!name) errors.name = "প্ল্যানের নাম লিখুন।";
  else if (name.length > 120) errors.name = "নাম ১২০ অক্ষরের মধ্যে রাখুন।";
  if (!UUID.test(draft.courseId)) errors.courseId = "কোর্স বাছুন।";

  const heads = draft.heads.filter((h, i) => UUID.test(h) && draft.heads.indexOf(h) === i);
  if (draft.rows.length === 0) errors.form = "অন্তত একটি কিস্তি যোগ করুন।";
  if (draft.rows.length > MAX_INSTALLMENTS) errors.form = `কিস্তি ${MAX_INSTALLMENTS}টির বেশি হতে পারে না।`;

  const installments: PlanInstallment[] = draft.rows.map((row, i) => {
    const label = row.label.trim().replace(/\s+/g, " ");
    let due_offset_days: number | null = null;
    let due_on: string | null = null;
    const problems: string[] = [];
    if (!label) problems.push("কিস্তির নাম লিখুন");
    else if (label.length > 80) problems.push("নাম ৮০ অক্ষরের মধ্যে রাখুন");
    if (draft.mode === "offset") {
      due_offset_days = parseDays(row.due);
      if (due_offset_days === null) problems.push("দিন লিখুন (০ থেকে ৩৬৫০)");
    } else {
      due_on = parseDate(row.due);
      if (due_on === null) problems.push("তারিখ দিন");
    }
    const items: PlanInstallment["items"] = [];
    let badAmount = false;
    for (const head of heads) {
      const raw = (row.amounts[head] ?? "").trim();
      if (!raw) continue;
      const amount = parseAmount(raw);
      if (amount === null) badAmount = true;
      else items.push({ fee_head_id: head, amount });
    }
    if (badAmount) problems.push("টাকার ঘরে শুধু সংখ্যা (দুই দশমিক পর্যন্ত)");
    else if (items.length === 0) problems.push("অন্তত একটি ফি-তে টাকা দিন");
    if (problems.length) rowErrors[i] = `${problems.join("; ")}।`;
    return { label, due_offset_days, due_on, items };
  });

  if (Object.keys(rowErrors).length) errors.rows = rowErrors;
  if (errors.name || errors.courseId || errors.rows || errors.form) return { ok: false, errors };
  return { ok: true, name, courseId: draft.courseId, installments };
}

// The draft from the editor's hidden field. Anything malformed becomes null.
export function readDraft(json: string): PlanDraft | null {
  let v: unknown;
  try {
    v = JSON.parse(json);
  } catch {
    return null;
  }
  if (!v || typeof v !== "object") return null;
  const d = v as Record<string, unknown>;
  const str = (x: unknown) => (typeof x === "string" ? x : "");
  if (!Array.isArray(d.heads) || !Array.isArray(d.rows) || d.rows.length > MAX_INSTALLMENTS + 1) return null;
  if (d.heads.length > 50) return null;
  return {
    name: str(d.name),
    courseId: str(d.courseId),
    mode: d.mode === "date" ? "date" : "offset",
    heads: d.heads.map(str),
    rows: d.rows.map((r) => {
      const row = (r && typeof r === "object" ? r : {}) as Record<string, unknown>;
      const amounts: Record<string, string> = {};
      if (row.amounts && typeof row.amounts === "object") {
        for (const [k, a] of Object.entries(row.amounts as Record<string, unknown>)) amounts[k] = str(a);
      }
      return { label: str(row.label), due: str(row.due), amounts };
    }),
  };
}

// What a save error from the database means, in Bangla.
export function planSaveError(error: { code?: string; message?: string; details?: string }): PlanErrors {
  const row = Number(error.details) - 1;
  switch (error.message) {
    case "fee_plan_in_use":
      return { courseId: "এই প্ল্যান স্টুডেন্টদের দেওয়া আছে, তাই কোর্স বদলানো যায় না। নতুন কোর্সের জন্য প্ল্যানটি কপি করুন।" };
    case "fee_head_inactive":
      return { form: "একটি ফি হেড বন্ধ করা আছে। হেডটি চালু করুন বা ওই কলামের টাকা মুছুন।" };
    case "fee_plan_installment_empty":
      return Number.isInteger(row) && row >= 0
        ? { rows: { [row]: "অন্তত একটি ফি-তে টাকা দিন।" } }
        : { form: "প্রতি কিস্তিতে অন্তত একটি টাকা দিন।" };
    case "course_not_found":
      return { courseId: "কোর্সটি পাওয়া যায়নি।" };
    case "fee_plan_not_found":
      return { form: "প্ল্যানটি পাওয়া যায়নি। হয়তো অন্য কেউ সরিয়েছেন।" };
    case "fee_head_repeated":
      return Number.isInteger(row) && row >= 0
        ? { rows: { [row]: "একই ফি একটি কিস্তিতে একবারই দিন।" } }
        : { form: "একই ফি একটি কিস্তিতে একবারই দিন।" };
    case "fee_head_not_found":
      return { form: "একটি ফি হেড আর নেই। পাতাটি আবার খুলে প্ল্যানটি দেখে নিন।" };
    case "name_required":
      return { name: "প্ল্যানের নাম লিখুন।" };
    case "fee_plan_empty":
      return { form: "অন্তত একটি কিস্তি দিন।" };
    case "too_many_installments":
      return { form: `একটি প্ল্যানে ${MAX_INSTALLMENTS}টির বেশি কিস্তি রাখা যায় না।` };
    case "label_required":
    case "due_date_required":
    case "invalid_due_offset":
    case "invalid_due_on":
    case "invalid_amount":
      return { form: "কোনো কিস্তির নাম, তারিখ বা টাকা ঠিক নেই। লাল দাগ দেওয়া ঘরগুলো দেখুন।" };
  }
  if (error.code === "23505") return { name: "এই কোর্সে এই নামে আগে থেকেই একটি প্ল্যান আছে।" };
  if (error.code === "42501" || error.message?.startsWith("permission denied"))
    return { form: "প্ল্যান বদলানোর অনুমতি আপনার নেই।" };
  return { form: "সেভ করা যায়নি। আবার চেষ্টা করুন।" };
}

// Sums for the editor and the lists.
export function rowTotal(row: PlanRow, heads: string[]): number {
  return heads.reduce((sum, h) => sum + (parseAmount(row.amounts[h] ?? "") ?? 0), 0);
}
