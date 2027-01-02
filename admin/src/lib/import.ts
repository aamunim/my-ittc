// Student import from Tracker's Excel: reading cells, matching columns and checking each row
// with the database's rules, all in the browser before anything is sent. import_students()
// checks again and writes everything or nothing.

import { toAsciiDigits } from "@/lib/money";
import { normalizeBdPhone } from "@/lib/phone";
import { say } from "@/lib/say";

export type Cell = string | number | boolean | Date | null | undefined;

export const IMPORT_FIELDS = [
  "student_code",
  "full_name",
  "phone",
  "course",
  "batch",
  "admitted_on",
  "opening_due",
  "total_fee",
  "paid",
  "guardian_name",
  "guardian_phone",
  "fee_plan",
  "paid_on",
  "blood_group",
] as const;
export type ImportField = (typeof IMPORT_FIELDS)[number];
export type Mapping = Record<ImportField, number | null>;

export const FIELD_LABELS: Record<ImportField, string> = {
  get student_code() {
    return say("Student ID", "স্টুডেন্ট ID");
  },
  get full_name() {
    return say("Name", "নাম");
  },
  get phone() {
    return say("Mobile", "মোবাইল");
  },
  get course() {
    return say("Course", "কোর্স");
  },
  get batch() {
    return say("Batch", "ব্যাচ");
  },
  get admitted_on() {
    return say("Admission date", "ভর্তির তারিখ");
  },
  get opening_due() {
    return say("Amount due", "বাকি টাকা");
  },
  get total_fee() {
    return say("Total fee", "মোট ফি");
  },
  get paid() {
    return say("Paid", "জমা");
  },
  get guardian_name() {
    return say("Guardian's name", "অভিভাবকের নাম");
  },
  get guardian_phone() {
    return say("Guardian's phone", "অভিভাবকের ফোন");
  },
  get fee_plan() {
    return say("Fee plan", "ফি প্ল্যান");
  },
  get paid_on() {
    return say("Paid up to (date)", "জমার তারিখ");
  },
  get blood_group() {
    return say("Blood group", "রক্তের গ্রুপ");
  },
};

export const REQUIRED_FIELDS: ImportField[] = ["student_code", "full_name"];
export const MAX_IMPORT_ROWS = 2000;

// Header names each field is recognised by, after squash(): lower case, no spaces or marks.
const ALIASES: Record<ImportField, string[]> = {
  student_code: ["id", "studentid", "studentcode", "code", "roll", "rollno", "regno", "registrationno", "আইডি", "স্টুডেন্টআইডি", "রোল"],
  full_name: ["name", "studentname", "fullname", "studentsname", "নাম", "ছাত্রেরনাম", "শিক্ষার্থীরনাম"],
  phone: ["mobile", "mobileno", "mobilenumber", "phone", "phoneno", "phonenumber", "contact", "contactno", "studentmobile", "studentphone", "মোবাইল", "ফোন", "মোবাইলনম্বর"],
  course: ["course", "coursename", "কোর্স", "কোর্সেরনাম"],
  batch: ["batch", "batchname", "ব্যাচ"],
  admitted_on: ["admissiondate", "admitted", "admittedon", "dateofadmission", "admission", "joiningdate", "ভর্তিরতারিখ", "ভর্তি"],
  opening_due: ["due", "dues", "balance", "duebalance", "currentdue", "remaining", "outstanding", "বাকি", "বকেয়া", "বাকিটাকা"],
  total_fee: ["totalfee", "totalfees", "fee", "fees", "coursefee", "total", "মোটফি", "ফি"],
  paid: ["paid", "totalpaid", "paidamount", "deposit", "জমা", "পরিশোধ", "মোটজমা"],
  guardian_name: ["guardian", "guardianname", "father", "fathername", "fathersname", "অভিভাবক", "অভিভাবকেরনাম", "পিতারনাম"],
  guardian_phone: ["guardianphone", "guardianmobile", "guardiancontact", "fatherphone", "fathermobile", "অভিভাবকেরফোন", "অভিভাবকেরমোবাইল"],
  fee_plan: ["plan", "feeplan", "planname", "paymentplan", "প্ল্যান", "ফিপ্ল্যান", "প্ল্যানেরনাম"],
  paid_on: ["paidon", "paidupto", "paiddate", "paymentdate", "জমারতারিখ"],
  blood_group: ["blood", "bloodgroup", "রক্তেরগ্রুপ", "রক্ত"],
};

function squash(s: string): string {
  return s.toLowerCase().replace(/[\s_.\-:/()'’#]+/g, "");
}

// Picks a column for each field from the header row; each column is used once.
export function autoMap(headers: string[]): Mapping {
  const keys = headers.map((h) => squash(h ?? ""));
  const used = new Set<number>();
  const mapping = Object.fromEntries(IMPORT_FIELDS.map((f) => [f, null])) as Mapping;
  for (const f of IMPORT_FIELDS) {
    const i = keys.findIndex((k, idx) => !used.has(idx) && k !== "" && ALIASES[f].includes(k));
    if (i >= 0) {
      mapping[f] = i;
      used.add(i);
    }
  }
  return mapping;
}

export function cellText(v: Cell): string {
  if (v === null || v === undefined) return "";
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? "" : v.toISOString().slice(0, 10);
  if (typeof v === "number") return Number.isInteger(v) ? String(v) : String(v);
  return String(v).replace(/\s+/g, " ").trim();
}

function ymd(y: number, m: number, d: number): string | null {
  if (y < 1950 || y > 2100) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return dt.toISOString().slice(0, 10);
}

// A date cell as YYYY-MM-DD: an Excel date, an Excel day number, or text as dd/mm/yyyy,
// dd-mm-yyyy, dd.mm.yyyy or yyyy-mm-dd (English or Bangla digits). "" for an empty cell,
// null for one that cannot be read.
export function parseDateCell(v: Cell): string | null {
  if (v === null || v === undefined || v === "") return "";
  if (v instanceof Date) {
    if (Number.isNaN(v.getTime())) return null;
    return ymd(v.getUTCFullYear(), v.getUTCMonth() + 1, v.getUTCDate());
  }
  if (typeof v === "number") {
    if (!Number.isFinite(v) || v < 1 || v > 80000) return null;
    const dt = new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 86400000);
    return ymd(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
  }
  const s = toAsciiDigits(String(v)).trim();
  if (!s) return "";
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(s);
  if (m) return ymd(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})$/.exec(s);
  if (m) {
    const y = m[3].length === 2 ? 2000 + +m[3] : +m[3];
    return ymd(y, +m[2], +m[1]);
  }
  return null;
}

// A money cell: a number (may be zero or negative), "" for empty, null when unreadable.
export function parseMoneyCell(v: Cell): number | "" | null {
  if (v === null || v === undefined || v === "") return "";
  if (typeof v === "number") return Number.isFinite(v) ? Math.round(v * 100) / 100 : null;
  if (typeof v !== "string") return null;
  let s = toAsciiDigits(v).replace(/[৳,\s]|tk\.?|taka|টাকা/gi, "");
  if (!s) return "";
  // "5,000/-", the way it is written by hand.
  s = s.replace(/\/[-−–=]?$/, "");
  let neg = false;
  if (/^\(.*\)$/.test(s)) {
    neg = true;
    s = s.slice(1, -1);
  }
  if (s.startsWith("-") || s.startsWith("−")) {
    neg = !neg;
    s = s.slice(1);
  }
  if (!/^\d{1,10}(\.\d{1,2})?$/.test(s)) return null;
  const n = Number(s);
  return neg ? -n : n;
}

// A mobile number cell. Excel drops the leading 0 of a number typed as a number
// (1711234567), so a 10-digit 1XXXXXXXXX gets it back.
export function phoneCell(v: Cell): { text: string; phone: string | null } {
  const text = cellText(v);
  if (!text) return { text, phone: "" };
  const ascii = toAsciiDigits(text).replace(/\.0+$/, "");
  return { text, phone: normalizeBdPhone(/^1[3-9]\d{8}$/.test(ascii) ? `0${ascii}` : ascii) };
}

// A blood group as the ID cards write it, "B +(ve)" or "B+"; "" for an empty cell or a line to write on,
// null when it cannot be read.
export function bloodCell(v: Cell): string | null {
  const s = cellText(v).toUpperCase().replace(/[−–]/g, "-");
  if (/^[\s_.\-]*$/.test(s)) return "";
  const m = /^(A|B|AB|O)([+-])$/.exec(s.replace(/[\s()]|VE/g, ""));
  return m ? m[1] + m[2] : null;
}

// A small CSV reader: quoted fields, doubled quotes, commas and line breaks inside quotes.
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const s = text.replace(/^﻿/, "");
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '"') {
        if (s[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && s[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  if (field !== "" || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

export function toCsv(rows: (string | number)[][]): string {
  const esc = (v: string | number) => {
    const s = String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  // A BOM so Excel opens Bangla text correctly.
  return "﻿" + rows.map((r) => r.map(esc).join(",")).join("\r\n");
}

// ---------------------------------------------------------------------------
// Checking rows
// ---------------------------------------------------------------------------

export type CourseRef = { id: string; name: string; code: string | null };
export type BatchRef = { id: string; name: string; course_id: string };
// A course's shared, active plan; a row's plan is found by name within its course.
export type PlanRef = { id: string; name: string; course_id: string; total?: number };
export type ExistingStudent = {
  id: string;
  full_name: string;
  phone: string | null;
  guardian_name: string | null;
  guardian_phone: string | null;
  course_id: string | null;
  batch_id: string | null;
  admitted_on: string | null;
  hasOpening: boolean;
  blood_group?: string | null;
  /** A fee payment of theirs is in MY ITTC already. */
  hasPaid?: boolean;
};

// What goes to import_students for one row. Empty strings mean "leave as it is".
export type ImportPayload = {
  row_no: number;
  student_code: string;
  full_name: string;
  phone: string;
  guardian_name: string;
  guardian_phone: string;
  course_id: string;
  batch_id: string;
  admitted_on: string;
  opening_due: number | null;
  fee_plan_id: string;
  blood_group: string;
  /** Paid before MY ITTC: taken off the instalments of the plan. */
  paid_before: number | null;
  paid_on: string;
};

export type RowStatus = "new" | "update" | "same" | "problem";

export type PreviewRow = {
  rowNo: number;
  code: string;
  name: string;
  course: string;
  batch: string;
  due: number | null; // what will be added as the old balance, or what is left of the plan
  paid: number | null; // what will be set as paid before
  status: RowStatus;
  problems: string[];
  notes: string[];
  payload: ImportPayload | null;
  raw: string[];
};

const CODE = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,39}$/;

function key(s: string): string {
  return s.toLowerCase().replace(/\s+/g, " ").trim();
}

export function checkRows({
  rows,
  mapping,
  courses,
  batches,
  plans = [],
  existing,
  firstRowNo = 2,
}: {
  rows: Cell[][];
  mapping: Mapping;
  courses: CourseRef[];
  batches: BatchRef[];
  plans?: PlanRef[];
  existing: Map<string, ExistingStudent>;
  firstRowNo?: number;
}): PreviewRow[] {
  const courseBy = new Map<string, CourseRef>();
  for (const c of courses) {
    courseBy.set(key(c.name), c);
    if (c.code) courseBy.set(key(c.code), c);
  }
  const courseName = new Map(courses.map((c) => [c.id, c.name]));
  const batchName = new Map(batches.map((b) => [b.id, b.name]));
  const seen = new Map<string, number>();
  const out: PreviewRow[] = [];

  rows.forEach((cells, i) => {
    const rowNo = firstRowNo + i;
    const get = (f: ImportField): Cell => (mapping[f] === null ? null : cells[mapping[f]!]);
    const raw = cells.map(cellText);
    if (raw.every((x) => x === "")) return; // blank line
    const problems: string[] = [];
    const notes: string[] = [];

    const code = cellText(get("student_code"));
    const name = cellText(get("full_name"));
    const upper = code.toUpperCase();
    if (!code) problems.push(say("There is no student ID.", "স্টুডেন্ট ID নেই।"));
    else if (!CODE.test(code)) problems.push(say(`The student ID is not right: "${code}" (English letters, digits and . _ / - are allowed).`, `স্টুডেন্ট ID ঠিক নেই: "${code}" (ইংরেজি অক্ষর, সংখ্যা আর . _ / - চলবে)।`));
    else if (seen.has(upper)) problems.push(say(`The same ID is twice in the file (row ${seen.get(upper)}).`, `একই ID ফাইলে দুবার (সারি ${seen.get(upper)})।`));
    if (code && !seen.has(upper)) seen.set(upper, rowNo);
    const old = code ? existing.get(upper) : undefined;
    if (!old && !name) problems.push(say("There is no name.", "নাম নেই।"));
    if (name.length > 100) problems.push(say("The name is longer than 100 characters.", "নাম ১০০ অক্ষরের বেশি।"));

    const { text: phoneText, phone } = phoneCell(get("phone"));
    if (phone === null) problems.push(say(`The mobile number is not right: "${phoneText}".`, `মোবাইল নম্বর ঠিক নেই: "${phoneText}"।`));
    const { text: gPhoneText, phone: gPhone } = phoneCell(get("guardian_phone"));
    if (gPhone === null) problems.push(say(`The guardian's phone number is not right: "${gPhoneText}".`, `অভিভাবকের ফোন নম্বর ঠিক নেই: "${gPhoneText}"।`));
    const gName = cellText(get("guardian_name"));

    const courseText = cellText(get("course"));
    const course = courseText ? courseBy.get(key(courseText)) : undefined;
    if (courseText && !course) problems.push(say(`The course "${courseText}" is not in the panel. Make it first on the Courses and batches page.`, `কোর্স "${courseText}" প্যানেলে নেই। কোর্স ও ব্যাচ পাতায় আগে বানান।`));
    const batchText = cellText(get("batch"));
    const courseForBatch = course?.id ?? (courseText ? undefined : old?.course_id ?? undefined);
    let batchId = "";
    if (batchText) {
      if (!courseForBatch) {
        if (!courseText) problems.push(say(`There is a batch "${batchText}" but no course.`, `ব্যাচ "${batchText}" আছে, কিন্তু কোর্স নেই।`));
      } else {
        const b = batches.find((x) => x.course_id === courseForBatch && key(x.name) === key(batchText));
        if (b) batchId = b.id;
        else problems.push(say(`The batch "${batchText}" is not in this course. Make it first on the Courses and batches page.`, `ব্যাচ "${batchText}" এই কোর্সে নেই। কোর্স ও ব্যাচ পাতায় আগে বানান।`));
      }
    }

    // The plan is looked up in the row's course (or the student's course when the row gives none).
    const planText = cellText(get("fee_plan"));
    let plan: PlanRef | undefined;
    if (planText) {
      if (!courseForBatch) {
        if (!courseText) problems.push(say(`There is a plan "${planText}" but no course.`, `প্ল্যান "${planText}" আছে, কিন্তু কোর্স নেই।`));
      } else {
        plan = plans.find((x) => x.course_id === courseForBatch && key(x.name) === key(planText));
        if (!plan) problems.push(say(`The plan "${planText}" is not in this course (or is turned off). Check the name on the Fees page.`, `প্ল্যান "${planText}" এই কোর্সে নেই (বা বন্ধ)। ফি পাতায় নাম মিলিয়ে দেখুন।`));
      }
    }

    const admitted = parseDateCell(get("admitted_on"));
    if (admitted === null) problems.push(say(`The admission date could not be read: "${cellText(get("admitted_on"))}".`, `ভর্তির তারিখ পড়া যায়নি: "${cellText(get("admitted_on"))}"।`));

    const blood = bloodCell(get("blood_group"));
    if (blood === null) problems.push(say(`The blood group could not be read: "${cellText(get("blood_group"))}".`, `রক্তের গ্রুপ পড়া যায়নি: "${cellText(get("blood_group"))}"।`));

    // With a plan and a column for what was paid, the plan is the fee and the paid goes off its instalments.
    let due: number | null = null;
    let paid: number | null = null;
    let paidOn = "";
    const byPlan = Boolean(plan) && mapping.paid !== null;
    if (byPlan) {
      const p = parseMoneyCell(get("paid"));
      const t = parseMoneyCell(get("total_fee"));
      const on = parseDateCell(get("paid_on"));
      const total = plan!.total;
      if (p === null || (p !== "" && p < 0)) problems.push(say(`The amount paid could not be read: "${cellText(get("paid"))}".`, `জমা পড়া যায়নি: "${cellText(get("paid"))}"।`));
      if (t === null) problems.push(say(`The total fee could not be read: "${cellText(get("total_fee"))}".`, `মোট ফি পড়া যায়নি: "${cellText(get("total_fee"))}"।`));
      if (on === null) problems.push(say(`The date of the payment could not be read: "${cellText(get("paid_on"))}".`, `জমার তারিখ পড়া যায়নি: "${cellText(get("paid_on"))}"।`));
      if (t && total !== undefined && t !== total)
        problems.push(say(`The total fee is ${t}, but the plan "${plan!.name}" is ${total}.`, `মোট ফি ${t}, কিন্তু প্ল্যান "${plan!.name}" ${total} টাকার।`));
      else if (p && total !== undefined && p > total)
        problems.push(say(`Paid ${p} is more than the plan's ${total}.`, `জমা ${p}, প্ল্যানের ${total} টাকার চেয়ে বেশি।`));
      if (old?.hasPaid) notes.push(say("They have payments in MY ITTC already, so nothing is set as paid before.", "এঁর জমা MY ITTC-তে আগেই আছে, তাই আগের জমা আবার বসবে না।"));
      else {
        paid = p || null;
        paidOn = (paid && on) || "";
        if (total !== undefined) due = Math.round((total - (p || 0)) * 100) / 100 || null;
        if (paid) notes.push(say(`Paid before: ${paid}`, `আগের জমা: ${paid}`));
      }
    }
    // Otherwise the old balance: the due column, or total fee minus paid.
    else if (mapping.opening_due !== null) {
      const d = parseMoneyCell(get("opening_due"));
      if (d === null) problems.push(say(`The amount due could not be read: "${cellText(get("opening_due"))}".`, `বাকি টাকা পড়া যায়নি: "${cellText(get("opening_due"))}"।`));
      else if (d !== "") due = d;
    } else if (mapping.total_fee !== null && mapping.paid !== null) {
      const t = parseMoneyCell(get("total_fee"));
      const p = parseMoneyCell(get("paid"));
      if (t === null) problems.push(say(`The total fee could not be read: "${cellText(get("total_fee"))}".`, `মোট ফি পড়া যায়নি: "${cellText(get("total_fee"))}"।`));
      if (p === null) problems.push(say(`The amount paid could not be read: "${cellText(get("paid"))}".`, `জমা পড়া যায়নি: "${cellText(get("paid"))}"।`));
      if (t !== null && p !== null && (t !== "" || p !== "")) due = Math.round(((t || 0) - (p || 0)) * 100) / 100;
    }
    if (due !== null && due < 0) {
      notes.push(say(`The amount due is negative (${due}, paid in advance). The student will come in; correct the money by hand later.`, `বাকি ঋণাত্মক (${due}, অগ্রিম দেওয়া)। ছাত্রটি আসবে, টাকা পরে হাতে ঠিক করুন।`));
      due = null;
    } else if (due === 0) due = null;
    if (due !== null && due >= 10_000_000_000) {
      problems.push(say("The amount due is far too large.", "বাকি টাকা অনেক বড়।"));
      due = null;
    }
    if (due !== null && !byPlan && old?.hasOpening) {
      notes.push(say("The old dues were entered before and will not be entered again.", "পুরনো বাকি আগেই বসানো, আবার বসবে না।"));
      due = null;
    }

    const shown = {
      code,
      name: name || old?.full_name || "",
      course: course?.name ?? (old?.course_id ? courseName.get(old.course_id) ?? "" : ""),
      batch: batchId ? batchName.get(batchId) ?? batchText : old?.batch_id && !courseText ? batchName.get(old.batch_id) ?? "" : "",
    };

    if (problems.length) {
      out.push({ rowNo, ...shown, due: null, paid: null, status: "problem", problems, notes, payload: null, raw });
      return;
    }

    const payload: ImportPayload = {
      row_no: rowNo,
      student_code: code,
      full_name: name,
      phone: phone || "",
      guardian_name: gName,
      guardian_phone: gPhone || "",
      course_id: course?.id ?? "",
      batch_id: batchId,
      admitted_on: admitted || "",
      opening_due: byPlan ? null : due,
      fee_plan_id: plan?.id ?? "",
      blood_group: blood || "",
      paid_before: paid,
      paid_on: paidOn,
    };
    if (plan) notes.push(say(`Plan: ${plan.name} (not given again if they already have it)`, `প্ল্যান: ${plan.name} (আগে থেকে থাকলে আবার বসবে না)`));

    let status: RowStatus = "new";
    if (old) {
      // The same rules as import_students: only filled cells, and a new course takes the
      // row's batch (or none).
      const changes: string[] = [];
      const diff = (label: string, before: string | null, after: string) => {
        if (after && after !== (before ?? "")) changes.push(`${label}: ${before || "—"} → ${after}`);
      };
      diff(say("Name", "নাম"), old.full_name, name);
      diff(say("Mobile", "মোবাইল"), old.phone, payload.phone);
      diff(say("Guardian", "অভিভাবক"), old.guardian_name, gName);
      diff(say("Guardian's phone", "অভিভাবকের ফোন"), old.guardian_phone, payload.guardian_phone);
      diff(say("Admission", "ভর্তি"), old.admitted_on, payload.admitted_on);
      diff(say("Blood group", "রক্তের গ্রুপ"), old.blood_group ?? null, payload.blood_group);
      if (course && course.id !== old.course_id) {
        changes.push(say(`Course: ${(old.course_id && courseName.get(old.course_id)) || "—"} → ${course.name}`, `কোর্স: ${(old.course_id && courseName.get(old.course_id)) || "—"} → ${course.name}`));
        if ((old.batch_id ?? "") !== batchId)
          changes.push(say(`Batch: ${(old.batch_id && batchName.get(old.batch_id)) || "—"} → ${batchName.get(batchId) || "—"}`, `ব্যাচ: ${(old.batch_id && batchName.get(old.batch_id)) || "—"} → ${batchName.get(batchId) || "—"}`));
      } else if (batchId && batchId !== old.batch_id) {
        changes.push(say(`Batch: ${(old.batch_id && batchName.get(old.batch_id)) || "—"} → ${batchName.get(batchId)}`, `ব্যাচ: ${(old.batch_id && batchName.get(old.batch_id)) || "—"} → ${batchName.get(batchId)}`));
      }
      notes.unshift(...changes);
      status = changes.length || due !== null || plan ? "update" : "same";
      if (!changes.length && due !== null && !byPlan) notes.unshift(say("Only the old dues will be entered.", "শুধু পুরনো বাকি বসবে।"));
    }
    out.push({ rowNo, ...shown, due, paid, status, problems, notes, payload, raw });
  });
  return out;
}

export function summarize(rows: PreviewRow[]) {
  const count = (s: RowStatus) => rows.filter((r) => r.status === s).length;
  return {
    new: count("new"),
    update: count("update"),
    same: count("same"),
    problem: count("problem"),
    dueTotal: Math.round(rows.reduce((sum, r) => sum + (r.due ?? 0), 0) * 100) / 100,
    dueCount: rows.filter((r) => r.due !== null).length,
    paidTotal: Math.round(rows.reduce((sum, r) => sum + (r.paid ?? 0), 0) * 100) / 100,
    paidCount: rows.filter((r) => r.paid !== null).length,
  };
}
