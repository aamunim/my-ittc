import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth-shell";
import { Notice } from "@/components/ui";
import { getUser } from "@/lib/auth";
import { safeNext } from "@/lib/safe-next";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "লগইন" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const params = await searchParams;
  const next = safeNext(params.next);
  const user = await getUser();
  if (user) redirect(user.aal === "aal2" ? next : `/login/mfa?next=${encodeURIComponent(next)}`);
  return (
    <AuthShell title="লগইন">
      {params.error === "link" ? (
        <div className="mb-4">
          <Notice tone="warn">লিংকটি আর কাজ করছে না (মেয়াদ শেষ বা আগে ব্যবহার হয়েছে)। আবার চেষ্টা করুন।</Notice>
        </div>
      ) : null}
      <LoginForm next={next} />
    </AuthShell>
  );
}
