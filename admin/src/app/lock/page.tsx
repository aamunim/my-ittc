import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth-shell";
import { btn } from "@/components/ui";
import { checkSession, getUser } from "@/lib/auth";
import { safeNext } from "@/lib/safe-next";
import { createClient } from "@/lib/supabase/server";
import { say } from "@/lib/say";
import { signOutFromLock } from "./actions";
import { UnlockForm } from "./unlock-form";

export function generateMetadata(): Metadata {
  return { title: say("Panel locked", "প্যানেল লক") };
}

export default async function LockPage({ searchParams }: PageProps<"/lock">) {
  const next = safeNext((await searchParams).next);
  const user = await getUser();
  if (!user) redirect("/login");
  if (user.aal !== "aal2") redirect(`/login/mfa?next=${encodeURIComponent(next)}`);

  const session = await checkSession();
  if (session.state === "ok") redirect(next);
  if (session.state === "not_staff") redirect("/no-access");
  if (session.state === "not_approved") redirect("/no-access?reason=ip");
  if (session.state === "expired" || session.state === "signed_out") redirect(`/auth/end?reason=${session.state}`);

  const supabase = await createClient();
  const { data: factors } = await supabase.auth.mfa.listFactors();
  const totp = factors?.totp[0];
  if (!totp) redirect("/login/mfa");

  return (
    <AuthShell title={say("The panel is locked", "প্যানেল লক হয়েছে")}>
      <UnlockForm factorId={totp.id} next={next} />
      <form action={signOutFromLock} className="mt-6 border-t border-line pt-4">
        <p className="mb-2 text-sm text-muted">{user.email}</p>
        <button type="submit" className={`${btn.link} text-sm`}>
          {say("Not you? Sign out", "আপনি নন? লগআউট")}
        </button>
      </form>
    </AuthShell>
  );
}
