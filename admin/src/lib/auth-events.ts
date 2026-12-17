import "server-only";
import { headers } from "next/headers";
import { clientIp } from "@/lib/security";
import { createAdminClient } from "@/lib/supabase/admin";

export type AuthEventKind =
  | "login_ok"
  | "login_failed"
  | "mfa_ok"
  | "mfa_failed"
  | "locked_out"
  | "unlocked"
  | "unlock_failed"
  | "session_expired"
  | "step_up_ok"
  | "step_up_failed";

/** Who is asking: their address and browser, from the request. */
export async function requestInfo(): Promise<{ ip: string | null; userAgent: string | null }> {
  const h = await headers();
  return { ip: clientIp((n) => h.get(n)), userAgent: h.get("user-agent")?.slice(0, 300) ?? null };
}

/**
 * Writes a sign-in event with the service role (before sign-in there is no user to write as).
 * Never fails the caller: without the key, or on an error, it only says so in the server log.
 */
export async function recordAuthEvent(kind: AuthEventKind, who: { email?: string | null; userId?: string | null }, detail?: string) {
  const admin = createAdminClient();
  if (!admin) {
    console.warn("auth event not recorded: SUPABASE_SERVICE_ROLE_KEY is not set");
    return;
  }
  const { ip, userAgent } = await requestInfo();
  const { error } = await admin.rpc("record_auth_event", {
    p_kind: kind,
    p_email: who.email ?? null,
    p_user: who.userId ?? null,
    p_ip: ip,
    p_user_agent: userAgent,
    ...(detail ? { p_detail: detail } : {}),
  });
  if (error) console.error("auth event not recorded:", error.message);
}

/** When a lock-out for this address, user or place ends, or null when there is none. */
export async function lockoutUntil(who: { email?: string | null; userId?: string | null }): Promise<Date | null> {
  const admin = createAdminClient();
  if (!admin) return null;
  const { ip } = await requestInfo();
  const { data, error } = await admin.rpc("auth_lockout", {
    p_email: who.email ?? null,
    p_user: who.userId ?? null,
    p_ip: ip,
  });
  if (error) {
    console.error("lock-out check failed:", error.message);
    return null;
  }
  if (!data) return null;
  const until = new Date(data as string);
  return until.getTime() > Date.now() ? until : null;
}
