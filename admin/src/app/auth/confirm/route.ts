import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { safeNext } from "@/lib/safe-next";
import { createClient } from "@/lib/supabase/server";

const OTP_TYPES: EmailOtpType[] = ["invite", "recovery", "email", "signup", "email_change", "magiclink"];

// The link in Supabase's emails (invite, password reset) lands here, from the email templates
// in admin/README.md: /auth/confirm?token_hash=...&type=invite (or recovery).
// `?code=` is accepted too, for a future flow that sends redirectTo with PKCE.
// Invites and resets continue to 2FA and then to choosing a password.
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const code = searchParams.get("code");
  const supabase = await createClient();

  let ok = false;
  if (tokenHash && type && OTP_TYPES.includes(type)) {
    const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
    ok = !error;
  } else if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    ok = !error;
  }

  const to = request.nextUrl.clone();
  to.search = "";
  if (!ok) {
    to.pathname = "/login";
    to.searchParams.set("error", "link");
    return NextResponse.redirect(to);
  }

  const next = safeNext(searchParams.get("next"), "/");
  const setPassword = type === "invite" || type === "recovery" || next === "/account/password";
  to.pathname = "/login/mfa";
  to.searchParams.set("next", setPassword ? "/account/password" : next);
  return NextResponse.redirect(to);
}
