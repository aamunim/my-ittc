import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { signOut } from "@/app/login/actions";
import { AuthShell } from "@/components/auth-shell";
import { btn } from "@/components/ui";
import { getUser } from "@/lib/auth";
import { safeNext } from "@/lib/safe-next";
import { createClient } from "@/lib/supabase/server";
import { say } from "@/lib/say";
import { EnrollForm, VerifyForm } from "./mfa-forms";

export function generateMetadata(): Metadata {
  return { title: say("Two-step sign-in", "দুই ধাপের লগইন") };
}

export default async function MfaPage({ searchParams }: PageProps<"/login/mfa">) {
  const next = safeNext((await searchParams).next);
  const user = await getUser();
  if (!user) redirect("/login");
  if (user.aal === "aal2") redirect(next);

  const supabase = await createClient();
  const { data: factors } = await supabase.auth.mfa.listFactors();
  const totp = factors?.totp[0];

  return (
    <AuthShell title={totp ? say("Enter the code", "কোড দিন") : say("Set up 2FA", "2FA সেট করুন")}>
      {totp ? <VerifyForm factorId={totp.id} next={next} /> : <EnrollForm next={next} />}
      <form action={signOut} className="mt-6 border-t border-line pt-4">
        <p className="mb-2 text-sm text-muted">{user.email}</p>
        <button type="submit" className={`${btn.link} text-sm`}>
          {say("Sign in with another account", "অন্য অ্যাকাউন্টে লগইন")}
        </button>
      </form>
    </AuthShell>
  );
}
