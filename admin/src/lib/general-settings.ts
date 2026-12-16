import { parseAmount, parseDays, toAsciiDigits } from "@/lib/money";

// The Settings page's general part. The database checks the same limits.
export type GeneralSettings = {
  discount_approval_threshold: number;
  partial_payment_enabled: boolean;
  receipt_prefix: string;
  late_fee_enabled: boolean;
  late_fee_amount: number;
  late_fee_grace_days: number;
};

export const RECEIPT_PREFIX = /^[A-Z0-9]{1,12}$/;

export function checkGeneral(input: { threshold: string; partial: boolean; prefix: string; lateOn: boolean; lateAmount: string; lateDays: string }):
  | { ok: true; value: GeneralSettings }
  | { ok: false; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const raw = toAsciiDigits(input.threshold).replace(/[৳,\s]/g, "");
  const threshold = raw === "0" || /^0+(\.0{1,2})?$/.test(raw) ? 0 : parseAmount(input.threshold);
  if (threshold === null) errors.threshold = "টাকার পরিমাণ ঠিকমতো লিখুন (০ বা তার বেশি)।";
  const prefix = input.prefix.trim().toUpperCase();
  if (!RECEIPT_PREFIX.test(prefix)) errors.prefix = "শুধু ইংরেজি অক্ষর আর সংখ্যা, ১২টা পর্যন্ত।";
  const lateRaw = toAsciiDigits(input.lateAmount).replace(/[৳,\s]/g, "");
  const lateAmount = lateRaw === "" || /^0+(\.0{1,2})?$/.test(lateRaw) ? 0 : parseAmount(input.lateAmount);
  if (lateAmount === null) errors.lateAmount = "টাকার পরিমাণ ঠিকমতো লিখুন।";
  else if (input.lateOn && lateAmount <= 0) errors.lateAmount = "বিলম্ব ফি চালু করতে পরিমাণ দিন।";
  const lateDays = input.lateDays.trim() === "" ? 0 : parseDays(input.lateDays);
  if (lateDays === null || lateDays > 365) errors.lateDays = "০ থেকে ৩৬৫ দিন।";
  if (Object.keys(errors).length) return { ok: false, errors };
  return {
    ok: true,
    value: {
      discount_approval_threshold: threshold!,
      partial_payment_enabled: input.partial,
      receipt_prefix: prefix,
      late_fee_enabled: input.lateOn,
      late_fee_amount: lateAmount!,
      late_fee_grace_days: lateDays!,
    },
  };
}

// How the next receipt number looks with this prefix (the database adds year and number).
export function prefixExample(prefix: string, year: number): string {
  return `${prefix || "ITTC"}-${year}-000001`;
}

// The first day an installment can get a late fee: due on `since`, still owing after `days`.
export function lateFeeExample(dueOn: string, days: number): string {
  const d = new Date(`${dueOn}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days + 1);
  return d.toISOString().slice(0, 10);
}
