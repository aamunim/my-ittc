import { stepUpMessage, isStepUpError } from "@/lib/security";
import { taka } from "@/lib/format";
import { say } from "@/lib/say";

// The database's error codes for fees, discounts and approvals, in Bangla.
const MESSAGES: Record<string, string> = {
  get former_student() {
    return say("This is a former student: only services and earlier dues can be taken.", "ইনি পুরোনো ছাত্র: শুধু সেবা আর পূর্বের বকেয়ার টাকা নেওয়া যায়।");
  },
  get service_required() {
    return say("Choose at least one service.", "অন্তত একটি সেবা বাছুন।");
  },
  get service_not_found() {
    return say("A chosen service is turned off or was not found. Open the page again.", "বাছাই করা একটি সেবা বন্ধ বা পাওয়া যায়নি। পাতাটি আবার খুলুন।");
  },
  get service_name_used() {
    return say("There is already a service with this name.", "এই নামে একটি সেবা আগেই আছে।");
  },
  get price_approval_needed() {
    return say("The amount is less than the set price. Send it for approval first.", "টাকা ঠিক করা দামের চেয়ে কম। আগে অনুমোদনে পাঠান।");
  },
  get price_approval_closed() {
    return say("This approval has been used, is more than a week old, or has not been given yet.", "এই অনুমোদন ব্যবহার হয়ে গেছে, এক সপ্তাহের বেশি পুরোনো, বা এখনো দেওয়া হয়নি।");
  },
  get price_not_lower() {
    return say("The amounts are not below the set prices, so no approval is needed.", "টাকা ঠিক করা দামের কম নয়, তাই অনুমোদন লাগবে না।");
  },
  get price_request_waiting() {
    return say("A request for this person is already waiting.", "এই জনের একটি অনুরোধ আগে থেকেই অপেক্ষায় আছে।");
  },
  get name_required() {
    return say("Write the name.", "নাম লিখুন।");
  },
  get invalid_phone() {
    return say("Enter a right mobile number (11 digits, starting 01).", "ঠিক মোবাইল নম্বর লিখুন (০১ দিয়ে শুরু, ১১ সংখ্যা)।");
  },
  get phone_known() {
    return say("Somebody is already saved with this mobile number.", "এই মোবাইল নম্বরে একজন আগে থেকেই আছেন।");
  },
  get source_required() {
    return say("Write where the dues were found: the register's page or the old receipt's number.", "বকেয়া কোথায় পেলেন লিখুন: রেজিস্টারের পাতা বা পুরোনো রসিদ নম্বর।");
  },
  get due_already_set() {
    return say("The earlier dues are already written. Only accounts or the super admin can change them.", "পূর্বের বকেয়া আগেই লেখা আছে। বদলাতে পারবেন শুধু হিসাব বা সুপার অ্যাডমিন।");
  },
  get below_paid() {
    return say("More than this has already been paid of the earlier dues.", "পূর্বের বকেয়ার এর চেয়ে বেশি টাকা আগেই জমা হয়েছে।");
  },
  get reissue_fee_only() {
    return say("Only a course fee receipt is corrected in one step. Cancel this one and take the money again.", "এক ধাপে সংশোধন শুধু কোর্স ফি-র রসিদে হয়। এটি বাতিল করে টাকা আবার নিন।");
  },
  get student_not_found() {
    return say("The student was not found.", "স্টুডেন্টকে পাওয়া যায়নি।");
  },
  get student_archived() {
    return say("Nothing can be added to an archived student's account.", "আর্কাইভ করা স্টুডেন্টের হিসাবে কিছু যোগ করা যায় না।");
  },
  get fee_plan_not_found() {
    return say("The plan was not found.", "প্ল্যানটি পাওয়া যায়নি।");
  },
  get fee_plan_inactive() {
    return say("The plan is turned off. Turn it on first.", "প্ল্যানটি বন্ধ করা আছে। আগে চালু করুন।");
  },
  get fee_plan_course_mismatch() {
    return say("The plan is not for this course.", "প্ল্যানটি এই কোর্সের নয়।");
  },
  get fee_plan_already_assigned() {
    return say("This plan has already been given.", "এই প্ল্যান আগেই দেওয়া হয়েছে।");
  },
  get fee_plan_changed() {
    return say("The plan has changed since the request. Make it again and send it.", "অনুরোধের পর প্ল্যানটি বদলে গেছে। নতুন করে বানিয়ে আবার পাঠান।");
  },
  get student_course_required() {
    return say("This student has no course. Set the course first.", "এই স্টুডেন্টের কোর্স দেওয়া নেই। আগে কোর্স দিন।");
  },
  get fee_plan_empty() {
    return say("The plan has no amounts.", "প্ল্যানে কোনো টাকা নেই।");
  },
  get fee_head_inactive() {
    return say("A fee head in the plan is turned off. Turn it on in Fee setup.", "প্ল্যানের একটি ফি হেড বন্ধ করা আছে। ফি সেটআপে চালু করুন।");
  },
  get fee_head_not_found() {
    return say("The fee head was not found or is turned off.", "ফি হেডটি পাওয়া যায়নি বা বন্ধ করা আছে।");
  },
  get invalid_amount() {
    return say("The amount is not right.", "টাকার পরিমাণ ঠিক নেই।");
  },
  get label_required() {
    return say("Write the instalment's name.", "কিস্তির নাম লিখুন।");
  },
  get due_date_required() {
    return say("Enter the due date.", "শেষ তারিখ দিন।");
  },
  get invalid_due_on() {
    return say("The due date is not right.", "শেষ তারিখটি ঠিক নেই।");
  },
  get installment_not_found() {
    return say("The instalment was not found.", "কিস্তিটি পাওয়া যায়নি।");
  },
  get batch_not_found() {
    return say("The batch was not found.", "ব্যাচটি পাওয়া যায়নি।");
  },
  get invalid_method() {
    return say("Choose how the money is paid.", "টাকা নেওয়ার মাধ্যম বাছুন।");
  },
  get installment_not_due() {
    return say("Nothing is due on this instalment. Choose another one, or \"Oldest dues first\".", "এই কিস্তিতে কোনো বাকি নেই। অন্য কিস্তি বা \"আগে পুরনো বাকিতে\" বাছুন।");
  },
  get reason_required() {
    return say("Write the reason.", "কারণ লিখুন।");
  },
  get discount_rule_not_found() {
    return say("The discount rule was not found.", "ছাড়ের নিয়মটি পাওয়া যায়নি।");
  },
  get invalid_mode() {
    return say("Choose which instalments will change.", "কোন কিস্তি বদলাবে, বাছুন।");
  },
  get discount_rule_inactive() {
    return say("This discount rule is turned off. Choose another, or turn it on in Fee setup.", "এই ছাড়ের নিয়ম বন্ধ করা আছে। অন্য নিয়ম বাছুন বা ফি সেটআপে চালু করুন।");
  },
  get approval_not_found() {
    return say("The request was not found.", "অনুরোধটি পাওয়া যায়নি।");
  },
  get approval_not_pending() {
    return say("This request has already been decided.", "এই অনুরোধের সিদ্ধান্ত আগেই হয়ে গেছে।");
  },
  get partial_not_allowed() {
    return say("Only discounts and refunds can be approved for a smaller amount.", "কম অঙ্কে অনুমোদন শুধু ডিসকাউন্ট আর রিফান্ডে দেওয়া যায়।");
  },
  get question_open() {
    return say("The last question has not been answered yet.", "আগের প্রশ্নের উত্তর এখনো আসেনি।");
  },
  get no_open_question() {
    return say("There is no question to answer.", "উত্তর দেওয়ার মতো কোনো প্রশ্ন নেই।");
  },
  get invalid_message() {
    return say("The text cannot be empty; keep it within 500 characters.", "লেখা খালি রাখা যাবে না, ৫০০ অক্ষরের মধ্যে রাখুন।");
  },
  get cannot_approve_own_request() {
    return say("You cannot approve your own request. Someone else will.", "নিজের অনুরোধ নিজে অনুমোদন করা যায় না। অন্য কেউ করবেন।");
  },
  get cannot_approve_own_receipt() {
    return say("You issued this receipt yourself, so you cannot approve cancelling or refunding it. Someone else must approve.", "এই রসিদ আপনি নিজে কেটেছেন, তাই এর বাতিল বা ফেরতের অনুমোদন আপনি দিতে পারবেন না। অন্য একজন অনুমোদন দেবেন।");
  },
  get daily_limit() {
    return say("You have reached your approval limit for today. The super admin will approve this one.", "আজ আপনার অনুমোদনের দৈনিক সীমা পূর্ণ হয়েছে। এটি সুপার অ্যাডমিন অনুমোদন দেবেন।");
  },
  get decision_required() {
    return say("Choose approve or refuse.", "অনুমোদন না নাকচ, বাছুন।");
  },
  get receipt_not_found() {
    return say("The receipt was not found.", "রসিদটি পাওয়া যায়নি।");
  },
  get receipt_already_cancelled() {
    return say("The receipt is already cancelled.", "রসিদটি আগেই বাতিল হয়েছে।");
  },
  get receipt_not_refundable() {
    return say("This receipt cannot be refunded (it is cancelled, or is itself a refund).", "এই রসিদের টাকা ফেরত দেওয়া যায় না (বাতিল বা ফেরতের রসিদ)।");
  },
  get receipt_has_refunds() {
    return say("Money from this receipt has been refunded. Cancel the refund receipt first.", "এই রসিদ থেকে টাকা ফেরত দেওয়া হয়েছে। আগে ফেরতের রসিদটি বাতিল করুন।");
  },
  get refund_already_repaid() {
    return say("Since this refund the student has paid again or the dues were lowered, so it cannot be cancelled.", "ফেরতের পর স্টুডেন্ট আবার টাকা দিয়েছেন বা বকেয়া কমানো হয়েছে, তাই এই ফেরত বাতিল করা যায় না।");
  },
  get no_students() {
    return say("Nobody is selected.", "কাউকে বাছাই করা হয়নি।");
  },
  get too_many_students() {
    return say("No more than 500 people can be changed at once.", "একবারে ৫০০ জনের বেশি বদলানো যায় না।");
  },
  get invalid_status() {
    return say("Choose a status.", "অবস্থা বাছুন।");
  },
  get not_a_payment() {
    return say("Only a payment receipt can be replaced with a new one.", "শুধু টাকা জমার রসিদের বদলে নতুন রসিদ দেওয়া যায়।");
  },
  get already_reissued() {
    return say("This receipt has already been replaced.", "এই রসিদের বদলে আগেই নতুন রসিদ দেওয়া হয়েছে।");
  },
  get cancel_first() {
    return say("The receipt must be cancelled first (send it for approval). Once cancelled, you can issue the right one from here.", "আগে রসিদটি বাতিল করাতে হবে (অনুমোদনে পাঠান)। বাতিল হলে এখান থেকে সঠিক রসিদ দিতে পারবেন।");
  },
  get no_open_receipt_series() {
    return say("No receipt number series is active. Start one in Settings → Receipts.", "রসিদ নম্বরের কোনো চালু সিরিজ নেই। সেটিং → রসিদে নতুন সিরিজ চালু করুন।");
  },
  get entry_not_found() {
    return say("The ledger entry was not found.", "খাতার এন্ট্রিটি পাওয়া যায়নি।");
  },
  get entry_not_reversible() {
    return say("Only a charge, a late fee or a discount can be cancelled here. For a payment, cancel its receipt.", "এখান থেকে শুধু চার্জ, বিলম্ব ফি বা ডিসকাউন্ট বাতিল করা যায়। টাকা জমা হলে তার রসিদ বাতিল করুন।");
  },
  get entry_already_reversed() {
    return say("This entry has already been cancelled.", "এই এন্ট্রি আগেই বাতিল হয়েছে।");
  },
  get charge_already_settled() {
    return say("Some or all of this charge has already been paid or discounted, so it cannot be cancelled. To let go of what is left, give a discount.", "এই চার্জের কিছু বা পুরোটা আগেই জমা বা ছাড় হয়ে গেছে, তাই বাতিল করা যায় না। যা বাকি আছে তা মাফ করতে ডিসকাউন্ট দিন।");
  },
  get request_id_reused() {
    return say("This form has already been sent. Open the page again and retry.", "এই ফর্মটি আগেই জমা হয়েছে। পাতাটি আবার খুলে চেষ্টা করুন।");
  },
};

/** The transaction number is on another receipt: shown beside the number's own box. */
export function isReferenceUsed(error: { message?: string }): boolean {
  return error.message === "reference_used";
}

export function feeActionError(
  error: { code?: string; message?: string; details?: string },
  context: "payment" | "discount" = "payment",
): string {
  if (isStepUpError(error.message)) return stepUpMessage();
  if (error.message === "amount_exceeds_due") {
    const due = /due=([0-9.]+)/.exec(error.details ?? "")?.[1];
    const what = context === "discount" ? say("The discount cannot be more than what is due.", "বাকির চেয়ে বেশি ডিসকাউন্ট দেওয়া যায় না।") : say("You cannot take more than what is due.", "বাকির চেয়ে বেশি নেওয়া যায় না।");
    return due ? say(`${what} The amount due now is ${taka(due)}.`, `${what} এখন বাকি ${taka(due)}।`) : what;
  }
  if (error.message === "amount_exceeds_refundable") {
    const max = /refundable=([0-9.]+)/.exec(error.details ?? "")?.[1];
    return max ? say(`At most ${taka(max)} can be refunded from this receipt.`, `এই রসিদ থেকে সর্বোচ্চ ${taka(max)} ফেরত দেওয়া যায়।`) : say("This much cannot be refunded from this receipt.", "এই রসিদ থেকে এত টাকা ফেরত দেওয়া যায় না।");
  }
  if (isReferenceUsed(error)) {
    const no = /receipt=(\S+)/.exec(error.details ?? "")?.[1];
    return say(
      `This transaction number is already on receipt ${no ?? ""}. If it is another payment with the same number, write the bank's name with it. If one payment was for both receipts, add -2 after the number.`,
      `এই লেনদেন নম্বরে আগেই রসিদ আছে: ${no ?? ""}। আলাদা পেমেন্টের নম্বর একই হলে সাথে ব্যাংকের নামও লিখুন। একই পেমেন্টে দুই রসিদের টাকা এলে নম্বরের শেষে -2 লিখুন।`,
    );
  }
  const known = error.message ? MESSAGES[error.message] : undefined;
  if (known) return known;
  if (error.code === "42501" || error.message?.startsWith("permission denied")) return say("You are not allowed to do this.", "এটা করার অনুমতি আপনার নেই।");
  return say("That did not work. Please try again.", "করা যায়নি। আবার চেষ্টা করুন।");
}
