// Sign-in and session safety: pieces shared by the server and the browser.

/** The authenticator code is fresh for risky changes for this long (the database allows five minutes). */
export const STEP_UP_FRESH_SECONDS = 4 * 60;

export const STEP_UP_MESSAGE = "নিরাপত্তার জন্য আবার অথেনটিকেটর কোড দিতে হবে। কোড দিয়ে আবার চাপুন।";

/** True when a database error says the change needs a fresh code. */
export function isStepUpError(message: string | null | undefined): boolean {
  return !!message && message.includes("step_up_required");
}

type Amr = { method?: unknown; timestamp?: unknown };

function amrTimes(claims: Record<string, unknown> | null | undefined, method?: string): number[] {
  const amr = claims?.amr;
  if (!Array.isArray(amr)) return [];
  return (amr as Amr[])
    .filter((a) => (method ? a?.method === method : true) && typeof a?.timestamp === "number")
    .map((a) => a.timestamp as number);
}

/** When the session last gave an authenticator code (unix seconds), or null. */
export function mfaTime(claims: Record<string, unknown> | null | undefined): number | null {
  const t = amrTimes(claims, "totp");
  return t.length ? Math.max(...t) : null;
}

/** When the session signed in (unix seconds), or null. */
export function authTime(claims: Record<string, unknown> | null | undefined): number | null {
  const t = amrTimes(claims);
  return t.length ? Math.min(...t) : null;
}

export function mfaIsFresh(claims: Record<string, unknown> | null | undefined, nowSeconds = Date.now() / 1000): boolean {
  const t = mfaTime(claims);
  return t !== null && nowSeconds - t < STEP_UP_FRESH_SECONDS;
}

/**
 * The visitor's address as the host reports it: x-real-ip, else the first x-forwarded-for.
 * Vercel sets both itself and overwrites what a visitor sends, so they can be trusted there.
 * Anywhere else the panel must sit behind a proxy that does the same (see admin/README.md).
 */
export function clientIp(get: (name: string) => string | null): string | null {
  const real = get("x-real-ip")?.trim();
  if (real) return real.slice(0, 64);
  const first = get("x-forwarded-for")?.split(",")[0]?.trim();
  return first ? first.slice(0, 64) : null;
}

/** Addresses in an env list (comma or space separated): exact addresses, or IPv4 a.b.c.d/n ranges. */
export function ipInList(ip: string | null, list: string | undefined): boolean {
  if (!ip || !list) return false;
  return list
    .split(/[\s,]+/)
    .filter(Boolean)
    .some((entry) => {
      const [base, bits] = entry.split("/");
      if (!bits || bits === "128" || (bits === "32" && !base.includes(":"))) return base.toLowerCase() === ip.toLowerCase();
      return ipv4InCidr(ip, entry);
    });
}

function ipv4ToInt(ip: string): number | null {
  const m = ip.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return null;
  const parts = m.slice(1).map(Number);
  if (parts.some((p) => p > 255)) return null;
  return ((parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0;
}

function ipv4InCidr(ip: string, cidr: string): boolean {
  const [base, bitsText] = cidr.split("/");
  const bits = Number(bitsText);
  const a = ipv4ToInt(ip);
  const b = ipv4ToInt(base);
  if (a === null || b === null || !Number.isInteger(bits) || bits < 0 || bits > 32) return false;
  const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
  return (a & mask) === (b & mask);
}

/** A short, readable name for a browser's user agent: "Chrome · Windows". */
export function deviceName(ua: string | null | undefined): string {
  if (!ua) return "অজানা";
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /OPR\/|Opera/.test(ua)
      ? "Opera"
      : /Firefox\//.test(ua)
        ? "Firefox"
        : /Chrome\//.test(ua)
          ? "Chrome"
          : /Safari\//.test(ua)
            ? "Safari"
            : "ব্রাউজার";
  const os = /Windows/.test(ua)
    ? "Windows"
    : /Android/.test(ua)
      ? "Android"
      : /iPhone|iPad|iOS/.test(ua)
        ? "iPhone/iPad"
        : /Mac OS X|Macintosh/.test(ua)
          ? "Mac"
          : /Linux/.test(ua)
            ? "Linux"
            : "";
  return os ? `${browser} · ${os}` : browser;
}

export const AUTH_EVENT_NAMES: Record<string, { label: string; tone: "ok" | "bad" | "warn" | "neutral" }> = {
  login_ok: { label: "পাসওয়ার্ড ঠিক", tone: "neutral" },
  login_failed: { label: "ভুল পাসওয়ার্ড", tone: "warn" },
  mfa_ok: { label: "সফল লগইন", tone: "ok" },
  mfa_failed: { label: "ভুল কোড", tone: "warn" },
  locked_out: { label: "সাময়িক তালা", tone: "bad" },
  ip_blocked: { label: "বাইরে থেকে আটকানো", tone: "bad" },
  idle_locked: { label: "অলস থাকায় লক", tone: "neutral" },
  unlocked: { label: "লক খোলা", tone: "ok" },
  unlock_failed: { label: "লক খুলতে ভুল কোড", tone: "warn" },
  session_expired: { label: "সেশনের মেয়াদ শেষ", tone: "neutral" },
  signed_out_all: { label: "সব ডিভাইস থেকে বের করা", tone: "bad" },
  step_up_ok: { label: "ঝুঁকির কাজে কোড", tone: "neutral" },
  step_up_failed: { label: "ঝুঁকির কাজে ভুল কোড", tone: "warn" },
};

/** Minutes to show in the idle-lock selects. */
export const IDLE_CHOICES = [5, 10, 15, 20, 30, 45, 60, 90, 120];
export const SESSION_HOUR_CHOICES = [4, 6, 8, 10, 12, 16, 24];
