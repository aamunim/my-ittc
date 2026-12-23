import type { Metadata } from "next";
import { AuthShell } from "@/components/auth-shell";
import { say } from "@/lib/say";
import { ForgotForm } from "./forgot-form";

export function generateMetadata(): Metadata {
  return { title: say("Forgot your password", "পাসওয়ার্ড ভুলে গেছেন") };
}

export default function ForgotPasswordPage() {
  return (
    <AuthShell title={say("Forgot your password", "পাসওয়ার্ড ভুলে গেছেন")} subtitle={say("Give your email and we will send a link to change the password", "ইমেইল দিন, পাসওয়ার্ড বদলানোর লিংক পাঠানো হবে")}>
      <ForgotForm />
    </AuthShell>
  );
}
