import { createServerClient } from "@supabase/ssr";
import { isAuthRetryableFetchError } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { supabaseEnv } from "@/lib/env";
import { clientIp, ipInList } from "@/lib/security";
import { say } from "@/lib/say";

// Pages anyone may open without signing in.
const PUBLIC_PATHS = [
  "/login",
  "/forgot-password",
  "/auth/confirm",
  "/verify",
  "/pay",
  "/c",
  "/e",
];
// Of those, the pages for students and the public: open from anywhere, even with the IP list on.
const OPEN_EVERYWHERE = ["/verify", "/pay", "/c", "/e"];

function under(pathname: string, list: string[]): boolean {
  return list.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

function isPublic(pathname: string): boolean {
  return under(pathname, PUBLIC_PATHS);
}

// ---------------------------------------------------------------------------
// The IP list: with it on, the panel (login page included) opens only from listed places.
// Addresses in EMERGENCY_ALLOWED_IPS (set on Vercel, not in the panel) always get in.
// The server asks the database with the service role (never sent to the browser). Answers are
// kept a minute; while the list is off nobody is asked about, and if the database cannot be
// reached while the list is known to be off, the panel stays open.
// ---------------------------------------------------------------------------
const gateCache = new Map<string, { ok: boolean; until: number }>();
let listOffUntil = 0; // the list was off when last asked: no need to ask until then
let listOffSeen = 0; // when the list was last seen off

async function ipAllowed(
  ip: string | null,
  path: string,
): Promise<boolean | null> {
  if (ipInList(ip, process.env.EMERGENCY_ALLOWED_IPS)) return true;
  const now = Date.now();
  if (listOffUntil > now) return true;
  const key = ip ?? "unknown";
  const hit = gateCache.get(key);
  if (hit && hit.until > now) return hit.ok;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!serviceKey) return true; // the settings page will not switch the list on without it
  const { url } = supabaseEnv();
  try {
    const res = await fetch(`${url}/rest/v1/rpc/ip_gate`, {
      method: "POST",
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ p_ip: ip, p_path: path.slice(0, 200) }),
      cache: "no-store",
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) throw new Error(`ip_gate ${res.status}`);
    const answer = await res.json();
    if (answer === "open") {
      listOffUntil = now + 60_000;
      listOffSeen = now;
      gateCache.clear();
      return true;
    }
    const ok = answer === "allowed";
    if (gateCache.size > 5000) gateCache.clear();
    gateCache.set(key, { ok, until: now + (ok ? 60_000 : 15_000) });
    return ok;
  } catch (e) {
    console.error("IP check failed:", e instanceof Error ? e.message : e);
    if (hit) return hit.ok;
    // The list was off a little while ago: keep the panel open rather than shut everyone out.
    if (now - listOffSeen < 10 * 60_000) return true;
    return null;
  }
}

function gatePage(why: "place" | "unsure" | "auth"): NextResponse {
  const [title, body] =
    why === "auth"
      ? [
          say("Your sign-in cannot be checked right now", "আপনার লগইন এখন যাচাই করা যাচ্ছে না"),
          say("You are still signed in. Please open the page again in a moment.", "আপনার লগইন ঠিক আছে। একটু পরে পাতাটি আবার খুলুন।"),
        ]
      : why === "place"
      ? [
          say("The panel cannot be opened from here", "এখান থেকে প্যানেল খোলা যায় না"),
          say("For safety the admin panel opens only from the college's approved internet connections. Please ask the super admin if you need it.", "নিরাপত্তার জন্য অ্যাডমিন প্যানেল শুধু প্রতিষ্ঠানের অনুমোদিত ইন্টারনেট সংযোগ থেকে খোলে। দরকার হলে সুপার অ্যাডমিনের সাথে যোগাযোগ করুন।"),
        ]
      : [
          say("This cannot be checked right now", "এখন যাচাই করা যাচ্ছে না"),
          say("We could not check where you are opening the panel from. Please open the page again in a moment.", "কোথা থেকে খোলা হচ্ছে তা এই মুহূর্তে যাচাই করা যায়নি। একটু পরে পাতাটি আবার খুলুন।"),
        ];
  const html = `<!doctype html><html lang="bn"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title></head><body style="font-family:system-ui,sans-serif;background:#f5f7f9;color:#13202b;display:grid;place-items:center;min-height:100vh;margin:0;padding:16px"><main style="max-width:420px;background:#fff;border:1px solid #e2e8ee;border-radius:16px;padding:24px"><h1 style="font-size:20px;margin:0 0 8px">${title}</h1><p style="margin:0;line-height:1.6;color:#4a5a68">${body}</p></main></body></html>`;
  return new NextResponse(html, {
    status: why === "place" ? 403 : 503,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

// ---------------------------------------------------------------------------
// Content Security Policy: only the panel's own scripts run (each page gets a fresh nonce that
// Next puts on its scripts); data goes only to the panel and Supabase.
// ---------------------------------------------------------------------------
function contentSecurityPolicy(nonce: string): string {
  const { url } = supabaseEnv();
  const supabase = new URL(url);
  const dev = process.env.NODE_ENV !== "production";
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob: ${supabase.origin}`,
    "font-src 'self' data:",
    `connect-src 'self' ${supabase.origin} wss://${supabase.host}${dev ? " ws:" : ""}`,
    "media-src 'self' blob:",
    "worker-src 'self' blob:",
    "frame-src 'none'",
    "frame-ancestors 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join("; ");
}

// Keeps the Supabase session cookie fresh on every request and sends signed-out visitors to
// the login page. Staff role and 2FA are checked again in the pages themselves
// (src/lib/auth.ts); this is only the first gate.
export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  if (!under(pathname, OPEN_EVERYWHERE)) {
    const allowed = await ipAllowed(
      clientIp((n) => request.headers.get(n)),
      pathname,
    );
    if (allowed === false) return gatePage("place");
    if (allowed === null) return gatePage("unsure");
  }

  // The page asked for, so the lock screen can come back to it.
  request.headers.set("x-ittc-path", `${pathname}${search}`.slice(0, 500));
  const nonce = btoa(crypto.randomUUID());
  const csp = contentSecurityPolicy(nonce);
  request.headers.set("x-nonce", nonce);
  request.headers.set("Content-Security-Policy", csp);
  let response = NextResponse.next({ request });
  const { url, anonKey } = supabaseEnv();

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        for (const { name, value } of cookiesToSet)
          request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options);
        }
      },
    },
  });

  // Verifies the token and refreshes it when it is about to expire. Nothing may run between
  // creating the client and this call.
  const { data, error } = await supabase.auth.getClaims();
  const signedIn = Boolean(data?.claims?.sub);

  // Supabase Auth could not be asked just now. The session is still good: not to the login page.
  if (!signedIn && isAuthRetryableFetchError(error) && !isPublic(pathname)) return gatePage("auth");

  if (!signedIn && !isPublic(pathname)) {
    const login = request.nextUrl.clone();
    login.pathname = "/login";
    login.search = "";
    if (pathname !== "/")
      login.searchParams.set("next", `${pathname}${search}`);
    const redirect = NextResponse.redirect(login);
    for (const cookie of response.cookies.getAll())
      redirect.cookies.set(cookie);
    return redirect;
  }

  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("Content-Security-Policy", csp);
  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|woff2?|ttf)$).*)",
  ],
};
