"use client";

import { useSyncExternalStore } from "react";
import { appLink, saveAppLink, savedAppLink } from "@/components/password-slips";
import { Field, inputClass } from "@/components/ui";
import { say } from "@/lib/say";

const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};

// Where the app is downloaded, as last written in this browser.
export function useAppLink(): { text: string; link: string | null } {
  const text = useSyncExternalStore(subscribe, savedAppLink, () => "");
  return { text, link: appLink(text) };
}

export function AppLinkField() {
  const { text, link } = useAppLink();
  return (
    <Field
      label={say("Link to download the app", "অ্যাপ নামানোর লিংক")}
      hint={
        text && !link
          ? say("This is not a full link. It must begin with https://", "পুরো লিংক হয়নি। https:// দিয়ে শুরু হতে হবে")
          : say("It becomes the QR on the slips and goes in the WhatsApp message. Kept in this browser.", "স্লিপে QR হয়ে বসবে, WhatsApp-এর লেখাতেও যাবে। এই ব্রাউজারে মনে থাকবে।")
      }
    >
      <input
        type="url"
        defaultValue={text}
        key={text === "" ? "empty" : "set"}
        maxLength={500}
        placeholder="https://"
        onBlur={(e) => {
          saveAppLink(e.target.value);
          for (const fn of listeners) fn();
        }}
        className={inputClass}
      />
    </Field>
  );
}
