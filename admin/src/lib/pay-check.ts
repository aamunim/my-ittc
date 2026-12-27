import "server-only";
import { supabaseEnv } from "@/lib/env";

/**
 * Asks EPS, through its edge function, about the payments this pay link left open. True when any
 * was asked about (what is owed may have changed). Never holds the page back for long.
 */
export async function checkOpenPayments(token: string): Promise<boolean> {
  const { url, anonKey } = supabaseEnv();
  try {
    const res = await fetch(`${url}/functions/v1/eps-callback`, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: anonKey },
      body: JSON.stringify({ check: token }),
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    const body = (await res.json().catch(() => null)) as { checked?: unknown } | null;
    return body?.checked === true;
  } catch {
    return false;
  }
}
