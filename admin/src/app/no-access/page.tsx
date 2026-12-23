import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { signOut } from "@/app/login/actions";
import { AuthShell } from "@/components/auth-shell";
import { btn } from "@/components/ui";
import { checkSession, getUser } from "@/lib/auth";
import { say } from "@/lib/say";

export function generateMetadata(): Metadata {
  return { title: say("No access", "অনুমতি নেই") };
}

// Signed in with 2FA, but not (or no longer) active staff.
export default async function NoAccessPage() {
  const user = await getUser();
  if (!user) redirect("/login");
  if (user.aal !== "aal2") redirect("/login/mfa");
  // The database's check (it also approves the session when the IP list is on).
  const session = await checkSession();
  if (session.state === "ok" || session.state === "locked") redirect("/");
  if (session.state === "expired" || session.state === "signed_out") redirect(`/auth/end?reason=${session.state}`);

  if (session.state === "not_approved")
    return (
      <AuthShell title={say("You cannot enter from here", "এখান থেকে ঢোকা যাচ্ছে না")}>
        <div className="flex flex-col gap-3 text-[15px] leading-relaxed">
          <p>
            {say("The panel opens only from the college's approved internet connections, and this session could not be approved. Try again from the office connection. If it happens to everyone, tell the super admin or developer (the server's secret key may not be set).", "প্যানেল শুধু প্রতিষ্ঠানের অনুমোদিত ইন্টারনেট সংযোগ থেকে খোলে, আর এই সেশনটি অনুমোদন করা যায়নি। অফিসের সংযোগ থেকে আবার চেষ্টা করুন। সবার বেলায় এমন হলে সুপার অ্যাডমিন বা ডেভেলপারকে জানান (সার্ভারের গোপন key বসানো আছে কিনা দেখতে হবে)।")}
          </p>
          <form action={signOut}>
            <button type="submit" className={btn.secondary}>
              {say("Sign out", "লগআউট")}
            </button>
          </form>
        </div>
      </AuthShell>
    );

  return (
    <AuthShell title={say("No access yet", "এখনো অনুমতি নেই")}>
      <div className="flex flex-col gap-3 text-[15px] leading-relaxed">
        <p>
          {say("Your account and 2FA are fine, but you have not been added as staff yet (or your account is turned off). Give the details below to the super admin.", "আপনার অ্যাকাউন্ট আর 2FA ঠিক আছে, কিন্তু আপনাকে এখনো স্টাফ হিসেবে যোগ করা হয়নি (বা আপনার অ্যাকাউন্ট বন্ধ আছে)। সুপার অ্যাডমিনকে নিচের তথ্য দিন।")}
        </p>
        <dl className="rounded-lg bg-page p-3 text-sm">
          <dt className="text-muted">{say("Email", "ইমেইল")}</dt>
          <dd className="mb-2 break-all">{user.email ?? "—"}</dd>
          <dt className="text-muted">User ID</dt>
          <dd className="break-all font-mono text-[13px]">{user.id}</dd>
        </dl>
        <form action={signOut}>
          <button type="submit" className={btn.secondary}>
            {say("Sign out", "লগআউট")}
          </button>
        </form>
      </div>
    </AuthShell>
  );
}
