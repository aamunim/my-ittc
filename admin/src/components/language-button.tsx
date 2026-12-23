"use client";

import { LANGUAGE_COOKIE, inBangla, say } from "@/lib/say";

// Turns the whole panel into the other language: English until someone asks for Bangla. The
// choice stays in this browser for a year. The page is loaded again so that every part of it,
// made on the server or here, is in the new language.
export function LanguageButton({ className = "", role }: { className?: string; role?: "menuitem" }) {
  function turn() {
    document.cookie = `${LANGUAGE_COOKIE}=${inBangla() ? "en" : "bn"}; path=/; max-age=31536000; samesite=lax${location.protocol === "https:" ? "; secure" : ""}`;
    location.reload();
  }
  return (
    <button type="button" role={role} onClick={turn} lang={say("bn", "en")} title={say("বাংলায় দেখুন", "See it in English")} className={className}>
      {say("বাংলা", "English")}
    </button>
  );
}
