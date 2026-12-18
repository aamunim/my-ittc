import type { Database } from "@/lib/database.types";
import { normalizeBdPhone } from "@/lib/phone";

type StudentStatus = Database["public"]["Enums"]["student_status"];
const STATUSES: StudentStatus[] = ["active", "completed", "dropped", "archived"];
export const BLOOD_GROUPS = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"] as const;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type StudentInput = {
  student_code: string;
  full_name: string;
  phone: string | null;
  guardian_name: string | null;
  guardian_phone: string | null;
  course_id: string | null;
  batch_id: string | null;
  admitted_on: string | null;
  blood_group: string | null;
  status: StudentStatus;
};

export type StudentErrors = Partial<Record<keyof StudentInput | "fee_plan", string>>;

function text(formData: FormData, name: string): string {
  return String(formData.get(name) ?? "").trim();
}

// Reads and checks the student form with the same rules as the database, so mistakes are shown
// next to the field instead of as a database error.
// New IDs are upper-cased (`{ upperCaseCode: true }`). On edit the ID is kept as typed, so an
// imported lower-case ID that nobody changed stays exactly as printed on cards; the database
// treats IDs that differ only in case as the same.
export function parseStudentForm(
  formData: FormData,
  { upperCaseCode = false }: { upperCaseCode?: boolean } = {},
): { ok: true; value: StudentInput } | { ok: false; errors: StudentErrors } {
  const errors: StudentErrors = {};

  const typedCode = text(formData, "student_code");
  const student_code = upperCaseCode ? typedCode.toUpperCase() : typedCode;
  if (!student_code) errors.student_code = "Student ID লিখুন।";
  else if (!/^[A-Za-z0-9][A-Za-z0-9._/-]{0,39}$/.test(student_code))
    errors.student_code = "শুধু ইংরেজি অক্ষর, সংখ্যা আর - . / _ (৪০ অক্ষর পর্যন্ত)।";

  const full_name = text(formData, "full_name").replace(/\s+/g, " ");
  if (!full_name) errors.full_name = "নাম লিখুন।";
  else if (full_name.length > 120) errors.full_name = "নাম ১২০ অক্ষরের মধ্যে রাখুন।";

  const phoneRaw = text(formData, "phone");
  const phone = phoneRaw ? normalizeBdPhone(phoneRaw) : null;
  if (phoneRaw && !phone) errors.phone = "০১ দিয়ে শুরু ১১ অঙ্কের মোবাইল নম্বর লিখুন (ইংরেজি অঙ্কে)।";

  const guardian_name = text(formData, "guardian_name").replace(/\s+/g, " ") || null;
  if (guardian_name && guardian_name.length > 120) errors.guardian_name = "নাম ১২০ অক্ষরের মধ্যে রাখুন।";

  const guardianRaw = text(formData, "guardian_phone");
  const guardian_phone = guardianRaw ? normalizeBdPhone(guardianRaw) : null;
  if (guardianRaw && !guardian_phone)
    errors.guardian_phone = "০১ দিয়ে শুরু ১১ অঙ্কের মোবাইল নম্বর লিখুন (ইংরেজি অঙ্কে)।";

  const course_id = text(formData, "course_id") || null;
  if (course_id && !UUID.test(course_id)) errors.course_id = "কোর্স বাছুন।";
  const batch_id = text(formData, "batch_id") || null;
  if (batch_id && !UUID.test(batch_id)) errors.batch_id = "ব্যাচ বাছুন।";
  if (batch_id && !course_id) errors.batch_id = "ব্যাচের আগে কোর্স বাছুন।";

  const admitted_on = text(formData, "admitted_on") || null;
  if (admitted_on && (!/^\d{4}-\d{2}-\d{2}$/.test(admitted_on) || Number.isNaN(Date.parse(admitted_on))))
    errors.admitted_on = "সঠিক তারিখ দিন।";

  const blood_group = text(formData, "blood_group").toUpperCase() || null;
  if (blood_group && !(BLOOD_GROUPS as readonly string[]).includes(blood_group)) errors.blood_group = "তালিকা থেকে বাছুন।";

  const statusRaw = text(formData, "status") || "active";
  const status = STATUSES.includes(statusRaw as StudentStatus) ? (statusRaw as StudentStatus) : null;
  if (!status) errors.status = "অবস্থা বাছুন।";

  if (Object.keys(errors).length > 0 || !status) return { ok: false, errors };
  return {
    ok: true,
    value: { student_code, full_name, phone, guardian_name, guardian_phone, course_id, batch_id, admitted_on, blood_group, status },
  };
}

// A database error from saving a student, in words staff can act on.
export function studentSaveError(error: { code?: string; message?: string }): { field?: keyof StudentInput; message: string } {
  if (error.code === "23505") return { field: "student_code", message: "এই Student ID-তে আগে থেকেই একজন স্টুডেন্ট আছেন।" };
  if (error.code === "23503") return { field: "batch_id", message: "ব্যাচটি এই কোর্সের নয়।" };
  if (error.code === "42501") return { message: "স্টুডেন্টের তথ্য বদলানোর অনুমতি আপনার নেই।" };
  if (error.code === "22008" || error.code === "22007") return { field: "admitted_on", message: "সঠিক তারিখ দিন।" };
  if (error.code === "23514") return { message: "কিছু তথ্য নিয়মে মেলেনি। ঘরগুলো আবার দেখুন।" };
  return { message: "সেভ করা যায়নি। আবার চেষ্টা করুন।" };
}
