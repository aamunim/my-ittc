import type { Metadata } from "next";
import { AuthShell } from "@/components/auth-shell";
import { ForgotForm } from "./forgot-form";

export const metadata: Metadata = { title: "পাসওয়ার্ড ভুলে গেছেন" };

export default function ForgotPasswordPage() {
  return (
    <AuthShell title="পাসওয়ার্ড ভুলে গেছেন" subtitle="ইমেইল দিন, পাসওয়ার্ড বদলানোর লিংক পাঠানো হবে">
      <ForgotForm />
    </AuthShell>
  );
}
