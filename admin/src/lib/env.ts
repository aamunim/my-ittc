// Supabase settings. Both are public by design (the anon key only reaches what row level
// security allows). The service_role key is read only in lib/supabase/admin.ts, on the server.
export function supabaseEnv(): { url: string; anonKey: string } {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    throw new Error(
      "NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY must be set (see admin/README.md).",
    );
  }
  return { url, anonKey };
}

// The panel's public address (e.g. https://admin.ittc.edu.bd), printed in every receipt's QR so
// anyone can check the receipt from outside the office. Never taken from request headers in
// production: a counter PC on a local address would print QR codes nobody else can open.
export function publicSiteUrl(fallbackHost: string | null): string {
  const set = process.env.PUBLIC_SITE_URL?.trim().replace(/\/+$/, "");
  if (set) return set;
  if (process.env.NODE_ENV === "production") {
    throw new Error("PUBLIC_SITE_URL must be set (see admin/README.md).");
  }
  const host = (fallbackHost ?? "localhost:3000").split(",")[0].trim();
  return `${host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https"}://${host}`;
}
