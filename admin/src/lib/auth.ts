import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { requestInfo } from "@/lib/auth-events";
import { ipInList } from "@/lib/security";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import type { StaffRole } from "@/lib/roles";

export type SignedInUser = {
  id: string;
  email: string | null;
  aal: string;
  // Set by a super admin with a new password: choose one's own before anything else.
  mustChangePassword: boolean;
};

export type Staff = SignedInUser & {
  fullName: string;
  role: StaffRole;
  // Minutes of no activity before the panel locks; when the session must sign in again.
  idleMinutes: number;
  expiresAt: string | null;
};

export type SessionState =
  | { state: "ok"; role: StaffRole; idle_minutes: number; expires_at: string; ip_ok?: boolean; session_id?: string }
  | { state: "locked"; role: StaffRole }
  | { state: "expired" | "signed_out" | "not_staff" }
  // The IP list is on and this session could not be approved (from an address not on the list,
  // or the server's key is missing).
  | { state: "not_approved" };

/**
 * The database's check of this session (and it keeps the session fresh). With the IP list on,
 * a new session is approved here: this request came through the proxy's IP gate. A session
 * that signed in straight against Supabase from elsewhere never comes here, so it gets no data.
 */
export async function checkSession(): Promise<SessionState> {
  const supabase = await createClient();
  const { ip, userAgent } = await requestInfo();
  const { data, error } = await supabase.rpc("staff_session_check", { p_ip: ip, p_user_agent: userAgent });
  if (error) throw new Error(`staff_session_check: ${error.message}`);
  const session = data as unknown as SessionState;
  if (session.state === "ok" && session.ip_ok === false && session.session_id) {
    const user = await getUser();
    const admin = createAdminClient();
    if (!user || !admin) {
      console.error("approve_session: SUPABASE_SERVICE_ROLE_KEY is not set");
      return { state: "not_approved" };
    }
    const { data: approved, error: approveError } = await admin.rpc("approve_session", {
      p_session: session.session_id,
      p_user: user.id,
      p_ip: ip,
      p_emergency: ipInList(ip, process.env.EMERGENCY_ALLOWED_IPS),
    });
    if (approveError) console.error("approve_session:", approveError.message);
    if (approveError || !approved) return { state: "not_approved" };
  }
  return session;
}

/** The page being opened, as the proxy passed it on (for coming back after the lock screen). */
async function currentPath(): Promise<string> {
  const path = (await headers()).get("x-ittc-path") ?? "/";
  return path.startsWith("/") && !path.startsWith("//") ? path : "/";
}

// The signed-in user from a verified token, or null. Once per request.
export const getUser = cache(async (): Promise<SignedInUser | null> => {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  if (error || !data?.claims?.sub) return null;
  const { claims } = data;
  const meta = (claims.app_metadata ?? {}) as Record<string, unknown>;
  return {
    id: claims.sub,
    email: claims.email ?? null,
    aal: claims.aal ?? "aal1",
    mustChangePassword: meta.must_change_password === true,
  };
});

// The signed-in staff member, or a redirect: to the login page when signed out, to the 2FA
// step on a session without it, and to the no-access page for anyone who is not active staff.
// Pages and Server Actions call this first. The database checks the same thing on every query.
export const requireStaff = cache(async (): Promise<Staff> => {
  const user = await getUser();
  if (!user) redirect("/login");
  if (user.aal !== "aal2") redirect("/login/mfa");
  if (user.mustChangePassword) redirect("/account/password");

  // Idle lock, the session's age, signed out everywhere: the database decides. The name is read
  // at the same time (one round trip instead of two); it is used only if the session is fine.
  const supabase = await createClient();
  const [session, { data: row }] = await Promise.all([
    checkSession(),
    supabase.from("staff").select("full_name").eq("user_id", user.id).maybeSingle(),
  ]);
  if (session.state !== "ok") {
    if (session.state === "locked") redirect(`/lock?next=${encodeURIComponent(await currentPath())}`);
    if (session.state === "not_staff") redirect("/no-access");
    if (session.state === "not_approved") redirect("/no-access?reason=ip");
    redirect(`/auth/end?reason=${session.state}`);
  }
  const role = session.role;

  return {
    ...user,
    role,
    fullName: row?.full_name ?? user.email ?? "",
    idleMinutes: session.idle_minutes,
    expiresAt: session.expires_at,
  };
});

// As requireStaff, and the role must be one of these. Others go back to the dashboard.
export async function requireRole(roles: readonly StaffRole[]): Promise<Staff> {
  const staff = await requireStaff();
  if (!roles.includes(staff.role)) redirect("/?denied=1");
  return staff;
}
