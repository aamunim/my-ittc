import "server-only";
import type { StaffRole } from "@/lib/roles";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export type StaffRow = {
  userId: string;
  fullName: string;
  role: StaffRole;
  active: boolean;
  // From Auth, when the server key is set; null otherwise.
  email: string | null;
  lastSignInAt: string | null;
  confirmed: boolean | null;
  mfa: boolean | null;
};

// Staff from the table (row level security lets staff read it), with sign-in and 2FA state
// from Auth's admin API, one user at a time: staff are few, and this never lists students.
export async function loadStaff(): Promise<{ rows: StaffRow[]; hasKey: boolean }> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("staff")
    .select("user_id, full_name, role, active, created_at")
    .order("active", { ascending: false })
    .order("created_at");
  if (error) throw new Error(error.message);
  const admin = createAdminClient();
  const users = admin
    ? await Promise.all((data ?? []).map((s) => admin.auth.admin.getUserById(s.user_id).then((r) => r.data.user ?? null)))
    : [];
  const rows = (data ?? []).map((s, i): StaffRow => {
    const u = users[i] ?? null;
    return {
      userId: s.user_id,
      fullName: s.full_name,
      role: s.role,
      active: s.active,
      email: u?.email ?? null,
      lastSignInAt: u?.last_sign_in_at ?? null,
      confirmed: u ? !!(u.email_confirmed_at ?? u.confirmed_at) : null,
      mfa: u ? (u.factors ?? []).some((f) => f.status === "verified") : null,
    };
  });
  return { rows, hasKey: !!admin };
}
