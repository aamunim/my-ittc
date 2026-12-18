import type { Database } from "@/lib/database.types";

type Enums = Database["public"]["Enums"];

export const METHOD_NAMES: Record<Enums["payment_method"], string> = {
  cash: "নগদ",
  bank: "ব্যাংক",
  bkash: "বিকাশ",
  nagad: "নগদ (মোবাইল)",
  rocket: "রকেট",
  card: "কার্ড",
  online: "অনলাইন",
  other: "অন্যান্য",
};

export const APPROVAL_KIND_NAMES: Record<Enums["approval_kind"], string> = {
  discount: "ডিসকাউন্ট",
  refund: "রিফান্ড",
  cancel_receipt: "রিসিট বাতিল",
  reverse_entry: "এন্ট্রি বাতিল",
  student_plan: "নিজস্ব প্ল্যান",
};

export const STUDENT_STATUS_NAMES: Record<Enums["student_status"], string> = {
  active: "চলমান",
  completed: "সম্পন্ন",
  dropped: "বাদ পড়েছে",
  archived: "আর্কাইভ",
};

export const INSTALLMENT_STATUS: Record<string, { label: string; tone: "ok" | "warn" | "bad" | "neutral" | "accent" }> = {
  paid: { label: "পরিশোধ", tone: "ok" },
  overdue: { label: "মেয়াদ পার", tone: "bad" },
  partly_paid: { label: "আংশিক", tone: "warn" },
  due: { label: "বাকি", tone: "accent" },
  cancelled: { label: "বাতিল", tone: "neutral" },
};

export const ENTRY_KIND_NAMES: Record<Enums["entry_kind"], string> = {
  charge: "চার্জ",
  discount: "ডিসকাউন্ট",
  payment: "পেমেন্ট",
  refund: "রিফান্ড",
};
