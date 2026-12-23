"use client";

import { unstable_rethrow } from "next/navigation";
import { useActionState } from "react";
import { say } from "@/lib/say";

type FormState = { message?: string; values?: Record<string, string> } | undefined;

export const noAnswer = () =>
  say("The server did not answer, so we do not know whether it was done. Send the form again without changing it: if it was done, it will not be done twice.", "সার্ভারের উত্তর আসেনি, কাজটি হয়েছে কি না বোঝা যাচ্ছে না। ফর্ম না বদলে আবার জমা দিন: আগেরটা হয়ে থাকলে দুবার হবে না।");

// useActionState for forms that move money. If the answer is lost (network drop, timeout) the
// form stays as typed, with the same request id, so sending it again unchanged is the same
// request and is never done twice. Without this the page would fall to the error screen and a
// reload would make a new id.
export function useSafeAction<S extends FormState>(action: (prev: S, formData: FormData) => Promise<S>) {
  return useActionState<S, FormData>(async (prev: S, formData: FormData): Promise<S> => {
    try {
      return await action(prev, formData);
    } catch (error) {
      unstable_rethrow(error);
      const values: Record<string, string> = {};
      formData.forEach((v, k) => {
        if (typeof v === "string" && !k.startsWith("$")) values[k] = v;
      });
      return { values, message: noAnswer() } as S;
    }
  }, undefined as Awaited<S>);
}

// A random v4 UUID; crypto.randomUUID needs https, getRandomValues does not.
export function newRequestId(): string {
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
