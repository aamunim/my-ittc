// Day-end check of the office copies of receipts: which receipts on the list have their paper,
// and what a scanned paper that is not on the list is. check_receipt_paper in the database
// records each check.

export type PaperRow = {
  id: string;
  no: string;
  kind: "payment" | "refund";
  amount: number;
  method: string;
  at: string;
  cancelled: boolean;
  student: string;
  code: string;
  checkedAt: string | null;
  how: "scan" | "manual" | null;
};

/** What check_receipt_paper returned. */
export type PaperHit =
  | { found: false }
  | {
      found: true;
      already: boolean;
      receipt_id: string;
      receipt_no: string;
      kind: "payment" | "refund";
      amount: number;
      received_at: string;
      received_by: string | null;
      received_by_name: string | null;
      cancelled: boolean;
      imported: boolean;
      student_name: string | null;
      checked_at: string;
      checked_by_name: string | null;
    };

export type PaperVerdict = {
  tone: "ok" | "warn" | "bad";
  title: string;
  detail: string;
  /** The list row the paper belongs to, if any. */
  rowId: string | null;
  /** Not on the list: shown among the extra papers. */
  extra: boolean;
};

const dhakaDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" });

/** The Dhaka date (YYYY-MM-DD) of a moment. */
export function dhakaDate(iso: string): string {
  return dhakaDay.format(new Date(iso));
}

/** What a scanned paper is, against the list being checked (one person's receipts of one day). */
export function classifyHit(hit: PaperHit, rows: readonly PaperRow[], list: { staffId: string; day: string }): PaperVerdict {
  if (!hit.found) {
    return { tone: "bad", title: "অচেনা রসিদ", detail: "এই QR আমাদের কোনো রসিদের নয়। কাগজটি জাল হতে পারে।", rowId: null, extra: true };
  }
  const row = rows.find((r) => r.id === hit.receipt_id);
  if (row) {
    if (row.cancelled) {
      return {
        tone: "warn",
        title: `${hit.receipt_no}: বাতিল রসিদ`,
        detail: "তালিকায় আছে, তবে রসিদটি বাতিল। কাগজটি আলাদা করে রাখুন।",
        rowId: row.id,
        extra: false,
      };
    }
    if (hit.already) {
      return {
        tone: "warn",
        title: `${hit.receipt_no}: আগেই মেলানো`,
        detail: "এই কাগজ আগে একবার স্ক্যান হয়েছে। একই রসিদের দুটো কপি কি না দেখুন।",
        rowId: row.id,
        extra: false,
      };
    }
    return { tone: "ok", title: `${hit.receipt_no} মিলেছে`, detail: hit.student_name ?? "", rowId: row.id, extra: false };
  }
  const reasons: string[] = [];
  if (hit.cancelled) reasons.push("রসিদটি বাতিল");
  if (hit.imported) reasons.push("পুরনো হিসাব থেকে ইমপোর্ট করা");
  if (!hit.received_by) reasons.push("অনলাইনে নেওয়া");
  else if (hit.received_by !== list.staffId) reasons.push(`নিয়েছেন ${hit.received_by_name ?? "অন্য কেউ"}`);
  const day = dhakaDate(hit.received_at);
  if (day !== list.day) reasons.push(`অন্য দিনের (${day})`);
  return {
    tone: "bad",
    title: `${hit.receipt_no}: এই তালিকার নয়`,
    detail: reasons.length ? reasons.join(" · ") : "এই তালিকায় নেই",
    rowId: null,
    extra: true,
  };
}

export type PaperSummary = { total: number; checked: number; missing: number; missingAmount: number; cancelled: number };

/** Counts for the header: cancelled receipts need no paper and are counted apart. */
export function paperSummary(rows: readonly PaperRow[]): PaperSummary {
  const live = rows.filter((r) => !r.cancelled);
  const missing = live.filter((r) => !r.checkedAt);
  return {
    total: live.length,
    checked: live.length - missing.length,
    missing: missing.length,
    missingAmount: Math.round(missing.reduce((t, r) => t + r.amount, 0) * 100) / 100,
    cancelled: rows.length - live.length,
  };
}

/** A receipt number typed by hand, matched to the list whatever the case or spaces. */
export function findByNumber(rows: readonly PaperRow[], typed: string): PaperRow | null {
  const want = typed.replace(/\s+/g, "").toUpperCase();
  if (!want) return null;
  return (
    rows.find((r) => r.no.replace(/\s+/g, "").toUpperCase() === want) ??
    rows.find((r) => r.no.toUpperCase().endsWith(want) && want.length >= 3) ??
    null
  );
}
