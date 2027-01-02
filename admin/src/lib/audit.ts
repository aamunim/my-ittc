// The audit log page: turns audit_log rows (whole old and new rows as JSON) into short Bangla
// lines with only the fields that changed.
import { APPROVAL_STATUS } from "@/lib/approvals";
import { EXAM_STATUS } from "@/lib/exams";
import { bnDateTime, bnNumber } from "@/lib/format";
import { APPROVAL_KIND_NAMES, STUDENT_STATUS_NAMES, purposeName } from "@/lib/labels";
import { parseDate } from "@/lib/money";
import { ROLE_NAMES, type StaffRole } from "@/lib/roles";
import { say } from "@/lib/say";

export const AUDIT_PAGE_SIZE = 50;

// Filter "কী": groups of tables.
export const AUDIT_GROUPS = {
  students: { get label() {
    return say("Student", "ছাত্র");
  }, tables: ["students", "student_cards", "former_students", "other_amounts"] },
  installments: { get label() {
    return say("Instalment", "কিস্তি");
  }, tables: ["student_installments"] },
  receipts: { get label() {
    return say("Receipt (cancelled)", "রসিদ (বাতিল)");
  }, tables: ["receipts"] },
  approvals: { get label() {
    return say("Approvals", "অনুমোদন");
  }, tables: ["approvals", "approval_messages"] },
  courses: { get label() {
    return say("Courses, batches, sessions", "কোর্স, ব্যাচ, সেশন");
  }, tables: ["courses", "batches", "academic_sessions"] },
  fees: {
    get label() {
    return say("Fee plans, fee heads, discount rules, late fees", "ফি প্ল্যান, ফি-র খাত, ছাড়ের নিয়ম, বিলম্ব ফি");
  },
    tables: ["fee_plans", "fee_plan_installments", "fee_plan_items", "fee_heads", "discount_rules", "late_fee_exemptions", "plan_updates", "services"],
  },
  staff: { get label() {
    return say("Staff", "স্টাফ");
  }, tables: ["staff"] },
  exams: { get label() {
    return say("Exams and admit cards", "পরীক্ষা ও প্রবেশপত্র");
  }, tables: ["exams", "exam_students"] },
  settings: { get label() {
    return say("Settings", "সেটিং");
  }, tables: ["app_settings", "campuses", "receipt_templates", "receipt_series", "id_card_design", "ip_allowlist", "app_helplines", "attendance_viewers"] },
  import: { get label() {
    return say("Import", "ইমপোর্ট");
  }, tables: ["import_batches"] },
  cash: { get label() {
    return say("Cash closing and bank deposits", "ক্যাশ মেলানো ও ব্যাংকে জমা");
  }, tables: ["cash_closings", "receipt_paper_checks", "bank_deposits", "bank_accounts"] },
} as const;
export type AuditGroup = keyof typeof AUDIT_GROUPS;
export const isAuditGroup = (v: unknown): v is AuditGroup => typeof v === "string" && Object.hasOwn(AUDIT_GROUPS, v);

export const AUDIT_ACTIONS = { get INSERT() {
    return say("New", "নতুন");
  }, get UPDATE() {
    return say("Changed", "বদল");
  }, get DELETE() {
    return say("Deleted", "মুছে ফেলা");
  }, get SECURITY() {
    return say("Security", "নিরাপত্তা");
  }, get APP_LOGIN() {
    return say("App sign-in", "অ্যাপ লগইন");
  } } as const;

// A student's app sign-in, changed on the panel (action APP_LOGIN). Never the password itself.
export const APP_LOGIN_EVENTS: Record<string, string> = {
  get password_set() {
    return say("Password given by the office", "অফিস থেকে পাসওয়ার্ড দেওয়া হয়েছে");
  },
  get disabled() {
    return say("Password sign-in turned off", "পাসওয়ার্ড লগইন বন্ধ");
  },
  get enabled() {
    return say("Password sign-in turned on again", "পাসওয়ার্ড লগইন আবার চালু");
  },
  get unlocked() {
    return say("Unlocked", "তালা খোলা হয়েছে");
  },
};

// Account security work from the staff page (log_staff_security), by event.
export const SECURITY_EVENTS: Record<string, string> = {
  get password_set() {
    return say("New password set", "নতুন পাসওয়ার্ড বসানো হয়েছে");
  },
  get password_link() {
    return say("Password reset link made", "পাসওয়ার্ড রিসেট লিংক তৈরি হয়েছে");
  },
  get password_email() {
    return say("Password reset email sent", "পাসওয়ার্ড রিসেট ইমেইল পাঠানো হয়েছে");
  },
  get mfa_reset() {
    return say("2FA reset", "2FA রিসেট হয়েছে");
  },
};
export type AuditAction = keyof typeof AUDIT_ACTIONS;
export const isAuditAction = (v: unknown): v is AuditAction => typeof v === "string" && Object.hasOwn(AUDIT_ACTIONS, v);

const TABLE_NAMES: Record<string, string> = {
  get former_students() {
    return say("Former student's details", "পুরোনো ছাত্রের তথ্য");
  },
  get other_amounts() {
    return say("Another amount online", "অনলাইনে অন্য পরিমাণ");
  },
  get services() {
    return say("Service", "সেবা");
  },
  get students() {
    return say("Student", "ছাত্র");
  },
  get student_installments() {
    return say("Instalment", "কিস্তি");
  },
  get receipts() {
    return say("Receipt", "রসিদ");
  },
  get approvals() {
    return say("Approval", "অনুমোদন");
  },
  get approval_messages() {
    return say("Questions and answers on approvals", "অনুমোদনের প্রশ্ন-উত্তর");
  },
  get courses() {
    return say("Course", "কোর্স");
  },
  get batches() {
    return say("Batch", "ব্যাচ");
  },
  get academic_sessions() {
    return say("Session", "সেশন");
  },
  get fee_plans() {
    return say("Fee plan", "ফি প্ল্যান");
  },
  get fee_plan_installments() {
    return say("Fee plan instalments", "ফি প্ল্যানের কিস্তি");
  },
  get fee_plan_items() {
    return say("Fee plan heads", "ফি প্ল্যানের খাত");
  },
  get fee_heads() {
    return say("Fee head", "ফি-র খাত");
  },
  get discount_rules() {
    return say("Discount rule", "ছাড়ের নিয়ম");
  },
  get late_fee_exemptions() {
    return say("Left out of late fees", "বিলম্ব ফি-র বাদ");
  },
  get plan_updates() {
    return say("Plan updates", "প্ল্যান হালনাগাদ");
  },
  get staff() {
    return say("Staff", "স্টাফ");
  },
  get app_settings() {
    return say("Settings", "সেটিং");
  },
  get campuses() {
    return say("Campus", "ক্যাম্পাস");
  },
  get receipt_templates() {
    return say("Receipt design", "রসিদের নকশা");
  },
  get receipt_series() {
    return say("Receipt number series", "রসিদ নম্বরের সিরিজ");
  },
  get id_card_design() {
    return say("ID card design", "আইডি কার্ডের নকশা");
  },
  get import_batches() {
    return say("Import", "ইমপোর্ট");
  },
  get cash_closings() {
    return say("Cash closing", "ক্যাশ মেলানো");
  },
  get student_cards() {
    return say("ID card", "আইডি কার্ড");
  },
  get exams() {
    return say("Exam", "পরীক্ষা");
  },
  get exam_students() {
    return say("Admit card: who may sit", "প্রবেশপত্র: কে বসতে পারবে");
  },
  get receipt_paper_checks() {
    return say("Paper receipt checked", "কাগজের রসিদ মেলানো");
  },
  get bank_accounts() {
    return say("Bank account", "ব্যাংক অ্যাকাউন্ট");
  },
  get bank_deposits() {
    return say("Bank deposit", "ব্যাংকে জমা");
  },
  get ip_allowlist() {
    return say("Allowed internet address", "অনুমোদিত ইন্টারনেট ঠিকানা");
  },
  get app_helplines() {
    return say("App helpline", "অ্যাপের হেল্পলাইন");
  },
  get attendance_viewers() {
    return say("The principal's sign-in for staff attendance", "স্টাফ হাজিরার জন্য প্রিন্সিপালের লগইন");
  },
};

const FIELD_NAMES: Record<string, string> = {
  get email() {
    return say("Email", "ইমেইল");
  },
  get must_change() {
    return say("Must choose a new password", "নতুন পাসওয়ার্ড বানাতে হবে");
  },
  get password_set_at() {
    return say("Password given on", "পাসওয়ার্ড দেওয়ার সময়");
  },
  get student_code() {
    return say("Student ID", "আইডি");
  },
  get full_name() {
    return say("Name", "নাম");
  },
  get phone() {
    return say("Phone", "ফোন");
  },
  get guardian_name() {
    return say("Guardian", "অভিভাবক");
  },
  get guardian_phone() {
    return say("Guardian's phone", "অভিভাবকের ফোন");
  },
  get course_id() {
    return say("Course", "কোর্স");
  },
  get batch_id() {
    return say("Batch", "ব্যাচ");
  },
  get academic_session_id() {
    return say("Session", "সেশন");
  },
  get admitted_on() {
    return say("Admission date", "ভর্তির তারিখ");
  },
  get status() {
    return say("Status", "অবস্থা");
  },
  get photo_path() {
    return say("Photo", "ছবি");
  },
  get blood_group() {
    return say("Blood group", "রক্তের গ্রুপ");
  },
  get config() {
    return say("Design", "নকশা");
  },
  get seq() {
    return say("Order", "ক্রম");
  },
  get label() {
    return say("Name", "নাম");
  },
  get due_on() {
    return say("Due date", "শেষ তারিখ");
  },
  get due_offset_days() {
    return say("Days after admission", "ভর্তির কত দিন পরে");
  },
  get fee_plan_id() {
    return say("Fee plan", "ফি প্ল্যান");
  },
  get fee_head_id() {
    return say("Fee head", "ফি-র খাত");
  },
  get amount() {
    return say("Amount", "টাকা");
  },
  get name() {
    return say("Name", "নাম");
  },
  get name_bn() {
    return say("Name (Bangla)", "নাম (বাংলা)");
  },
  get name_en() {
    return say("Name (English)", "নাম (ইংরেজি)");
  },
  get code() {
    return say("Code", "কোড");
  },
  get active() {
    return say("Active", "চালু");
  },
  get activated_at() {
    return say("First turned on", "প্রথম চালু");
  },
  get value() {
    return say("Value of the discount", "ছাড়ের মান");
  },
  get always_approve() {
    return say("Always needs approval", "সবসময় অনুমোদনে");
  },
  get version() {
    return say("Version", "সংস্করণ");
  },
  get mode() {
    return say("Which instalments", "কোন কিস্তি");
  },
  get dates() {
    return say("Dates too", "তারিখও");
  },
  get students() {
    return say("Student", "স্টুডেন্ট");
  },
  get installments() {
    return say("Instalment", "কিস্তি");
  },
  get amount_change() {
    return say("Change in dues", "বাকিতে পার্থক্য");
  },
  get sort_order() {
    return say("Order", "ক্রম");
  },
  get starts_on() {
    return say("Start", "শুরু");
  },
  get ends_on() {
    return say("End", "শেষ");
  },
  get role() {
    return say("Role", "ভূমিকা");
  },
  get former() {
    return say("Former student", "পুরোনো ছাত্র");
  },
  get purpose() {
    return say("For what", "কিসের টাকা");
  },
  get course() {
    return say("Course", "কোর্স");
  },
  get session() {
    return say("Session", "সেশন");
  },
  get roll() {
    return say("Roll", "রোল");
  },
  get due_total() {
    return say("Earlier dues", "পূর্বের বকেয়া");
  },
  get due_source() {
    return say("Found in", "কোথায় পাওয়া গেছে");
  },
  get due_by() {
    return say("Dues written by", "বকেয়া লিখেছেন");
  },
  get due_at() {
    return say("Dues written at", "বকেয়া লেখার সময়");
  },
  get price() {
    return say("Price", "দাম");
  },
  get once() {
    return say("For one payment", "একবারের জন্য");
  },
  get cancelled_at() {
    return say("Cancelled at", "বাতিলের সময়");
  },
  get cancelled_by() {
    return say("Cancelled by", "বাতিল করেছেন");
  },
  get cancel_reason() {
    return say("Reason for cancelling", "বাতিলের কারণ");
  },
  get kind() {
    return say("Type", "ধরন");
  },
  get reason() {
    return say("Reason", "কারণ");
  },
  get decided_by() {
    return say("Decided by", "সিদ্ধান্ত দিয়েছেন");
  },
  get decided_at() {
    return say("Decided at", "সিদ্ধান্তের সময়");
  },
  get decision_note() {
    return say("Note on the decision", "সিদ্ধান্তের নোট");
  },
  get approved_amount() {
    return say("Amount approved", "অনুমোদিত অঙ্ক");
  },
  get question_open() {
    return say("A question is unanswered", "প্রশ্নের উত্তর বাকি");
  },
  get body() {
    return say("Text", "লেখা");
  },
  get note() {
    return say("Note", "নোট");
  },
  get file_name() {
    return say("File", "ফাইল");
  },
  get undone_at() {
    return say("Undone at", "ফেরানোর সময়");
  },
  get partial_payment_enabled() {
    return say("Part payment online", "অনলাইনে আংশিক পেমেন্ট");
  },
  get discount_approval_threshold() {
    return say("Approval limit", "অনুমোদনের সীমা");
  },
  get receipt_prefix() {
    return say("Start of the receipt number", "রসিদ নম্বরের শুরু");
  },
  get default_amount() {
    return say("Usual amount", "সাধারণ অঙ্ক");
  },
  get require_staff_mfa() {
    return say("2FA required for staff", "স্টাফের 2FA বাধ্যতামূলক");
  },
  get gateway_charge_payer() {
    return say("Who pays the gateway charge", "গেটওয়ে চার্জ কে দেবে");
  },
  get late_fee_enabled() {
    return say("Late fee", "বিলম্ব ফি");
  },
  get late_fee_amount() {
    return say("Amount of the late fee", "বিলম্ব ফি-র পরিমাণ");
  },
  get late_fee_grace_days() {
    return say("Days of grace for the late fee", "বিলম্ব ফি-র ছাড়ের দিন");
  },
  get late_fee_tier2_amount() {
    return say("Second step of the late fee", "বিলম্ব ফি-র দ্বিতীয় ধাপ");
  },
  get late_fee_tier2_days() {
    return say("Days of the second step", "দ্বিতীয় ধাপের দিন");
  },
  get institution_name_bn() {
    return say("The college's name (Bangla)", "প্রতিষ্ঠানের নাম (বাংলা)");
  },
  get institution_name_en() {
    return say("The college's name (English)", "প্রতিষ্ঠানের নাম (ইংরেজি)");
  },
  get institution_address() {
    return say("Address", "ঠিকানা");
  },
  get institution_phone() {
    return say("The college's phone", "প্রতিষ্ঠানের ফোন");
  },
  get institution_web() {
    return say("Website", "ওয়েবসাইট");
  },
  get institution_logo() {
    return say("Logo", "লোগো");
  },
  get receipt_footer() {
    return say("Text at the foot of receipts", "রসিদের নিচের লেখা");
  },
  get online_payment_enabled() {
    return say("Online payment", "অনলাইন পেমেন্ট");
  },
  sslcommerz_live: "SSLCommerz live",
  get public_site_url() {
    return say("The panel's address", "প্যানেলের ঠিকানা");
  },
  get paper() {
    return say("Paper", "কাগজ");
  },
  get is_default() {
    return say("Default", "ডিফল্ট");
  },
  get staff_id() {
    return say("Staff", "স্টাফ");
  },
  get day() {
    return say("Day", "দিন");
  },
  get opening() {
    return say("In the drawer at the start", "শুরুতে ড্রয়ারে");
  },
  get cash_in() {
    return say("Cash taken", "নগদ নেওয়া");
  },
  get cash_out() {
    return say("Cash refunded", "নগদ ফেরত");
  },
  get expected() {
    return say("Should be", "থাকার কথা");
  },
  get counted() {
    return say("Counted", "গোনা হয়েছে");
  },
  get difference() {
    return say("Difference", "পার্থক্য");
  },
  get closed_at() {
    return say("Closed at", "মেলানোর সময়");
  },
  get serial() {
    return say("Card number", "কার্ডের নম্বর");
  },
  get issued_at() {
    return say("Given at", "দেওয়ার সময়");
  },
  get issued_by() {
    return say("Given by", "দিয়েছেন");
  },
  get revoked_at() {
    return say("Stopped at", "বন্ধের সময়");
  },
  get revoked_by() {
    return say("Stopped by", "বন্ধ করেছেন");
  },
  get revoke_reason() {
    return say("Reason for stopping", "বন্ধের কারণ");
  },
  get revoke_note() {
    return say("Note on stopping", "বন্ধের নোট");
  },
  get checked_by() {
    return say("Checked by", "মিলিয়েছেন");
  },
  get checked_at() {
    return say("Checked at", "মেলানোর সময়");
  },
  get how() {
    return say("How", "কীভাবে");
  },
  get account_id() {
    return say("Account", "অ্যাকাউন্ট");
  },
  get account_hint() {
    return say("Last part of the account number", "অ্যাকাউন্ট নম্বরের শেষ অংশ");
  },
  get deposit_date() {
    return say("Date of deposit", "জমার তারিখ");
  },
  get slip_no() {
    return say("Deposit slip number", "জমা স্লিপের নম্বর");
  },
  get cidr() {
    return say("Internet address", "ইন্টারনেট ঠিকানা");
  },
  get title() {
    return say("Title", "শিরোনাম");
  },
  get address() {
    return say("Address", "ঠিকানা");
  },
  get is_current() {
    return say("Current session", "চলতি সেশন");
  },
  get signed_out_at() {
    return say("Signed out of all devices at", "সব ডিভাইস থেকে বের করার সময়");
  },
  get prefix() {
    return say("Start of the number", "নম্বরের শুরু");
  },
  get yearly_reset() {
    return say("Starts again every year", "প্রতি বছর নতুন করে শুরু");
  },
  get start_no() {
    return say("First number", "প্রথম নম্বর");
  },
  get start_year() {
    return say("First year", "প্রথম বছর");
  },
  get started_at() {
    return say("Started at", "শুরুর সময়");
  },
  get started_by() {
    return say("Started by", "শুরু করেছেন");
  },
  get closed_by() {
    return say("Closed by", "বন্ধ করেছেন");
  },
  get papers_total() {
    return say("Paper receipts", "কাগজের রসিদ");
  },
  get papers_checked() {
    return say("Paper receipts checked", "মেলানো কাগজের রসিদ");
  },
  get receipt_no() {
    return say("Receipt number", "রসিদ নম্বর");
  },
  get method() {
    return say("Method", "মাধ্যম");
  },
  get reference() {
    return say("Reference", "রেফারেন্স");
  },
  get received_at() {
    return say("Received at", "নেওয়ার সময়");
  },
  get received_by() {
    return say("Received by", "নিয়েছেন");
  },
  get refund_of() {
    return say("Refund of a receipt", "যে রসিদের ফেরত");
  },
  get gateway_tran_id() {
    return say("Gateway's payment number", "গেটওয়ের পেমেন্ট নম্বর");
  },
  get external_receipt_no() {
    return say("Old receipt number", "পুরোনো রসিদ নম্বর");
  },
  get replaces_id() {
    return say("Replaces a receipt", "যে রসিদের বদলে");
  },
  get reissued_by() {
    return say("Written again by", "আবার লিখেছেন");
  },
  get discount_rule_id() {
    return say("Discount rule", "ছাড়ের নিয়ম");
  },
  get author() {
    return say("Written by", "লিখেছেন");
  },
  get signature() {
    return say("Signature", "সই");
  },
  get late_fee_since() {
    return say("Late fee counts from", "বিলম্ব ফি যেদিন থেকে");
  },
  get gateway_charge_percent() {
    return say("Gateway charge (%)", "গেটওয়ে চার্জ (%)");
  },
  get cash_book_from() {
    return say("Cash account from", "নগদের হিসাব যেদিন থেকে");
  },
  get cash_book_opening() {
    return say("Cash in hand at the start", "শুরুতে হাতে নগদ");
  },
  get sms_enabled() {
    return say("SMS", "SMS");
  },
  get sms_url_template() {
    return say("SMS gateway address", "SMS গেটওয়ের ঠিকানা");
  },
  get sms_method() {
    return say("How SMS are sent", "SMS পাঠানোর পদ্ধতি");
  },
  get sms_sender_id() {
    return say("SMS sender ID", "SMS সেন্ডার আইডি");
  },
  get sms_success_match() {
    return say("Sign of a sent SMS", "SMS পৌঁছানোর চিহ্ন");
  },
  get sms_country_code() {
    return say("Country code in SMS", "SMS-এ দেশের কোড");
  },
  get sms_template() {
    return say("SMS text", "SMS-এর লেখা");
  },
  get smtp_confirmed_at() {
    return say("Own email server confirmed at", "নিজস্ব ইমেইল সার্ভার নিশ্চিত");
  },
  get smtp_confirmed_by() {
    return say("Email server confirmed by", "ইমেইল সার্ভার নিশ্চিত করেছেন");
  },
  get idle_lock_cashier_min() {
    return say("Screen lock for cashiers (minutes)", "ক্যাশিয়ারের স্ক্রিন লক (মিনিট)");
  },
  get idle_lock_other_min() {
    return say("Screen lock for others (minutes)", "অন্যদের স্ক্রিন লক (মিনিট)");
  },
  get max_session_hours() {
    return say("Longest sign-in (hours)", "একবার লগইনের মেয়াদ (ঘণ্টা)");
  },
  get step_up_enabled() {
    return say("2FA again before important work", "জরুরি কাজের আগে আবার 2FA");
  },
  get ip_lock_enabled() {
    return say("Panel only from allowed addresses", "প্যানেল শুধু অনুমোদিত ঠিকানা থেকে");
  },
  get ip_lock_website() {
    return say("Website office only from allowed addresses", "ওয়েবসাইটের অফিস শুধু অনুমোদিত ঠিকানা থেকে");
  },
  get daily_refund_approve_limit() {
    return say("Refunds one person may approve in a day", "একজন দিনে যত ফেরত অনুমোদন দিতে পারেন");
  },
  get daily_cancel_approve_limit() {
    return say("Cancellations one person may approve in a day", "একজন দিনে যত বাতিল অনুমোদন দিতে পারেন");
  },
  get large_discount_alert() {
    return say("A discount counts as large from", "যে অঙ্ক থেকে ছাড় বড় ধরা হয়");
  },
  get office_start() {
    return say("Office opens", "অফিস শুরু");
  },
  get office_end() {
    return say("Office closes", "অফিস শেষ");
  },
  get online_gateway() {
    return say("Payment gateway", "পেমেন্ট গেটওয়ে");
  },
  get moneybag_live() {
    return say("Moneybag live", "Moneybag live");
  },
  get eps_live() {
    return say("EPS live", "EPS live");
  },
  get app_min_version() {
    return say("Oldest app version allowed", "অ্যাপের সবচেয়ে পুরোনো চালু সংস্করণ");
  },
  get app_hide_fees() {
    return say("App covers the fee amounts", "অ্যাপে ফির টাকা ঢাকা");
  },
  get app_password_login() {
    return say("App sign-in with a password", "অ্যাপে পাসওয়ার্ডে লগইন");
  },
  get app_otp_with_password() {
    return say("App code besides the password", "অ্যাপে পাসওয়ার্ডের সঙ্গে কোড");
  },
  get fee() {
    return say("Exam fee", "পরীক্ষার ফি");
  },
  get fee_due_on() {
    return say("Last day to pay", "টাকা দেওয়ার শেষ দিন");
  },
  get classes_from() {
    return say("Classes counted from", "ক্লাস গোনা শুরু");
  },
  get min_attendance() {
    return say("Class attendance, at least (%)", "ক্লাসে হাজিরা, অন্তত (%)");
  },
  get need_dues() {
    return say("Older dues must be clear", "আগের বকেয়া পরিশোধ লাগবে");
  },
  get need_fee() {
    return say("Exam fee must be paid", "পরীক্ষার ফি পরিশোধ লাগবে");
  },
  get need_photo() {
    return say("Photo needed", "ছবি লাগবে");
  },
  get opened_at() {
    return say("List finished", "তালিকা শেষ করা");
  },
  get opened_by() {
    return say("List finished by", "তালিকা শেষ করেছেন");
  },
  get opens_before() {
    return say("Cards open, days before", "কার্ড খোলে, কত দিন আগে");
  },
  get routine_url() {
    return say("Routine", "রুটিন");
  },
  get subjects() {
    return say("Subjects", "বিষয়");
  },
  get allowed_at() {
    return say("Special permission given", "বিশেষ অনুমতির সময়");
  },
  get allowed_by() {
    return say("Special permission by", "বিশেষ অনুমতি দিয়েছেন");
  },
  get allowed_reason() {
    return say("Reason for the special permission", "বিশেষ অনুমতির কারণ");
  },
  get attendance() {
    return say("Class attendance (%)", "ক্লাসে হাজিরা (%)");
  },
  get card_no() {
    return say("Seat", "আসন");
  },
  get card_seen_at() {
    return say("Card taken in the app", "অ্যাপে কার্ড নেওয়া");
  },
  get may_sit() {
    return say("May sit", "বসতে পারবে");
  },
};

// Bookkeeping fields nobody needs to read.
const HIDDEN = new Set(["failed_count", "locked_until", "last_login_at", 
  "id", "created_at", "created_by", "updated_at", "updated_by", "campus_id", "verify_token", "pdf_path",
  "template_version_id", "import_batch_id", "exam_id", "installment_id", "gateway_updated_at", "gateway_updated_by", "requested_by",
  "requested_at", "student_id", "receipt_id", "entry_id", "payload", "counts", "undone_by", "user_id",
  "plan_installment_id", "source", "notes", "token", "client_request_id", "series_id", "serial_year", "serial_no",
  "approval_id", "price_approval_id", "sms_updated_at", "sms_updated_by", "security_updated_at", "security_updated_by",
]);
// Shown only as "changed".
const BULKY = new Set(["institution_logo", "photo_path", "config"]);
const STAFF_FIELDS = new Set([
  "cancelled_by", "decided_by", "staff_id", "issued_by", "revoked_by", "checked_by", "started_by", "closed_by", "received_by", "reissued_by",
  "author", "smtp_confirmed_by", "opened_by", "allowed_by", "due_by",
]);
const MONEY = new Set([
  "amount", "default_amount", "discount_approval_threshold", "late_fee_amount", "opening", "cash_in", "cash_out", "expected", "counted", "difference", "amount_change", "late_fee_tier2_amount", "price", "due_total",
  "cash_book_opening", "daily_refund_approve_limit", "large_discount_alert", "fee",
]);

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

export function formatValue(field: string, value: unknown, names: Names): string | null {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "boolean") return value ? say("Yes", "হ্যাঁ") : say("No", "না");
  const s = typeof value === "string" ? value : typeof value === "number" ? String(value) : JSON.stringify(value);
  if (MONEY.has(field)) {
    const n = Number(s);
    if (Number.isFinite(n)) return `৳${bnNumber(n)}`;
  }
  if (/_at$/.test(field) && typeof value === "string" && Number.isFinite(Date.parse(value))) return bnDateTime(value);
  if (Array.isArray(value) && value.every((x) => typeof x === "string")) return value.join(", ").slice(0, 200) || null;
  if (field === "status" && Object.hasOwn(EXAM_STATUS, s)) return EXAM_STATUS[s as keyof typeof EXAM_STATUS].label;
  if (field === "status") return STUDENT_STATUS_NAMES[s as keyof typeof STUDENT_STATUS_NAMES] ?? APPROVAL_STATUS[s]?.label ?? s;
  if (field === "role") return ROLE_NAMES[s as StaffRole] ?? s;
  if (field === "purpose") return purposeName(s);
  if (field === "kind") return APPROVAL_KIND_NAMES[s as keyof typeof APPROVAL_KIND_NAMES] ?? s;
  if (field === "course_id") return names.courses.get(s) ?? say("Another course", "অন্য কোর্স");
  if (field === "batch_id") return names.batches.get(s) ?? say("Another batch", "অন্য ব্যাচ");
  if (STAFF_FIELDS.has(field)) return names.staff.get(s) ?? say("Someone else", "অন্য কেউ");
  if (/_id$/.test(field)) return say("Changed", "বদলেছে");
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
      out.push({ field: k, label, old: null, new: n[k] ? say("Changed", "বদলেছে") : say("Removed", "সরানো হয়েছে"), bulky: true });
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
      title = `${what} ${str("receipt_no")}${row.action === "UPDATE" && d.cancelled_at ? say(" Cancelled", " বাতিল হয়েছে") : ""}`;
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
    case "former_students":
    case "other_amounts":
      link = str("student_id") ? `/students/${str("student_id")}` : null;
      break;
    case "services":
      title = `${what}: ${str("name_bn")}`;
      link = "/fees?tab=services";
      break;
    case "student_cards":
      title = `${what} ${str("serial")}`;
      link = str("student_id") ? `/students/${str("student_id")}` : null;
      break;
    case "exams":
      title = `${what}: ${str("name")}`;
      link = row.action === "DELETE" || !str("id") ? null : `/exams/${str("id")}`;
      break;
    case "exam_students":
      link = str("exam_id") ? `/exams/${str("exam_id")}?tab=sit` : null;
      break;
    case "receipt_paper_checks":
      link = str("receipt_id") ? `/receipts/${str("receipt_id")}` : null;
      break;
    case "bank_deposits":
      title = `${what}: ${formatValue("amount", d.amount, names) ?? ""}`;
      link = "/bank";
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
  if (row.logo_changed && table === "app_settings") list.push({ field: "institution_logo", label: say("Logo", "লোগো"), old: null, new: say("Changed", "বদলেছে"), bulky: true });
  if (row.signature_changed && table === "id_card_design") list.push({ field: "signature", label: say("Signature", "সই"), old: null, new: say("Changed", "বদলেছে"), bulky: true });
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
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function readAuditFilters(sp: Record<string, string | string[] | undefined>, today: string): AuditFilters {
  const one = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const from = parseDate(one("from")) ?? "";
  const to = parseDate(one("to")) ?? "";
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
