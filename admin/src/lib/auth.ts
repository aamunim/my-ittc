import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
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
};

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

  const supabase = await createClient();
  const { data: role, error } = await supabase.rpc("current_staff_role");
  if (error) throw new Error(`current_staff_role: ${error.message}`);
  if (!role) redirect("/no-access");

  const { data: row } = await supabase
    .from("staff")
    .select("full_name")
    .eq("user_id", user.id)
    .maybeSingle();

  return { ...user, role, fullName: row?.full_name ?? user.email ?? "" };
});

// As requireStaff, and the role must be one of these. Others go back to the dashboard.
export async function requireRole(roles: readonly StaffRole[]): Promise<Staff> {
  const staff = await requireStaff();
  if (!roles.includes(staff.role)) redirect("/?denied=1");
  return staff;
}
