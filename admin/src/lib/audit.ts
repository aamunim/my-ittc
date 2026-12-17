// The audit log page: turns audit_log rows (whole old and new rows as JSON) into short Bangla
// lines with only the fields that changed.
import { APPROVAL_STATUS } from "@/lib/approvals";
import { bnDateTime } from "@/lib/format";
import { APPROVAL_KIND_NAMES, STUDENT_STATUS_NAMES } from "@/lib/labels";
import { ROLE_NAMES, type StaffRole } from "@/lib/roles";

export const AUDIT_PAGE_SIZE = 50;

// Filter "কী": groups of tables.
export const AUDIT_GROUPS = {
  students: { label: "ছাত্র", tables: ["students"] },
  installments: { label: "কিস্তি", tables: ["student_installments"] },
  receipts: { label: "রসিদ (বাতিল)", tables: ["receipts"] },
  approvals: { label: "অনুমোদন", tables: ["approvals", "approval_messages"] },
  courses: { label: "কোর্স, ব্যাচ, সেশন", tables: ["courses", "batches", "academic_sessions"] },
  fees: {
    label: "ফি প্ল্যান, ফি-র খাত, ছাড়ের নিয়ম, বিলম্ব ফি",
    tables: ["fee_plans", "fee_plan_installments", "fee_plan_items", "fee_heads", "discount_rules", "late_fee_exemptions", "plan_updates"],
  },
  staff: { label: "স্টাফ", tables: ["staff"] },
  settings: { label: "সেটিং", tables: ["app_settings", "campuses", "receipt_templates", "receipt_series", "id_card_design"] },
  import: { label: "ইমপোর্ট", tables: ["import_batches"] },
  cash: { label: "ক্যাশ মেলানো", tables: ["cash_closings"] },
} as const;
export type AuditGroup = keyof typeof AUDIT_GROUPS;
export const isAuditGroup = (v: unknown): v is AuditGroup => typeof v === "string" && Object.hasOwn(AUDIT_GROUPS, v);

export const AUDIT_ACTIONS = { INSERT: "নতুন", UPDATE: "বদল", DELETE: "মুছে ফেলা", SECURITY: "নিরাপত্তা", APP_LOGIN: "অ্যাপ লগইন" } as const;

// A student's app sign-in, changed on the panel (action APP_LOGIN). Never the password itself.
export const APP_LOGIN_EVENTS: Record<string, string> = {
  password_set: "অফিস থেকে পাসওয়ার্ড দেওয়া হয়েছে",
  disabled: "পাসওয়ার্ড লগইন বন্ধ",
  enabled: "পাসওয়ার্ড লগইন আবার চালু",
  unlocked: "তালা খোলা হয়েছে",
};

// Account security work from the staff page (log_staff_security), by event.
export const SECURITY_EVENTS: Record<string, string> = {
  password_set: "নতুন পাসওয়ার্ড বসানো হয়েছে",
  password_link: "পাসওয়ার্ড রিসেট লিংক তৈরি হয়েছে",
  password_email: "পাসওয়ার্ড রিসেট ইমেইল পাঠানো হয়েছে",
  mfa_reset: "2FA রিসেট হয়েছে",
};
export type AuditAction = keyof typeof AUDIT_ACTIONS;
export const isAuditAction = (v: unknown): v is AuditAction => typeof v === "string" && Object.hasOwn(AUDIT_ACTIONS, v);

const TABLE_NAMES: Record<string, string> = {
  students: "ছাত্র",
  student_installments: "কিস্তি",
  receipts: "রসিদ",
  approvals: "অনুমোদন",
  approval_messages: "অনুমোদনের প্রশ্ন-উত্তর",
  courses: "কোর্স",
  batches: "ব্যাচ",
  academic_sessions: "সেশন",
  fee_plans: "ফি প্ল্যান",
  fee_plan_installments: "ফি প্ল্যানের কিস্তি",
  fee_plan_items: "ফি প্ল্যানের খাত",
  fee_heads: "ফি-র খাত",
  discount_rules: "ছাড়ের নিয়ম",
  late_fee_exemptions: "বিলম্ব ফি-র বাদ",
  plan_updates: "প্ল্যান হালনাগাদ",
  staff: "স্টাফ",
  app_settings: "সেটিং",
  campuses: "ক্যাম্পাস",
  receipt_templates: "রসিদের নকশা",
  receipt_series: "রসিদ নম্বরের সিরিজ",
  id_card_design: "আইডি কার্ডের নকশা",
  import_batches: "ইমপোর্ট",
  cash_closings: "ক্যাশ মেলানো",
};

const FIELD_NAMES: Record<string, string> = {
  student_code: "আইডি",
  full_name: "নাম",
  phone: "ফোন",
  guardian_name: "অভিভাবক",
  guardian_phone: "অভিভাবকের ফোন",
  course_id: "কোর্স",
  batch_id: "ব্যাচ",
  academic_session_id: "সেশন",
  admitted_on: "ভর্তির তারিখ",
  status: "অবস্থা",
  photo_path: "ছবি",
  blood_group: "রক্তের গ্রুপ",
  config: "নকশা",
  seq: "ক্রম",
  label: "নাম",
  due_on: "শেষ তারিখ",
  due_offset_days: "ভর্তির কত দিন পরে",
  fee_plan_id: "ফি প্ল্যান",
  fee_head_id: "ফি-র খাত",
  amount: "টাকা",
  name: "নাম",
  name_bn: "নাম (বাংলা)",
  name_en: "নাম (ইংরেজি)",
  code: "কোড",
  active: "চালু",
  activated_at: "প্রথম চালু",
  value: "ছাড়ের মান",
  always_approve: "সবসময় অনুমোদনে",
  version: "সংস্করণ",
  mode: "কোন কিস্তি",
  dates: "তারিখও",
  students: "স্টুডেন্ট",
  installments: "কিস্তি",
  amount_change: "বাকিতে পার্থক্য",
  sort_order: "ক্রম",
  starts_on: "শুরু",
  ends_on: "শেষ",
  role: "ভূমিকা",
  cancelled_at: "বাতিলের সময়",
  cancelled_by: "বাতিল করেছেন",
  cancel_reason: "বাতিলের কারণ",
  kind: "ধরন",
  reason: "কারণ",
  decided_by: "সিদ্ধান্ত দিয়েছেন",
  decided_at: "সিদ্ধান্তের সময়",
  decision_note: "সিদ্ধান্তের নোট",
  approved_amount: "অনুমোদিত অঙ্ক",
  question_open: "প্রশ্নের উত্তর বাকি",
  body: "লেখা",
  note: "নোট",
  file_name: "ফাইল",
  undone_at: "ফেরানোর সময়",
  partial_payment_enabled: "অনলাইনে আংশিক পেমেন্ট",
  discount_approval_threshold: "অনুমোদনের সীমা",
  receipt_prefix: "রসিদ নম্বরের শুরু",
  default_amount: "সাধারণ অঙ্ক",
  require_staff_mfa: "স্টাফের 2FA বাধ্যতামূলক",
  gateway_charge_payer: "গেটওয়ে চার্জ কে দেবে",
  late_fee_enabled: "বিলম্ব ফি",
  late_fee_amount: "বিলম্ব ফি-র পরিমাণ",
  late_fee_grace_days: "বিলম্ব ফি-র ছাড়ের দিন",
  late_fee_tier2_amount: "বিলম্ব ফি-র দ্বিতীয় ধাপ",
  late_fee_tier2_days: "দ্বিতীয় ধাপের দিন",
  institution_name_bn: "প্রতিষ্ঠানের নাম (বাংলা)",
  institution_name_en: "প্রতিষ্ঠানের নাম (ইংরেজি)",
  institution_address: "ঠিকানা",
  institution_phone: "প্রতিষ্ঠানের ফোন",
  institution_web: "ওয়েবসাইট",
  institution_logo: "লোগো",
  receipt_footer: "রসিদের নিচের লেখা",
  online_payment_enabled: "অনলাইন পেমেন্ট",
  sslcommerz_live: "SSLCommerz live",
  public_site_url: "প্যানেলের ঠিকানা",
  paper: "কাগজ",
  is_default: "ডিফল্ট",
  staff_id: "স্টাফ",
  day: "দিন",
  opening: "শুরুতে ড্রয়ারে",
  cash_in: "নগদ নেওয়া",
  cash_out: "নগদ ফেরত",
  expected: "থাকার কথা",
  counted: "গোনা হয়েছে",
  difference: "পার্থক্য",
  closed_at: "মেলানোর সময়",
};

// Bookkeeping fields nobody needs to read.
const HIDDEN = new Set([
  "id", "created_at", "created_by", "updated_at", "updated_by", "campus_id", "verify_token", "pdf_path",
  "template_version_id", "import_batch_id", "gateway_updated_at", "gateway_updated_by", "requested_by",
  "requested_at", "student_id", "receipt_id", "entry_id", "payload", "counts", "undone_by", "user_id",
  "plan_installment_id", "source", "notes",
]);
// Shown only as "changed".
const BULKY = new Set(["institution_logo", "photo_path", "config"]);
const STAFF_FIELDS = new Set(["cancelled_by", "decided_by", "staff_id"]);
const MONEY = new Set(["amount", "default_amount", "discount_approval_threshold", "late_fee_amount", "opening", "cash_in", "cash_out", "expected", "counted", "difference"]);

export type Names = { staff: Map<string, string>; courses: Map<string, string>; batches: Map<string, string> };
export type AuditRow = {
  id: number;
  at: string;
  actor: string | null;
  action: string;
  table_name: string | null;
  row_id: string | null;
  old_data: unknown;
  new_data: unknown;
  // The view leaves the logo out and says only whether it changed.
  logo_changed?: boolean;
  signature_changed?: boolean;
};
export type Change = { field: string; label: string; old: string | null; new: string | null; bulky?: boolean };
export type AuditLine = { title: string; link: string | null; changes: Change[] };

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const bnDigits = (s: string) => s.replace(/\d/g, (d) => "০১২৩৪৫৬৭৮৯"[Number(d)]);

export function formatValue(field: string, value: unknown, names: Names): string | null {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "boolean") return value ? "হ্যাঁ" : "না";
  const s = typeof value === "string" ? value : typeof value === "number" ? String(value) : JSON.stringify(value);
  if (MONEY.has(field)) {
    const n = Number(s);
    if (Number.isFinite(n)) return `৳${bnDigits(n.toLocaleString("en-IN", { maximumFractionDigits: 2 }))}`;
  }
  if (/_at$/.test(field) && typeof value === "string" && Number.isFinite(Date.parse(value))) return bnDateTime(value);
  if (field === "status") return STUDENT_STATUS_NAMES[s as keyof typeof STUDENT_STATUS_NAMES] ?? APPROVAL_STATUS[s]?.label ?? s;
  if (field === "role") return ROLE_NAMES[s as StaffRole] ?? s;
  if (field === "kind") return APPROVAL_KIND_NAMES[s as keyof typeof APPROVAL_KIND_NAMES] ?? s;
  if (field === "course_id") return names.courses.get(s) ?? "অন্য কোর্স";
  if (field === "batch_id") return names.batches.get(s) ?? "অন্য ব্যাচ";
  if (STAFF_FIELDS.has(field)) return names.staff.get(s) ?? "অন্য কেউ";
  if (/_id$/.test(field)) return "বদলেছে";
  return s.length > 200 ? `${s.slice(0, 200)}…` : s;
}

// The fields that differ, in a stable order. For a new or deleted row: its filled fields.
export function changes(oldData: unknown, newData: unknown, names: Names): Change[] {
  const o = obj(oldData);
  const n = obj(newData);
  const keys = [...new Set([...Object.keys(o), ...Object.keys(n)])].filter((k) => !HIDDEN.has(k));
  const out: Change[] = [];
  for (const k of keys) {
    if (JSON.stringify(o[k] ?? null) === JSON.stringify(n[k] ?? null)) continue;
    const label = FIELD_NAMES[k] ?? k;
    if (BULKY.has(k)) {
      out.push({ field: k, label, old: null, new: n[k] ? "বদলেছে" : "সরানো হয়েছে", bulky: true });
      continue;
    }
    const before = formatValue(k, o[k], names);
    const after = formatValue(k, n[k], names);
    if (before === after) continue;
    out.push({ field: k, label, old: before, new: after });
  }
  return out;
}

// A short heading for the row and where to open it.
export function describe(row: AuditRow, names: Names): AuditLine {
  const d = { ...obj(row.old_data), ...obj(row.new_data) };
  const str = (k: string) => (typeof d[k] === "string" ? (d[k] as string) : "");
  const table = row.table_name ?? "";
  const what = TABLE_NAMES[table] ?? table;
  let title = what;
  let link: string | null = null;
  switch (table) {
    case "students":
      if (row.action === "APP_LOGIN") {
        return {
          title: `${what} ${str("student_code")} (${str("full_name")}) · ${APP_LOGIN_EVENTS[str("event")] ?? str("event")}`,
          link: `/students/${row.row_id}`,
          changes: [],
        };
      }
      title = `${what} ${str("student_code")} (${str("full_name")})`;
      link = row.action === "DELETE" ? null : `/students/${row.row_id}`;
      break;
    case "student_installments":
      title = `${what}: ${str("label")}`;
      link = str("student_id") ? `/students/${str("student_id")}` : null;
      break;
    case "receipts":
      title = `${what} ${str("receipt_no")}${row.action === "UPDATE" && d.cancelled_at ? " বাতিল হয়েছে" : ""}`;
      link = `/receipts/${row.row_id}`;
      break;
    case "approvals": {
      const amount = formatValue("amount", d.amount, names);
      title = `${what}: ${formatValue("kind", d.kind, names) ?? ""}${amount ? ` ${amount}` : ""}`;
      link = str("student_id") ? `/students/${str("student_id")}` : null;
      break;
    }
    case "staff":
      if (row.action === "SECURITY") {
        return { title: `${what}: ${str("full_name")} · ${SECURITY_EVENTS[str("event")] ?? str("event")}`, link: null, changes: [] };
      }
      title = `${what}: ${str("full_name")}`;
      break;
    case "app_settings":
    case "id_card_design":
      title = what;
      break;
    case "import_batches":
      title = `${what}: ${str("file_name")}`;
      break;
    default:
      title = str("name") || str("name_bn") || str("label") ? `${what}: ${str("name") || str("name_bn") || str("label")}` : what;
  }
  const list = changes(row.action === "INSERT" ? null : row.old_data, row.action === "DELETE" ? null : row.new_data, names);
  if (row.logo_changed && table === "app_settings") list.push({ field: "institution_logo", label: "লোগো", old: null, new: "বদলেছে", bulky: true });
  if (row.signature_changed && table === "id_card_design") list.push({ field: "signature", label: "সই", old: null, new: "বদলেছে", bulky: true });
  return { title, link, changes: list };
}

// The page's filters from the address bar, cleaned.
export type AuditFilters = {
  from: string;
  to: string;
  actor: string;
  group: AuditGroup | "";
  action: AuditAction | "";
  student: string;
  receipt: string;
  page: number;
};
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function readAuditFilters(sp: Record<string, string | string[] | undefined>, today: string): AuditFilters {
  const one = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const from = DATE.test(one("from")) ? one("from") : "";
  const to = DATE.test(one("to")) ? one("to") : "";
  const actor = one("actor") === "system" || UUID.test(one("actor")) ? one("actor") : "";
  const page = Math.min(Math.max(Number.parseInt(one("page"), 10) || 1, 1), 1000);
  return {
    from: from && from <= today ? from : "",
    to,
    actor,
    group: isAuditGroup(one("group")) ? (one("group") as AuditGroup) : "",
    action: isAuditAction(one("action")) ? (one("action") as AuditAction) : "",
    student: UUID.test(one("student")) ? one("student") : "",
    receipt: UUID.test(one("receipt")) ? one("receipt") : "",
    page,
  };
}

// The day after a YYYY-MM-DD date: "to" includes the whole day.
export function nextDay(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

// Which filter group a table belongs to (for the timeline icon); "" when none.
export function auditGroupOf(table: string | null): AuditGroup | "" {
  for (const [k, g] of Object.entries(AUDIT_GROUPS)) if ((g.tables as readonly string[]).includes(table ?? "")) return k as AuditGroup;
  return "";
}

// The Asia/Dhaka calendar day (YYYY-MM-DD) of a timestamp. Dhaka has no daylight saving: UTC+6.
export function dhakaDay(at: string): string {
  const t = Date.parse(at);
  return Number.isFinite(t) ? new Date(t + 6 * 3600e3).toISOString().slice(0, 10) : "";
}

// Rows (newest first) split into days, keeping their order.
export function groupAuditDays<T extends { at: string }>(rows: readonly T[]): { day: string; rows: T[] }[] {
  const out: { day: string; rows: T[] }[] = [];
  for (const r of rows) {
    const day = dhakaDay(r.at);
    const last = out[out.length - 1];
    if (last && last.day === day) last.rows.push(r);
    else out.push({ day, rows: [r] });
  }
  return out;
}

// PostgREST or-filter for every change about one receipt: the receipt itself, its refunds and
// requests (cancel or refund) about it.
export function receiptAuditFilter(id: string): string {
  return [
    `and(table_name.eq.receipts,row_id.eq.${id})`,
    `and(table_name.eq.receipts,new_data->>refund_of.eq.${id})`,
    `and(table_name.eq.approvals,new_data->>receipt_id.eq.${id})`,
    `and(table_name.eq.approvals,old_data->>receipt_id.eq.${id})`,
  ].join(",");
}
