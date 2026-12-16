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
      {user.mustChangePassword ? (
        <p role="status" className="mb-4 rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn">
          সুপার অ্যাডমিন আপনার জন্য একটা অস্থায়ী পাসওয়ার্ড বসিয়েছেন। কাজ শুরুর আগে নিজের নতুন পাসওয়ার্ড বসান।
        </p>
      ) : null}
      <PasswordForm />
    </AuthShell>
  );
}
