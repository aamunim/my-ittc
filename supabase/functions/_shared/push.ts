// Wakes phones through Firebase Cloud Messaging. The message says only what to ask
// the API about: nobody's name or time goes through Google.
// Secret FIREBASE_SERVICE_ACCOUNT (Supabase -> Edge Functions -> Secrets): the service account's
// JSON file, whole. Without it nothing is sent, and the app asks every 15 minutes as before.
import type { Base } from "./sslcommerz.ts";
import { rpc } from "./sslcommerz.ts";

export type Account = { project: string; email: string; key: string };

export function readAccount(text: string | undefined): Account | null {
  try {
    const a = JSON.parse(text ?? "") as Record<string, unknown>;
    const { project_id: project, client_email: email, private_key: key } = a;
    if (typeof project !== "string" || !/^[a-z0-9-]{4,40}$/.test(project)) return null;
    if (typeof email !== "string" || typeof key !== "string" || !key.includes("PRIVATE KEY")) return null;
    return { project, email, key };
  } catch {
    return null;
  }
}

const url64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
const part = (o: unknown) => url64(new TextEncoder().encode(JSON.stringify(o)));

// The signed request for an access token (RFC 7523).
export async function assertion(a: Account, now: number): Promise<string> {
  const der = Uint8Array.from(atob(a.key.replace(/-----[A-Z ]+-----|\s/g, "")), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const text = `${part({ alg: "RS256", typ: "JWT" })}.${
    part({ iss: a.email, scope: "https://www.googleapis.com/auth/firebase.messaging", aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 })
  }`;
  return `${text}.${url64(new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(text))))}`;
}

const AT_ONCE = 50;

let held: { token: string; until: number } | null = null;

async function access(a: Account, get: typeof fetch): Promise<string | null> {
  const now = Math.floor(Date.now() / 1000);
  if (held && held.until > now + 60) return held.token;
  const res = await get("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: await assertion(a, now) }),
    signal: AbortSignal.timeout(10_000),
  });
  const got = await res.json().catch(() => null) as { access_token?: string; expires_in?: number } | null;
  if (!res.ok || !got?.access_token) {
    console.error("push token", res.status);
    return null;
  }
  held = { token: got.access_token, until: now + (got.expires_in ?? 3600) };
  return held.token;
}

// gone: phones the app is no longer on. ok: Firebase took it, or said that the phone is gone.
export async function push(a: Account, tokens: string[], about: string, get: typeof fetch = fetch): Promise<{ ok: boolean; sent: number; gone: string[] }> {
  const token = await access(a, get);
  if (!token) return { ok: false, sent: 0, gone: [] };
  const gone: string[] = [];
  let sent = 0;
  // News of the LMS can wait for a phone that is off; the office's is of this hour.
  const ttl = about === "learn" ? "21600s" : "900s";
  const wake = async (to: string) => {
    const res = await get(`https://fcm.googleapis.com/v1/projects/${a.project}/messages:send`, {
      method: "POST",
      headers: { "Authorization": `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ message: { token: to, data: { about }, android: { priority: "HIGH", ttl, collapse_key: about } } }),
      signal: AbortSignal.timeout(10_000),
    });
    const text = await res.text();
    if (res.ok) sent++;
    else if (res.status === 404 && text.includes("UNREGISTERED")) gone.push(to);
    else console.error("push", res.status);
  };
  // So many at a time; one that hangs does not hold up the others.
  for (let i = 0; i < tokens.length; i += AT_ONCE) {
    await Promise.all(tokens.slice(i, i + AT_ONCE).map((to) => wake(to).catch(() => console.error("push", "no answer"))));
  }
  return { ok: sent + gone.length === tokens.length, sent, gone };
}

// The phones the website names, as the app gave them to it: whoever has such an address may wake that phone, and learns nothing by it.
export function phonesOf(body: Record<string, unknown> | null): string[] | null {
  const all = body?.phones;
  if (!Array.isArray(all) || all.length === 0 || all.length > 400) return null;
  return [...new Set(all.filter((t): t is string => typeof t === "string" && /^[\w:.\/+=-]{60,1000}$/.test(t)))];
}

// Something was heard from the device: wakes the phones when there is news. Never throws.
export async function tellPhones(base: Base, seen: boolean, account = readAccount(Deno.env.get("FIREBASE_SERVICE_ACCOUNT"))): Promise<void> {
  if (!account) return;
  const wake = async (list: string, args: Record<string, unknown>, about: string) => {
    try {
      const { data } = await rpc<string[]>(base, list, args);
      if (!Array.isArray(data) || data.length === 0) return;
      const done = await push(account, data, about);
      await rpc(base, "attendance_push_done", { p_ok: done.ok, p_gone: done.gone });
    } catch (err) {
      console.error("push", err instanceof Error ? err.message : "error");
    }
  };
  // Who just went out, or came back late, is asked why.
  if (seen) await wake("attendance_outs_to_push", {}, "mine");
  await wake("attendance_to_push", { p_seen: seen }, "attendance");
}
