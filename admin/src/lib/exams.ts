// Exams: who may sit, the exam fee and the admit cards. The database works out where each student
// stands (exam_sheet); here are its words, the form and the lists.
import type { StaffRole } from "@/lib/roles";
import { parseAmount, parseDate, toAsciiDigits } from "@/lib/money";
import { csvField } from "@/lib/student-list";
import { say } from "@/lib/say";

export type ExamStatus = "draft" | "open" | "closed";
/** The first thing in a student's way, or "open". */
export type CardState = "undecided" | "not_allowed" | "inactive" | "draft" | "closed" | "fee" | "dues" | "photo" | "waiting" | "open";

export type ExamRow = {
  id: string;
  name: string;
  status: ExamStatus;
  starts_on: string;
  fee: number;
  course: string;
  batch: string;
  students: number;
  may_sit: number;
  undecided: number;
  open: number;
};

export type Exam = {
  id: string;
  name: string;
  batch_id: string;
  starts_on: string;
  fee: number;
  fee_due_on: string | null;
  opens_before: number;
  opens_on: string;
  need_fee: boolean;
  need_dues: boolean;
  need_photo: boolean;
  min_attendance: number | null;
  classes_from: string | null;
  subjects: string[];
  routine_url: string | null;
  status: ExamStatus;
};

export type ExamStudent = {
  id: string;
  code: string;
  name: string;
  status: string;
  photo_path: string | null;
  attendance: number | null;
  may_sit: boolean | null;
  reason: string | null;
  allowed_at: string | null;
  allowed_reason: string | null;
  allowed_by: string | null;
  card_no: number | null;
  token: string;
  card_seen_at: string | null;
  installment_id: string | null;
  fee_left: number;
  dues_left: number;
  state: CardState;
};

export type ExamSheet = {
  exam: Exam;
  course: string;
  batch: string;
  session: string | null;
  today: string;
  fee_collected: number;
  fee_asked: number;
  students: ExamStudent[];
};

export const EXAM_STATUS: Record<ExamStatus, { label: string; tone: "neutral" | "ok" | "warn" }> = {
  draft: { get label() {
    return say("Draft", "খসড়া");
  }, tone: "warn" },
  open: { get label() {
    return say("Running", "চলছে");
  }, tone: "ok" },
  closed: { get label() {
    return say("Over", "শেষ");
  }, tone: "neutral" },
};

type Tone = "neutral" | "warn" | "ok" | "bad" | "accent";
export const CARD_STATE: Record<CardState, { label: string; tone: Tone }> = {
  open: { get label() {
    return say("Open", "খোলা");
  }, tone: "ok" },
  waiting: { get label() {
    return say("Ready, day not come", "তৈরি, দিন আসেনি");
  }, tone: "accent" },
  fee: { get label() {
    return say("Locked: exam fee", "বন্ধ: পরীক্ষার ফি");
  }, tone: "bad" },
  dues: { get label() {
    return say("Locked: older dues", "বন্ধ: আগের বকেয়া");
  }, tone: "bad" },
  photo: { get label() {
    return say("Locked: no photo", "বন্ধ: ছবি নেই");
  }, tone: "bad" },
  undecided: { get label() {
    return say("Not decided", "সিদ্ধান্ত হয়নি");
  }, tone: "warn" },
  not_allowed: { get label() {
    return say("May not sit", "বসতে পারবে না");
  }, tone: "neutral" },
  inactive: { get label() {
    return say("Not studying now", "এখন পড়ছে না");
  }, tone: "neutral" },
  draft: { get label() {
    return say("List not finished", "তালিকা শেষ হয়নি");
  }, tone: "neutral" },
  closed: { get label() {
    return say("Exam over", "পরীক্ষা শেষ");
  }, tone: "neutral" },
};

/** What class attendance says: true may sit, false may not, null: the office decides alone. */
export function suggestion(attendance: number | null, min: number | null): boolean | null {
  if (min === null) return true;
  return attendance === null ? null : attendance >= min;
}

/** Those the overview's filter shows, of all who may sit. */
export const EXAM_FILTERS = ["all", "open", "fee", "dues", "photo"] as const;
export type ExamFilter = (typeof EXAM_FILTERS)[number];
export function inFilter(s: ExamStudent, f: ExamFilter): boolean {
  if (f === "open") return s.state === "open" || s.state === "waiting";
  if (f === "fee") return s.fee_left > 0;
  if (f === "dues") return s.dues_left > 0;
  if (f === "photo") return !s.photo_path;
  return true;
}

/** Those still in the way of their own card for money: the ones to remind. */
export const owing = (students: ExamStudent[]) => students.filter((s) => s.state === "fee" || s.state === "dues");

/** Cards to print: open ones, and with early also those only waiting for the day. */
export const printable = (students: ExamStudent[], early = false) =>
  students.filter((s) => s.state === "open" || (early && s.state === "waiting")).sort((a, b) => (a.card_no ?? 0) - (b.card_no ?? 0));

/** A card's number and seat, as printed: 0007. */
export const cardNo = (n: number | null) => String(n ?? 0).padStart(4, "0");

/** The path an admit card's QR opens. */
export const examCardPath = (token: string) => `/e/${token}`;

/** Rows of one page of the hall sheet. */
export const HALL_ROWS = 18;
export function pages<T>(rows: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < rows.length; i += size) out.push(rows.slice(i, i + size));
  return out;
}

export function canManage(role: StaffRole): boolean {
  return role === "super_admin" || role === "accounts";
}

// ---------------------------------------------------------------------------
// The form
// ---------------------------------------------------------------------------
export type ExamInput = {
  name: string;
  batch_id: string;
  starts_on: string;
  fee: number;
  fee_due_on: string | null;
  opens_before: number;
  need_fee: boolean;
  need_dues: boolean;
  need_photo: boolean;
  min_attendance: number | null;
  classes_from: string | null;
  subjects: string[];
  routine_url: string | null;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function whole(raw: string, min: number, max: number): number | null {
  const t = toAsciiDigits(raw).trim();
  if (!/^\d{1,3}$/.test(t)) return null;
  const n = Number(t);
  return n >= min && n <= max ? n : null;
}

/** The exam form, read: the exam, or what is wrong with each box. subjects: one name in each. */
export function readExamForm(v: Record<string, string>, subjects: string[]): { ok: true; exam: ExamInput } | { ok: false; errors: Record<string, string> } {
  const e: Record<string, string> = {};
  const name = (v.name ?? "").trim();
  if (!name) e.name = say("Write the name of the exam.", "পরীক্ষার নাম লিখুন।");
  else if (name.length > 120) e.name = say("The name is too long.", "নামটা বেশি লম্বা।");
  if (!UUID.test(v.batch_id ?? "")) e.batch_id = say("Choose the batch.", "ব্যাচ বেছে নিন।");
  const starts = parseDate(v.starts_on ?? "");
  if (!starts) e.starts_on = say("Give the first day of the exam.", "পরীক্ষা শুরুর দিন দিন।");
  const feeText = (v.fee ?? "").trim();
  const fee = feeText === "" || /^[0০.]+$/.test(feeText) ? 0 : parseAmount(feeText);
  if (fee === null) e.fee = say("The amount is not right.", "টাকার অঙ্কটা ঠিক নেই।");
  const due = parseDate(v.fee_due_on ?? "");
  if (fee && !due) e.fee_due_on = say("Give the last day to pay.", "টাকা দেওয়ার শেষ দিন দিন।");
  else if (fee && due && starts && due > starts) e.fee_due_on = say("The last day to pay cannot be after the exam starts.", "টাকা দেওয়ার শেষ দিন পরীক্ষা শুরুর পরে হতে পারে না।");
  const before = whole(v.opens_before ?? "", 0, 60);
  if (before === null) e.opens_before = say("Between 0 and 60 days.", "০ থেকে ৬০ দিনের মধ্যে।");
  const minText = (v.min_attendance ?? "").trim();
  const min = minText ? whole(minText, 1, 100) : null;
  if (minText && min === null) e.min_attendance = say("Between 1 and 100, or leave it empty.", "১ থেকে ১০০-র মধ্যে, নয়তো খালি রাখুন।");
  const from = (v.classes_from ?? "").trim();
  if (from && !parseDate(from)) e.classes_from = say("The date is not right.", "তারিখটা ঠিক নেই।");
  const names = [...new Set(subjects.map((s) => s.trim()).filter(Boolean))];
  if (!names.length) e.subjects = say("Choose or write at least one subject.", "অন্তত একটা বিষয় বাছুন বা লিখুন।");
  else if (names.length > 30 || names.some((s) => s.length > 150)) e.subjects = say("At most 30 subjects, each within 150 letters.", "সর্বোচ্চ ৩০টা বিষয়, প্রতিটা ১৫০ অক্ষরের মধ্যে।");
  const routine = (v.routine_url ?? "").trim();
  if (routine && (!/^https:\/\/[^\s<>"]+$/.test(routine) || routine.length > 500)) e.routine_url = say("Paste the whole address of the notice, starting with https://", "নোটিশের পুরো ঠিকানা দিন, https:// দিয়ে শুরু।");
  if (Object.keys(e).length) return { ok: false, errors: e };
  return {
    ok: true,
    exam: {
      name,
      batch_id: v.batch_id,
      starts_on: starts!,
      fee: fee!,
      fee_due_on: fee ? due : null,
      opens_before: before!,
      need_fee: v.need_fee === "on",
      need_dues: v.need_dues === "on",
      need_photo: v.need_photo === "on",
      min_attendance: min,
      classes_from: from ? parseDate(from) : null,
      subjects: names,
      routine_url: routine || null,
    },
  };
}

// ---------------------------------------------------------------------------
// The LMS on the college website
// ---------------------------------------------------------------------------
export type LmsBatch = { known: boolean; subjects: string[]; attendance: Record<string, number> };

/** The website's answer, cleaned; null when it is not one. Names are English, as the card is. */
export function readLms(raw: unknown): LmsBatch | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as { known?: unknown; subjects?: unknown; attendance?: unknown };
  if (typeof r.known !== "boolean" || !Array.isArray(r.subjects) || !r.attendance || typeof r.attendance !== "object") return null;
  const subjects = r.subjects.flatMap((s) => (s && typeof s.en === "string" && s.en.trim() ? [s.en.trim().slice(0, 150)] : []));
  const attendance: Record<string, number> = {};
  for (const [id, n] of Object.entries(r.attendance)) if (UUID.test(id) && typeof n === "number" && n >= 0 && n <= 100) attendance[id] = Math.round(n);
  return { known: r.known, subjects: [...new Set(subjects)], attendance };
}

// ---------------------------------------------------------------------------
// Excel (CSV) and the reminder
// ---------------------------------------------------------------------------
export function examCsv(sheet: ExamSheet): string {
  const yes = (b: boolean | null) => (b === null ? "" : b ? say("Yes", "হ্যাঁ") : say("No", "না"));
  const lines = [
    [say("Seat", "আসন"), "Student ID", say("Name", "নাম"), say("Class attendance %", "ক্লাসে হাজিরা %"), say("May sit", "বসতে পারবে"), say("Reason", "কারণ"), say("Exam fee left", "পরীক্ষার ফি বাকি"), say("Older dues", "আগের বকেয়া"), say("Admit card", "প্রবেশপত্র"), say("Special permission", "বিশেষ অনুমতি")],
    ...sheet.students.map((s) => [s.card_no, s.code, s.name, s.attendance, yes(s.may_sit), s.reason, s.fee_left, s.dues_left, CARD_STATE[s.state].label, s.allowed_reason]),
  ];
  return `\ufeff${lines.map((l) => l.map(csvField).join(",")).join("\r\n")}\r\n`;
}

/** The reminder's text to start from; {name} and {institution} are filled in for each. */
export function examReminder(e: { name: string; starts: string; due: string; fee: string | null }): string {
  return say(
    `{name}, ${e.name} starts on ${e.starts}. ${e.fee ? `Please pay the exam fee (${e.fee}) and any older dues` : "Please pay your older dues"} by ${e.due} to get the admit card. {institution}`,
    `{name}, ${e.name} শুরু ${e.starts}। প্রবেশপত্র পেতে ${e.due} তারিখের মধ্যে ${e.fee ? `পরীক্ষার ফি (${e.fee}) ও আগের বকেয়া` : "আগের বকেয়া"} পরিশোধ করুন। {institution}`,
  );
}
