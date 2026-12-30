import { say } from "@/lib/say";

// What a scan turned out to be, as the scan popup shows it. Plain data, safe for the browser.

export const CARD_REVOKE_REASONS = {
  get lost() {
    return say("Lost", "হারিয়ে গেছে");
  },
  get damaged() {
    return say("Damaged", "নষ্ট হয়ে গেছে");
  },
  get changed() {
    return say("Details changed (name, photo, course)", "তথ্য বদলেছে (নাম, ছবি, কোর্স)");
  },
  get other() {
    return say("Another reason", "অন্য কারণ");
  },
} as const;
export type CardRevokeReason = keyof typeof CARD_REVOKE_REASONS;

export function isRevokeReason(v: unknown): v is CardRevokeReason {
  return typeof v === "string" && Object.hasOwn(CARD_REVOKE_REASONS, v);
}

export type ScanStudent = {
  id: string;
  code: string;
  name: string;
  status: string;
  photo: string | null;
  course: string | null;
  batch: string | null;
  balance: number;
  overdue: number;
  nextDue: { label: string; dueOn: string; amount: number } | null;
  lastPaid: { amount: number; at: string } | null;
  /** The student's live card serial, if one was printed. */
  liveCard: number | null;
};

export type ScanCard = {
  serial: number;
  issuedAt: string;
  revokedAt: string | null;
  reason: CardRevokeReason | null;
  note: string | null;
};

export type ScanReceipt = {
  id: string;
  no: string;
  kind: "payment" | "refund";
  amount: number;
  method: string;
  at: string;
  cancelled: boolean;
  cancelReason: string | null;
  refunded: number;
  studentId: string;
  studentName: string;
  studentCode: string;
  receivedBy: string | null;
  online: boolean;
  paperCheckedAt: string | null;
  pendingCancel: boolean;
  pendingRefund: boolean;
};

export type ScanResult =
  | { type: "student"; via: "card" | "code" | "exam"; student: ScanStudent; card: ScanCard | null; exam?: string }
  | { type: "receipt"; receipt: ScanReceipt }
  | { type: "foreign"; what: "card" | "receipt" | "link"; host: string }
  | { type: "fake_card" }
  | { type: "fake_receipt" }
  | { type: "not_found"; text: string }
  | { type: "error" };

export type ScanReply = { raw: string; result: ScanResult; canTake: boolean; canApprove: boolean; canCancelNow?: boolean; canCards: boolean };
