import { parseAmount, toAsciiDigits } from "@/lib/money";

// The Settings page's general part. The database checks the same limits.
export type GeneralSettings = {
  discount_approval_threshold: number;
  partial_payment_enabled: boolean;
  receipt_prefix: string;
};

export const RECEIPT_PREFIX = /^[A-Z0-9]{1,12}$/;

export function checkGeneral(input: { threshold: string; partial: boolean; prefix: string }):
  | { ok: true; value: GeneralSettings }
  | { ok: false; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const raw = toAsciiDigits(input.threshold).replace(/[৳,\s]/g, "");
  const threshold = raw === "0" || /^0+(\.0{1,2})?$/.test(raw) ? 0 : parseAmount(input.threshold);
  if (threshold === null) errors.threshold = "টাকার পরিমাণ ঠিকমতো লিখুন (০ বা তার বেশি)।";
  const prefix = input.prefix.trim().toUpperCase();
  if (!RECEIPT_PREFIX.test(prefix)) errors.prefix = "শুধু ইংরেজি অক্ষর আর সংখ্যা, ১২টা পর্যন্ত।";
  if (Object.keys(errors).length) return { ok: false, errors };
  return {
    ok: true,
    value: {
      discount_approval_threshold: threshold!,
      partial_payment_enabled: input.partial,
      receipt_prefix: prefix,
    },
  };
}

// How the next receipt number looks with this prefix (the database adds year and number).
export function prefixExample(prefix: string, year: number): string {
  return `${prefix || "ITTC"}-${year}-000001`;
}
