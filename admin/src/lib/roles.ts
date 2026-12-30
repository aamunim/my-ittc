import type { Database } from "@/lib/database.types";
import { say } from "@/lib/say";

export type StaffRole = Database["public"]["Enums"]["staff_role"];

export const ROLE_NAMES: Record<StaffRole, string> = {
  get super_admin() {
    return say("Super admin", "সুপার অ্যাডমিন");
  },
  get accounts() {
    return say("Accounts", "হিসাব");
  },
  get cashier() {
    return say("Cashier", "ক্যাশিয়ার");
  },
  get viewer() {
    return say("View only", "শুধু দেখা");
  },
};

// Who may do what in the panel. The database enforces the same rules; these only decide what
// the panel shows.
export const CAN = {
  editStudents: ["super_admin", "accounts"],
  editCourses: ["super_admin", "accounts"],
  editFees: ["super_admin", "accounts"],
  takePayment: ["super_admin", "accounts", "cashier"],
  // Give discounts, ask for refunds and cancellations, and decide others' requests.
  approve: ["super_admin", "accounts"],
  // Cancel a receipt at once, without a second person's approval.
  cancelReceiptNow: ["super_admin"],
  manageExams: ["super_admin", "accounts"],
  // Open an admit card though money or a photo is missing.
  allowExamCard: ["super_admin"],
  manageStaff: ["super_admin"],
  importStudents: ["super_admin", "accounts"],
  manageSettings: ["super_admin"],
  viewAudit: ["super_admin", "accounts"],
  designReceipts: ["super_admin", "accounts"],
  idCards: ["super_admin", "accounts"],
} as const satisfies Record<string, readonly StaffRole[]>;

export function can(role: StaffRole, what: keyof typeof CAN): boolean {
  return (CAN[what] as readonly StaffRole[]).includes(role);
}
