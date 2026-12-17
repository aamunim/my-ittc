import { NextResponse, type NextRequest } from "next/server";
import { checkSession, getUser } from "@/lib/auth";
import { recordAuthEvent } from "@/lib/auth-events";
import { createClient } from "@/lib/supabase/server";

// The end of a session the database no longer accepts (too old, or signed out everywhere):
// sign this browser out and say why on the login page.
export async function GET(request: NextRequest) {
  const user = await getUser();
  let reason: "expired" | "signed_out" = "expired";
  if (user) {
    // Only a session the database refuses is ended here: a link cannot sign anyone out.
    const session = user.aal === "aal2" ? await checkSession() : null;
    if (session && session.state !== "expired" && session.state !== "signed_out") {
      const home = request.nextUrl.clone();
      home.pathname = "/";
      home.search = "";
      return NextResponse.redirect(home);
    }
    if (session?.state === "signed_out") reason = "signed_out";
    if (reason === "expired") await recordAuthEvent("session_expired", { userId: user.id, email: user.email });
    const supabase = await createClient();
    await supabase.auth.signOut({ scope: "local" });
  }
  const url = request.nextUrl.clone();
  url.pathname = "/login";
  url.search = `?reason=${reason}`;
  return NextResponse.redirect(url);
}
