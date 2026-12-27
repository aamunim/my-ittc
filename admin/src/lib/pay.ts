import { say } from "@/lib/say";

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
  /** An earlier payment is still open: ask its gateway before showing what is owed. */
  unconfirmed: boolean;
  installments: PayInstallment[];
};
export type PayResult = { status: "started" | "paid" | "failed" | "cancelled"; amount: number; charge: number; receipt_no: string | null; verify_token: string | null; fromApp: boolean };

export type Gateway = "sslcommerz" | "moneybag" | "eps";
export const GATEWAY_NAMES: Record<Gateway, string> = { sslcommerz: "SSLCommerz", moneybag: "Moneybag", eps: "EPS" };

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
  return [/(^|\.)sslcommerz\.com$/, /(^|\.)moneybag\.com\.bd$/, /(^|\.)eps\.com\.bd$/].some((re) => re.test(h));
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
    gateway: r.gateway === "moneybag" || r.gateway === "eps" ? r.gateway : "sslcommerz",
    test_mode: r.test_mode === true,
    charge_percent: Number.isFinite(num(r.charge_percent)) && num(r.charge_percent) > 0 ? num(r.charge_percent) : 0,
    unconfirmed: r.unconfirmed === true,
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
    if (!inst) return { error: say("This instalment is no longer due. Open the page again.", "কিস্তিটা আর বাকি নেই। পাতাটা আবার খুলুন।") };
    return { amount: Math.min(inst.due, info.payable), installmentId: inst.id };
  }
  if (choice === "other" && info.partial_allowed) {
    const text = other.trim().replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d))).replace(/,/g, "");
    if (!/^\d+(\.\d{1,2})?$/.test(text)) return { error: say("Enter the amount correctly.", "টাকার পরিমাণ ঠিকমতো লিখুন।") };
    const amount = Number(text);
    if (amount < 10) return { error: say("You must pay at least ৳10.", "কমপক্ষে ৳১০ দিতে হবে।") };
    if (amount > info.payable) return { error: say("You cannot pay more than what is due.", "বাকির চেয়ে বেশি দেওয়া যাবে না।") };
    return { amount, installmentId: null };
  }
  return { error: say("Choose how much you will pay.", "কত টাকা দেবেন বেছে নিন।") };
}

// Errors from the pay-start edge function, in Bangla.
export const PAY_ERRORS: Record<string, string> = {
  get link_not_found() {
    return say("This link no longer works. Get a new one from the office.", "এই লিংক আর কাজ করে না। অফিস থেকে নতুন লিংক নিন।");
  },
  get student_archived() {
    return say("This link no longer works. Please contact the office.", "এই লিংক আর কাজ করে না। অফিসে যোগাযোগ করুন।");
  },
  get amount_exceeds_due() {
    return say("The amount due has changed. Open the page again.", "বাকি বদলে গেছে। পাতাটা আবার খুলুন।");
  },
  get installment_not_due() {
    return say("This instalment is no longer due. Open the page again.", "কিস্তিটা আর বাকি নেই। পাতাটা আবার খুলুন।");
  },
  get partial_not_allowed() {
    return say("You must pay the whole balance or one whole instalment.", "পুরো বাকি বা একটা পুরো কিস্তি দিতে হবে।");
  },
  get invalid_amount() {
    return say("The amount is not right.", "টাকার পরিমাণ ঠিক নেই।");
  },
  get amount_too_small() {
    return say("The least you can pay online is ৳10.", "অনলাইনে একবারে কমপক্ষে ৳১০ দিতে হয়।");
  },
  get amount_too_large() {
    return say("At most ৳5,00,000 can be paid online at a time. Pay in parts, or at the office.", "অনলাইনে একবারে ৳৫,০০,০০০-এর বেশি দেওয়া যায় না। কম করে কয়েকবারে দিন, বা অফিসে দিন।");
  },
  get too_many_attempts() {
    return say("Too many tries. Please try again in an hour.", "অনেকবার চেষ্টা হয়েছে। এক ঘণ্টা পরে আবার চেষ্টা করুন।");
  },
  get not_configured() {
    return say("Online payment is not open yet. Please pay at the office.", "অনলাইন পেমেন্ট এখনো চালু হয়নি। অফিসে টাকা দিন।");
  },
  get gateway_error() {
    return say("The payment page could not be opened. Please try again in a moment.", "পেমেন্টের পাতা খোলা যায়নি। একটু পরে আবার চেষ্টা করুন।");
  },
};
export const payFailed = () => say("It could not be started. Please try again in a moment.", "শুরু করা যায়নি। একটু পরে আবার চেষ্টা করুন।");
