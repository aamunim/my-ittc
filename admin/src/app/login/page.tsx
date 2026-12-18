import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth-shell";
import { Notice } from "@/components/ui";
import { getUser } from "@/lib/auth";
import { safeNext } from "@/lib/safe-next";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "লগইন" };

// Why the panel sent someone back here.
const REASONS: Record<string, string> = {
  locked: "অনেকবার ভুল কোড দেওয়া হয়েছে। নিরাপত্তার জন্য লগআউট করা হয়েছে; ১৫ মিনিট পর আবার লগইন করুন।",
  expired: "সেশনের মেয়াদ শেষ হয়েছে। আবার লগইন করুন।",
  signed_out: "সুপার অ্যাডমিন আপনাকে সব ডিভাইস থেকে বের করেছেন। আবার লগইন করুন।",
};

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const params = await searchParams;
  const next = safeNext(params.next);
  const user = await getUser();
  if (user) redirect(user.aal === "aal2" ? next : `/login/mfa?next=${encodeURIComponent(next)}`);
  return (
    <AuthShell title="আবার স্বাগতম" subtitle="প্যানেলে ঢুকতে আপনার ইমেইল আর পাসওয়ার্ড দিন">
      {params.error === "link" ? (
        <div className="mb-4">
          <Notice tone="warn">লিংকটি আর কাজ করছে না (মেয়াদ শেষ বা আগে ব্যবহার হয়েছে)। আবার চেষ্টা করুন।</Notice>
        </div>
      ) : null}
      {typeof params.reason === "string" && REASONS[params.reason] ? (
        <div className="mb-4">
          <Notice tone="warn">{REASONS[params.reason]}</Notice>
        </div>
      ) : null}
      <LoginForm next={next} />
    </AuthShell>
  );
}
