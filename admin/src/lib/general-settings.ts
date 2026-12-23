import { parseAmount, toAsciiDigits } from "@/lib/money";
import { say } from "@/lib/say";

// The Settings page's general part. The database checks the same limits.
// (The receipt number's prefix now belongs to the receipt series: see lib/receipt-series.)
export type GeneralSettings = {
  discount_approval_threshold: number;
  partial_payment_enabled: boolean;
};

export function checkGeneral(input: { threshold: string; partial: boolean }):
  | { ok: true; value: GeneralSettings }
  | { ok: false; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const raw = toAsciiDigits(input.threshold).replace(/[৳,\s]/g, "");
  const threshold = raw === "0" || /^0+(\.0{1,2})?$/.test(raw) ? 0 : parseAmount(input.threshold);
  if (threshold === null) errors.threshold = say("Enter the amount correctly (0 or more).", "টাকার পরিমাণ ঠিকমতো লিখুন (০ বা তার বেশি)।");
  if (Object.keys(errors).length) return { ok: false, errors };
  return {
    ok: true,
    value: {
      discount_approval_threshold: threshold!,
      partial_payment_enabled: input.partial,
    },
  };
}
