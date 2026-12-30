"use server";

import { requireRole } from "@/lib/auth";
import { CAN } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";
import { SMS_AT_ONCE } from "@/lib/sms";
import { say } from "@/lib/say";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type QueueResult =
  | {
      ok: true;
      batchId: string | null;
      queued: number;
      parts: number;
      skipped: { student_id: string; reason: string }[];
    }
  | { ok: false; message: string };

const ERRORS: Record<string, string> = {
  get sms_off() {
    return say("SMS is off. The super admin can turn it on in Settings → SMS.", "SMS বন্ধ আছে। সুপার অ্যাডমিন সেটিং → SMS থেকে চালু করবেন।");
  },
  get no_students() {
    return say("Nobody is chosen.", "কাউকে বাছা হয়নি।");
  },
  get too_many() {
    return say("No more than 500 people at a time.", "একবারে ৫০০ জনের বেশি নয়।");
  },
  get invalid_template() {
    return say("Write the message (within 600 characters).", "বার্তা লিখুন (৬০০ অক্ষরের মধ্যে)।");
  },
  get request_id_reused() {
    return say("Open the page again and retry.", "পাতাটি আবার খুলে চেষ্টা করুন।");
  },
};
const message = (m: string) =>
  Object.entries(ERRORS).find(([k]) => m.includes(k))?.[1] ??
  say("That could not be done. Please try again.", "কাজটি করা যায়নি। আবার চেষ্টা করুন।");

/** Writes one reminder per student; nothing is sent yet. */
export async function queueReminders(
  studentIds: string[],
  template: string,
  requestId: string,
): Promise<QueueResult> {
  await requireRole(CAN.approve);
  const ids = [
    ...new Set(studentIds.filter((x) => typeof x === "string" && UUID.test(x))),
  ];
  if (!ids.length) return { ok: false, message: ERRORS.no_students };
  if (ids.length > SMS_AT_ONCE) return { ok: false, message: ERRORS.too_many };
  if (typeof template !== "string" || !template.trim() || template.length > 600)
    return { ok: false, message: ERRORS.invalid_template };
  if (!UUID.test(requestId))
    return { ok: false, message: ERRORS.request_id_reused };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("queue_due_reminders", {
    p_student_ids: ids,
    p_template: template.trim(),
    p_client_request_id: requestId,
  });
  if (error) return { ok: false, message: message(error.message) };
  const r = data as {
    batch_id: string | null;
    queued: number;
    parts: number;
    skipped: { student_id: string; reason: string }[];
  };
  return {
    ok: true,
    batchId: r.batch_id,
    queued: r.queued,
    parts: r.parts,
    skipped: r.skipped ?? [],
  };
}

export type ChunkResult =
  | { ok: true; queued: number; sent: number; failed: number }
  | { ok: false; message: string };

/** Sends the next few messages of a batch and says what is left. */
export async function sendChunk(batchId: string): Promise<ChunkResult> {
  await requireRole(CAN.approve);
  if (!UUID.test(batchId))
    return { ok: false, message: say("The batch was not found.", "ব্যাচটি পাওয়া যায়নি।") };
  const supabase = await createClient();
  const { error } = await supabase.functions.invoke("sms-send", {
    body: { batch_id: batchId, limit: 20 },
  });
  if (error) {
    const status = (error as { context?: { status?: number } }).context?.status;
    return {
      ok: false,
      message:
        status === 503
          ? ERRORS.sms_off
          : status === 403
            ? say("You are not allowed to send these messages.", "এই বার্তাগুলো পাঠানোর অনুমতি নেই।")
            : say("The SMS function did not answer. Press “Send the rest” in a moment; no message goes twice.", "SMS পাঠানোর ফাংশন সাড়া দেয়নি। একটু পরে “বাকিগুলো পাঠান” চাপুন; কোনো বার্তা দুবার যাবে না।"),
    };
  }
  const { data, error: leftError } = await supabase.rpc("sms_batch_left", {
    p_batch_id: batchId,
  });
  if (leftError || !data)
    return { ok: false, message: say("The status is not known. Open the page again.", "অবস্থা জানা যায়নি। পাতাটি আবার খুলুন।") };
  const r = data as { queued: number; sent: number; failed: number };
  return { ok: true, queued: r.queued, sent: r.sent, failed: r.failed };
}

/** Failed and stuck messages of a batch back in the queue, as the caller's. */
export async function retryBatch(
  batchId: string,
): Promise<{ ok: boolean; message?: string }> {
  await requireRole(CAN.approve);
  if (!UUID.test(batchId))
    return { ok: false, message: say("The batch was not found.", "ব্যাচটি পাওয়া যায়নি।") };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("sms_retry", { p_batch_id: batchId });
  if (error) return { ok: false, message: message(error.message) };
  if (!data) return { ok: false, message: say("These are out of date: the dues have changed, a newer reminder has gone, or two days have passed. Choose the students above and send a new one.", "এগুলো পুরোনো হয়ে গেছে: বকেয়া বদলেছে, নতুন রিমাইন্ডার গেছে, বা দুই দিন পার হয়েছে। ওপর থেকে স্টুডেন্ট বেছে নতুন করে পাঠান।") };
  return { ok: true };
}
