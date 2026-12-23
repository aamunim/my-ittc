"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth";
import { bnNumber } from "@/lib/format";
import { checkSeries, highestFromError } from "@/lib/receipt-series";
import { CAN } from "@/lib/roles";
import { stepUpMessage, isStepUpError } from "@/lib/security";
import { createClient } from "@/lib/supabase/server";
import { say } from "@/lib/say";

export type SeriesState =
  | { message?: string; saved?: string; errors?: Record<string, string>; values?: Record<string, string> }
  | undefined;

// Start a new receipt number series. The database checks it never goes back, asks for a fresh
// authenticator code, and keeps the change in the audit log.
export async function startSeries(_prev: SeriesState, formData: FormData): Promise<SeriesState> {
  await requireRole(CAN.manageSettings);
  const values = {
    prefix: String(formData.get("prefix") ?? ""),
    start: String(formData.get("start") ?? ""),
    yearly: formData.get("yearly") === "on" ? "on" : "",
    note: String(formData.get("note") ?? ""),
  };
  const checked = checkSeries({ ...values, yearly: values.yearly === "on" });
  if (!checked.ok) return { errors: checked.errors, values };
  const v = checked.value;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("start_receipt_series", {
    p_prefix: v.prefix,
    p_start: v.start,
    p_yearly: v.yearly,
    p_note: v.note,
  });
  if (error) {
    if (isStepUpError(error.message)) return { message: stepUpMessage(), values };
    if (error.message.includes("series_start_too_low")) {
      const high = highestFromError(`${error.message} ${error.details ?? ""}`);
      return {
        errors: {
          start: high
            ? say(`Numbers of this kind have already been used up to ${bnNumber(high)}. Enter ${bnNumber(high + 1)} or more.`, `এই ধরনের নম্বর ${bnNumber(high)} পর্যন্ত আগেই দেওয়া হয়েছে। ${bnNumber(high + 1)} বা তার বেশি দিন।`)
            : say("This number has already been used. Enter a larger one.", "এই নম্বর আগেই দেওয়া হয়েছে। আরও বড় সংখ্যা দিন।"),
        },
        values,
      };
    }
    if (error.message.includes("invalid_prefix")) return { errors: { prefix: say("Only English letters and digits.", "শুধু ইংরেজি অক্ষর আর সংখ্যা।") }, values };
    return { message: say("The new series could not be started. Please try again.", "নতুন সিরিজ চালু করা যায়নি। আবার চেষ্টা করুন।"), values };
  }
  revalidatePath("/settings");
  revalidatePath("/receipts/register");
  const first = (data as { first_no?: string } | null)?.first_no ?? "";
  return { saved: say(`The new series has started. The next receipt will be ${first}.`, `নতুন সিরিজ চালু হয়েছে। পরের রসিদের নম্বর হবে ${first}।`) };
}
