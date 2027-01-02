import type { Database } from "@/lib/database.types";
import { say } from "@/lib/say";

type Enums = Database["public"]["Enums"];

/** As printed on receipts, which are in Bangla. */
export const PRINTED_METHOD_NAMES: Record<Enums["payment_method"], string> = {
  cash: "নগদ",
  bank: "ব্যাংক",
  bkash: "বিকাশ",
  nagad: "নগদ (মোবাইল)",
  rocket: "রকেট",
  card: "কার্ড",
  online: "অনলাইন",
  other: "অন্যান্য",
};

export const METHOD_NAMES: Record<Enums["payment_method"], string> = {
  get cash() {
    return say("Cash", "নগদ");
  },
  get bank() {
    return say("Bank", "ব্যাংক");
  },
  get bkash() {
    return say("bKash", "বিকাশ");
  },
  get nagad() {
    return say("Nagad", "নগদ (মোবাইল)");
  },
  get rocket() {
    return say("Rocket", "রকেট");
  },
  get card() {
    return say("Card", "কার্ড");
  },
  get online() {
    return say("Online", "অনলাইন");
  },
  get other() {
    return say("Other", "অন্যান্য");
  },
};

export const APPROVAL_KIND_NAMES: Record<Enums["approval_kind"], string> = {
  get discount() {
    return say("Discount", "ডিসকাউন্ট");
  },
  get refund() {
    return say("Refund", "রিফান্ড");
  },
  get cancel_receipt() {
    return say("Cancel receipt", "রিসিট বাতিল");
  },
  get reverse_entry() {
    return say("Cancel entry", "এন্ট্রি বাতিল");
  },
  get student_plan() {
    return say("Own plan", "নিজস্ব প্ল্যান");
  },
  get service_price() {
    return say("Lower price", "কম দামে সেবা");
  },
};

export const STUDENT_STATUS_NAMES: Record<Enums["student_status"], string> = {
  get active() {
    return say("Active", "চলমান");
  },
  get completed() {
    return say("Completed", "সম্পন্ন");
  },
  get dropped() {
    return say("Dropped out", "বাদ পড়েছে");
  },
  get archived() {
    return say("Archived", "আর্কাইভ");
  },
};

export const INSTALLMENT_STATUS: Record<string, { label: string; tone: "ok" | "warn" | "bad" | "neutral" | "accent" }> = {
  paid: { get label() {
    return say("Paid", "পরিশোধ");
  }, tone: "ok" },
  overdue: { get label() {
    return say("Overdue", "মেয়াদ পার");
  }, tone: "bad" },
  partly_paid: { get label() {
    return say("Partly paid", "আংশিক");
  }, tone: "warn" },
  due: { get label() {
    return say("Due", "বাকি");
  }, tone: "accent" },
  cancelled: { get label() {
    return say("Cancelled", "বাতিল");
  }, tone: "neutral" },
};

export const ENTRY_KIND_NAMES: Record<Enums["entry_kind"], string> = {
  get charge() {
    return say("Charge", "চার্জ");
  },
  get discount() {
    return say("Discount", "ডিসকাউন্ট");
  },
  get payment() {
    return say("Payment", "পেমেন্ট");
  },
  get refund() {
    return say("Refund", "রিফান্ড");
  },
};

// What a receipt is for. Only course fees are on the student's fee account.
export const PURPOSES = ["fee", "service", "old_due"] as const;
export type Purpose = (typeof PURPOSES)[number];
export const isPurpose = (v: unknown): v is Purpose => (PURPOSES as readonly unknown[]).includes(v);
export const PURPOSE_NAMES: Record<Purpose, string> = {
  get fee() {
    return say("Course fee", "কোর্স ফি");
  },
  get service() {
    return say("Services and other", "সেবা ও অন্যান্য");
  },
  get old_due() {
    return say("Earlier dues", "পূর্বের বকেয়া");
  },
};
export const purposeName = (v: string) => PURPOSE_NAMES[isPurpose(v) ? v : "fee"];
