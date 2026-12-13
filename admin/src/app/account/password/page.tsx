import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth-shell";
import { getUser } from "@/lib/auth";
import { PasswordForm } from "./password-form";

export const metadata: Metadata = { title: "পাসওয়ার্ড" };

export default async function PasswordPage() {
  const user = await getUser();
  if (!user) redirect("/login");
  if (user.aal !== "aal2") redirect("/login/mfa?next=/account/password");
  return (
    <AuthShell title="নতুন পাসওয়ার্ড">
      <p className="mb-4 text-sm text-muted">{user.email}</p>
      <PasswordForm />
    </AuthShell>
  );
}
