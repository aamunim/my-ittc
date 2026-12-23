import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth-shell";
import { Notice } from "@/components/ui";
import { getUser } from "@/lib/auth";
import { safeNext } from "@/lib/safe-next";
import { say } from "@/lib/say";
import { LoginForm } from "./login-form";

export function generateMetadata(): Metadata {
  return { title: say("Sign-ins", "লগইন") };
}

// Why the panel sent someone back here.
const REASONS: Record<string, string> = {
  get locked() {
    return say("Too many wrong codes. For safety you have been signed out; sign in again after 15 minutes.", "অনেকবার ভুল কোড দেওয়া হয়েছে। নিরাপত্তার জন্য লগআউট করা হয়েছে; ১৫ মিনিট পর আবার লগইন করুন।");
  },
  get expired() {
    return say("Your session has ended. Please sign in again.", "সেশনের মেয়াদ শেষ হয়েছে। আবার লগইন করুন।");
  },
  get signed_out() {
    return say("The super admin has signed you out of all devices. Please sign in again.", "সুপার অ্যাডমিন আপনাকে সব ডিভাইস থেকে বের করেছেন। আবার লগইন করুন।");
  },
};

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const params = await searchParams;
  const next = safeNext(params.next);
  const user = await getUser();
  if (user) redirect(user.aal === "aal2" ? next : `/login/mfa?next=${encodeURIComponent(next)}`);
  return (
    <AuthShell title={say("Welcome back", "আবার স্বাগতম")} subtitle={say("Enter your email and password to open the panel", "প্যানেলে ঢুকতে আপনার ইমেইল আর পাসওয়ার্ড দিন")}>
      {params.error === "link" ? (
        <div className="mb-4">
          <Notice tone="warn">{say("The link no longer works (it is too old or has been used). Please try again.", "লিংকটি আর কাজ করছে না (মেয়াদ শেষ বা আগে ব্যবহার হয়েছে)। আবার চেষ্টা করুন।")}</Notice>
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
