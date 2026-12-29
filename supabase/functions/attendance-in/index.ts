// Staff attendance from the college's face terminal (Hikvision, "HTTP Listening").
//   POST /functions/v1/attendance-in/<secret>
// The device calls this for every event, and every little while when there is none (a heartbeat).
// The secret is in the address because the device has nowhere else to put it; the panel makes it
// (Settings -> Staff attendance) and the database keeps only its hash. Pictures the device may
// send along are not kept. An answer other than 200 means "not received".
import { keyHash, readEvents } from "../_shared/attendance.ts";
import { tellPhones } from "../_shared/push.ts";
import { readBase, rpc } from "../_shared/sslcommerz.ts";

// The device is answered before the phones are woken.
declare const EdgeRuntime: { waitUntil(work: Promise<unknown>): void } | undefined;

const MOST = 6 * 1024 * 1024;

Deno.serve(async (req) => {
  const base = readBase((k) => Deno.env.get(k));
  if (!base) return new Response("unavailable", { status: 503 });
  const hash = await keyHash(new URL(req.url).pathname);
  if (!hash) return new Response("not found", { status: 404 });
  if (req.method !== "POST" && req.method !== "PUT") return new Response("method not allowed", { status: 405 });
  try {
    if (Number(req.headers.get("content-length") ?? 0) > MOST) return new Response("too large", { status: 413 });
    const bytes = await req.arrayBuffer();
    if (bytes.byteLength > MOST) return new Response("too large", { status: 413 });
    const { punches, beat } = readEvents(new TextDecoder().decode(bytes));
    const saved = await rpc(base, "attendance_receive", { p_key_hash: hash, p_events: punches, p_beat: beat });
    if (saved.error === "not_found") return new Response("not found", { status: 404 });
    if (saved.error) {
      console.error("attendance_receive", saved.error);
      return new Response("unavailable", { status: 503 });
    }
    const told = tellPhones(base, Number(saved.data) > 0);
    if (typeof EdgeRuntime !== "undefined") EdgeRuntime.waitUntil(told);
    else await told;
    return new Response("OK");
  } catch (err) {
    console.error("attendance-in", err instanceof Error ? err.message : "error");
    return new Response("unavailable", { status: 503 });
  }
});
