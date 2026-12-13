import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { signOut } from "@/app/login/actions";
import { AuthShell } from "@/components/auth-shell";
import { btn } from "@/components/ui";
import { getUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "অনুমতি নেই" };

// Signed in with 2FA, but not (or no longer) active staff.
export default async function NoAccessPage() {
  const user = await getUser();
  if (!user) redirect("/login");
  if (user.aal !== "aal2") redirect("/login/mfa");
  const supabase = await createClient();
  const { data: role } = await supabase.rpc("current_staff_role");
  if (role) redirect("/");

  return (
    <AuthShell title="এখনো অনুমতি নেই">
      <div className="flex flex-col gap-3 text-[15px] leading-relaxed">
        <p>
          আপনার অ্যাকাউন্ট আর 2FA ঠিক আছে, কিন্তু আপনাকে এখনো স্টাফ হিসেবে যোগ করা হয়নি (বা আপনার অ্যাকাউন্ট বন্ধ
          আছে)। সুপার অ্যাডমিনকে নিচের তথ্য দিন।
        </p>
        <dl className="rounded-lg bg-page p-3 text-sm">
          <dt className="text-muted">ইমেইল</dt>
          <dd className="mb-2 break-all">{user.email ?? "—"}</dd>
          <dt className="text-muted">User ID</dt>
          <dd className="break-all font-mono text-[13px]">{user.id}</dd>
        </dl>
        <form action={signOut}>
          <button type="submit" className={btn.secondary}>
            লগআউট
          </button>
        </form>
      </div>
    </AuthShell>
  );
}
