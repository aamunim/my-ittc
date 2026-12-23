"use client";

import { useFormStatus } from "react-dom";
import { btn } from "@/components/ui";
import { say } from "@/lib/say";

export function SubmitButton({
  children,
  pendingText = say("Please wait…", "অপেক্ষা করুন…"),
  className = btn.primary,
  disabled = false,
  name,
  value,
}: {
  children: React.ReactNode;
  pendingText?: string;
  className?: string;
  disabled?: boolean;
  name?: string;
  value?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      name={name}
      value={value}
      className={className}
      disabled={pending || disabled}
      aria-disabled={pending || disabled}
    >
      {pending ? pendingText : children}
    </button>
  );
}
