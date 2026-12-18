import { STEP_UP_MESSAGE, isStepUpError } from "@/lib/security";
import { taka } from "@/lib/format";

// The database's error codes for fees, discounts and approvals, in Bangla.
const MESSAGES: Record<string, string> = {
  student_not_found: "স্টুডেন্টকে পাওয়া যায়নি।",
  student_archived: "আর্কাইভ করা স্টুডেন্টের হিসাবে কিছু যোগ করা যায় না।",
  fee_plan_not_found: "প্ল্যানটি পাওয়া যায়নি।",
  fee_plan_inactive: "প্ল্যানটি বন্ধ করা আছে। আগে চালু করুন।",
  fee_plan_course_mismatch: "প্ল্যানটি এই কোর্সের নয়।",
  fee_plan_already_assigned: "এই প্ল্যান আগেই দেওয়া হয়েছে।",
  fee_plan_changed: "অনুরোধের পর প্ল্যানটি বদলে গেছে। নতুন করে বানিয়ে আবার পাঠান।",
  student_course_required: "এই স্টুডেন্টের কোর্স দেওয়া নেই। আগে কোর্স দিন।",
  fee_plan_empty: "প্ল্যানে কোনো টাকা নেই।",
  fee_head_inactive: "প্ল্যানের একটি ফি হেড বন্ধ করা আছে। ফি সেটআপে চালু করুন।",
  fee_head_not_found: "ফি হেডটি পাওয়া যায়নি বা বন্ধ করা আছে।",
  invalid_amount: "টাকার পরিমাণ ঠিক নেই।",
  label_required: "কিস্তির নাম লিখুন।",
  due_date_required: "শেষ তারিখ দিন।",
  invalid_due_on: "শেষ তারিখটি ঠিক নেই।",
  installment_not_found: "কিস্তিটি পাওয়া যায়নি।",
  batch_not_found: "ব্যাচটি পাওয়া যায়নি।",
  invalid_method: "টাকা নেওয়ার মাধ্যম বাছুন।",
  installment_not_due: "এই কিস্তিতে কোনো বাকি নেই। অন্য কিস্তি বা \"আগে পুরনো বাকিতে\" বাছুন।",
  reason_required: "কারণ লিখুন।",
  discount_rule_not_found: "ছাড়ের নিয়মটি পাওয়া যায়নি।",
  invalid_mode: "কোন কিস্তি বদলাবে, বাছুন।",
  discount_rule_inactive: "এই ছাড়ের নিয়ম বন্ধ করা আছে। অন্য নিয়ম বাছুন বা ফি সেটআপে চালু করুন।",
  approval_not_found: "অনুরোধটি পাওয়া যায়নি।",
  approval_not_pending: "এই অনুরোধের সিদ্ধান্ত আগেই হয়ে গেছে।",
  partial_not_allowed: "কম অঙ্কে অনুমোদন শুধু ডিসকাউন্ট আর রিফান্ডে দেওয়া যায়।",
  question_open: "আগের প্রশ্নের উত্তর এখনো আসেনি।",
  no_open_question: "উত্তর দেওয়ার মতো কোনো প্রশ্ন নেই।",
  invalid_message: "লেখা খালি রাখা যাবে না, ৫০০ অক্ষরের মধ্যে রাখুন।",
  cannot_approve_own_request: "নিজের অনুরোধ নিজে অনুমোদন করা যায় না। অন্য কেউ করবেন।",
  cannot_approve_own_receipt: "এই রসিদ আপনি নিজে কেটেছেন, তাই এর বাতিল বা ফেরতের অনুমোদন আপনি দিতে পারবেন না। অন্য একজন অনুমোদন দেবেন।",
  daily_limit: "আজ আপনার অনুমোদনের দৈনিক সীমা পূর্ণ হয়েছে। এটি সুপার অ্যাডমিন অনুমোদন দেবেন।",
  decision_required: "অনুমোদন না নাকচ, বাছুন।",
  receipt_not_found: "রসিদটি পাওয়া যায়নি।",
  receipt_already_cancelled: "রসিদটি আগেই বাতিল হয়েছে।",
  receipt_not_refundable: "এই রসিদের টাকা ফেরত দেওয়া যায় না (বাতিল বা ফেরতের রসিদ)।",
  receipt_has_refunds: "এই রসিদ থেকে টাকা ফেরত দেওয়া হয়েছে। আগে ফেরতের রসিদটি বাতিল করুন।",
  refund_already_repaid: "ফেরতের পর স্টুডেন্ট আবার টাকা দিয়েছেন, তাই এই ফেরত বাতিল করা যায় না।",
  no_students: "কাউকে বাছাই করা হয়নি।",
  too_many_students: "একবারে ৫০০ জনের বেশি বদলানো যায় না।",
  invalid_status: "অবস্থা বাছুন।",
  not_a_payment: "শুধু টাকা জমার রসিদের বদলে নতুন রসিদ দেওয়া যায়।",
  already_reissued: "এই রসিদের বদলে আগেই নতুন রসিদ দেওয়া হয়েছে।",
  cancel_first: "আগে রসিদটি বাতিল করাতে হবে (অনুমোদনে পাঠান)। বাতিল হলে এখান থেকে সঠিক রসিদ দিতে পারবেন।",
  no_open_receipt_series: "রসিদ নম্বরের কোনো চালু সিরিজ নেই। সেটিং → রসিদে নতুন সিরিজ চালু করুন।",
  request_id_reused: "এই ফর্মটি আগেই জমা হয়েছে। পাতাটি আবার খুলে চেষ্টা করুন।",
};

export function feeActionError(
  error: { code?: string; message?: string; details?: string },
  context: "payment" | "discount" = "payment",
): string {
  if (isStepUpError(error.message)) return STEP_UP_MESSAGE;
  if (error.message === "amount_exceeds_due") {
    const due = /due=([0-9.]+)/.exec(error.details ?? "")?.[1];
    const what = context === "discount" ? "বাকির চেয়ে বেশি ডিসকাউন্ট দেওয়া যায় না।" : "বাকির চেয়ে বেশি নেওয়া যায় না।";
    return due ? `${what} এখন বাকি ${taka(due)}।` : what;
  }
  if (error.message === "amount_exceeds_refundable") {
    const max = /refundable=([0-9.]+)/.exec(error.details ?? "")?.[1];
    return max ? `এই রসিদ থেকে সর্বোচ্চ ${taka(max)} ফেরত দেওয়া যায়।` : "এই রসিদ থেকে এত টাকা ফেরত দেওয়া যায় না।";
  }
  const known = error.message ? MESSAGES[error.message] : undefined;
  if (known) return known;
  if (error.code === "42501" || error.message?.startsWith("permission denied")) return "এটা করার অনুমতি আপনার নেই।";
  return "করা যায়নি। আবার চেষ্টা করুন।";
}
