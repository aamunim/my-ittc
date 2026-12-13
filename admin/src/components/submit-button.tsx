"use client";

import { useFormStatus } from "react-dom";
import { btn } from "@/components/ui";

export function SubmitButton({
  children,
  pendingText = "অপেক্ষা করুন…",
  className = btn.primary,
  disabled = false,
}: {
  children: React.ReactNode;
  pendingText?: string;
  className?: string;
  disabled?: boolean;
}) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className={className} disabled={pending || disabled} aria-disabled={pending || disabled}>
      {pending ? pendingText : children}
    </button>
  );
}
