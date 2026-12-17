import { NextResponse, type NextRequest } from "next/server";
import { getUser } from "@/lib/auth";
import { recordAuthEvent } from "@/lib/auth-events";
import { createClient } from "@/lib/supabase/server";

// The end of a session the database no longer accepts (too old, or signed out everywhere):
// sign this browser out and say why on the login page.
export async function GET(request: NextRequest) {
  const reason = request.nextUrl.searchParams.get("reason") === "signed_out" ? "signed_out" : "expired";
  const user = await getUser();
  if (user) {
    if (reason === "expired") await recordAuthEvent("session_expired", { userId: user.id, email: user.email });
    const supabase = await createClient();
    await supabase.auth.signOut({ scope: "local" });
  }
  const url = request.nextUrl.clone();
  url.pathname = "/login";
  url.search = `?reason=${reason}`;
  return NextResponse.redirect(url);
}
