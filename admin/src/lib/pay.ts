// The student's pay page (/pay/<token>): what the link shows and what may be paid.

export type PayInstallment = { id: string; label: string; due_on: string; due: number };
export type PayInfo = {
  student_name: string;
  student_code: string;
  payable: number;
  partial_allowed: boolean;
  enabled: boolean;
  /** The gateway new payments go through. */
  gateway: Gateway;
  /** The gateway is in sandbox mode: no real money is taken. */
  test_mode: boolean;
  /** The gateway's share the student pays on top, in percent; 0 when the institute bears it. */
  charge_percent: number;
  installments: PayInstallment[];
};
export type PayResult = { status: "started" | "paid" | "failed" | "cancelled"; amount: number; charge: number; receipt_no: string | null; verify_token: string | null; fromApp: boolean };

export type Gateway = "sslcommerz" | "moneybag";
export const GATEWAY_NAMES: Record<Gateway, string> = { sslcommerz: "SSLCommerz", moneybag: "Moneybag" };

/** The only pages pay-start may send a student to: the gateway's own, over https. */
export function isGatewayPage(url: string): boolean {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  if (u.protocol !== "https:") return false;
  const h = u.hostname.toLowerCase();
  return [/(^|\.)sslcommerz\.com$/, /(^|\.)moneybag\.com\.bd$/].some((re) => re.test(h));
}

export const PAY_TOKEN = /^[0-9a-f]{32}$/;
export const PAY_TRAN = /^ITTC[0-9A-F]{20}$/;

const num = (v: unknown) => (typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN);

export function toPayInfo(raw: unknown): PayInfo | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const payable = num(r.payable);
  if (!Number.isFinite(payable)) return null;
  const list = Array.isArray(r.installments) ? r.installments : [];
  return {
    student_name: String(r.student_name ?? ""),
    student_code: String(r.student_code ?? ""),
    payable,
    partial_allowed: r.partial_allowed === true,
    enabled: r.enabled === true,
    gateway: r.gateway === "moneybag" ? "moneybag" : "sslcommerz",
    test_mode: r.test_mode === true,
    charge_percent: Number.isFinite(num(r.charge_percent)) && num(r.charge_percent) > 0 ? num(r.charge_percent) : 0,
    installments: list
      .map((x) => x as Record<string, unknown>)
      .map((x) => ({ id: String(x.id), label: String(x.label ?? ""), due_on: String(x.due_on ?? ""), due: num(x.due) }))
      .filter((x) => Number.isFinite(x.due) && x.due > 0),
  };
}

export function toPayResult(raw: unknown): PayResult | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (!["started", "paid", "failed", "cancelled"].includes(String(r.status))) return null;
  return {
    status: r.status as PayResult["status"],
    amount: num(r.amount),
    charge: Number.isFinite(num(r.charge)) ? num(r.charge) : 0,
    receipt_no: typeof r.receipt_no === "string" ? r.receipt_no : null,
    verify_token: typeof r.verify_token === "string" ? r.verify_token : null,
    fromApp: r.source === "app",
  };
}

/** The student app's link back from the pay page (the app registers the myittc scheme). */
export const appReturnUrl = (tran: string) => `myittc://payment?tran=${encodeURIComponent(tran)}`;

/**
 * The extra the student pays so that, after the gateway keeps its percent of the total, the
 * institute still gets the whole amount; rounded up to whole taka. Same as _gateway_charge().
 */
export function gatewayCharge(amount: number, percent: number): number {
  if (!(percent > 0) || !(amount > 0)) return 0;
  return Math.ceil(Number(((amount * percent) / (100 - percent)).toFixed(6)));
}

// The form's choice: "all", "inst:<id>" or "other" with an amount typed in.
export function chooseAmount(
  info: PayInfo,
  choice: string,
  other: string,
): { amount: number; installmentId: string | null } | { error: string } {
  if (choice === "all") return { amount: info.payable, installmentId: null };
  if (choice.startsWith("inst:")) {
    const inst = info.installments.find((i) => `inst:${i.id}` === choice);
    if (!inst) return { error: "কিস্তিটা আর বাকি নেই। পাতাটা আবার খুলুন।" };
    return { amount: Math.min(inst.due, info.payable), installmentId: inst.id };
  }
  if (choice === "other" && info.partial_allowed) {
    const text = other.trim().replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d))).replace(/,/g, "");
    if (!/^\d+(\.\d{1,2})?$/.test(text)) return { error: "টাকার পরিমাণ ঠিকমতো লিখুন।" };
    const amount = Number(text);
    if (amount < 10) return { error: "কমপক্ষে ৳১০ দিতে হবে।" };
    if (amount > info.payable) return { error: "বাকির চেয়ে বেশি দেওয়া যাবে না।" };
    return { amount, installmentId: null };
  }
  return { error: "কত টাকা দেবেন বেছে নিন।" };
}

// Errors from the pay-start edge function, in Bangla.
export const PAY_ERRORS: Record<string, string> = {
  link_not_found: "এই লিংক আর কাজ করে না। অফিস থেকে নতুন লিংক নিন।",
  student_archived: "এই লিংক আর কাজ করে না। অফিসে যোগাযোগ করুন।",
  amount_exceeds_due: "বাকি বদলে গেছে। পাতাটা আবার খুলুন।",
  installment_not_due: "কিস্তিটা আর বাকি নেই। পাতাটা আবার খুলুন।",
  partial_not_allowed: "পুরো বাকি বা একটা পুরো কিস্তি দিতে হবে।",
  invalid_amount: "টাকার পরিমাণ ঠিক নেই।",
  amount_too_small: "অনলাইনে একবারে কমপক্ষে ৳১০ দিতে হয়।",
  amount_too_large: "অনলাইনে একবারে ৳৫,০০,০০০-এর বেশি দেওয়া যায় না। কম করে কয়েকবারে দিন, বা অফিসে দিন।",
  too_many_attempts: "অনেকবার চেষ্টা হয়েছে। এক ঘণ্টা পরে আবার চেষ্টা করুন।",
  not_configured: "অনলাইন পেমেন্ট এখনো চালু হয়নি। অফিসে টাকা দিন।",
  gateway_error: "পেমেন্টের পাতা খোলা যায়নি। একটু পরে আবার চেষ্টা করুন।",
};
export const PAY_FAILED = "শুরু করা যায়নি। একটু পরে আবার চেষ্টা করুন।";
