"use server";

import { requireRole } from "@/lib/auth";
import { CAN } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";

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
  sms_off: "SMS বন্ধ আছে। সুপার অ্যাডমিন সেটিং → SMS থেকে চালু করবেন।",
  no_students: "কাউকে বাছা হয়নি।",
  too_many: "একবারে ৫০০ জনের বেশি নয়।",
  invalid_template: "বার্তা লিখুন (৬০০ অক্ষরের মধ্যে)।",
  request_id_reused: "পাতাটি আবার খুলে চেষ্টা করুন।",
};
const message = (m: string) =>
  Object.entries(ERRORS).find(([k]) => m.includes(k))?.[1] ??
  "কাজটি করা যায়নি। আবার চেষ্টা করুন।";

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
  if (ids.length > 500) return { ok: false, message: ERRORS.too_many };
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
    return { ok: false, message: "ব্যাচটি পাওয়া যায়নি।" };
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
            ? "এই বার্তাগুলো পাঠানোর অনুমতি নেই।"
            : "SMS পাঠানোর ফাংশন সাড়া দেয়নি। একটু পরে “বাকিগুলো পাঠান” চাপুন; কোনো বার্তা দুবার যাবে না।",
    };
  }
  const { data, error: leftError } = await supabase.rpc("sms_batch_left", {
    p_batch_id: batchId,
  });
  if (leftError || !data)
    return { ok: false, message: "অবস্থা জানা যায়নি। পাতাটি আবার খুলুন।" };
  const r = data as { queued: number; sent: number; failed: number };
  return { ok: true, queued: r.queued, sent: r.sent, failed: r.failed };
}

/** Failed and stuck messages of a batch back in the queue, as the caller's. */
export async function retryBatch(
  batchId: string,
): Promise<{ ok: boolean; message?: string }> {
  await requireRole(CAN.approve);
  if (!UUID.test(batchId))
    return { ok: false, message: "ব্যাচটি পাওয়া যায়নি।" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("sms_retry", { p_batch_id: batchId });
  if (error) return { ok: false, message: message(error.message) };
  return { ok: true };
}
