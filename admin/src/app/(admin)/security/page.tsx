import Link from "next/link";
import { Badge, Card, EmptyState, PageHeader, Table, btn, inputClass } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { bnDateTime, bnNumber } from "@/lib/format";
import { CAN, ROLE_NAMES } from "@/lib/roles";
import { AUTH_EVENT_NAMES, deviceName } from "@/lib/security";
import { createClient } from "@/lib/supabase/server";
import { plural, say } from "@/lib/say";
import { loadStaff } from "../staff/load";
import { IntegrityCard, type IntegrityRun } from "./integrity";
import { SignOutButton } from "./sign-out-button";

export function generateMetadata() {
  return { title: say("Security", "নিরাপত্তা") };
}

type Overview = {
  failed_today: number;
  blocked_today: number;
  staff: { user_id: string; last_login: string | null; sessions: number; signed_out_at: string | null }[];
};

const FILTERS = {
  all: { get label() {
    return say("All", "সব");
  }, kinds: null },
  problems: { get label() {
    return say("Problems only", "শুধু সমস্যা");
  }, kinds: ["login_failed", "mfa_failed", "unlock_failed", "step_up_failed", "locked_out", "ip_blocked", "signed_out_all"] },
  logins: { get label() {
    return say("Sign-ins", "লগইন");
  }, kinds: ["mfa_ok", "login_failed", "mfa_failed", "locked_out"] },
} as const;
type Filter = keyof typeof FILTERS;

const DAY = 24 * 60 * 60 * 1000;
const olderThan = (at: string, ms: number) => Date.now() - Date.parse(at) > ms;

export default async function SecurityPage({ searchParams }: PageProps<"/security">) {
  const me = await requireRole(CAN.manageStaff);
  const sp = await searchParams;
  const filter: Filter = typeof sp.f === "string" && sp.f in FILTERS ? (sp.f as Filter) : "all";
  const who = typeof sp.who === "string" && /^[0-9a-f-]{36}$/i.test(sp.who) ? sp.who : null;

  const supabase = await createClient();
  let events = supabase.from("auth_events").select("id, at, user_id, email, kind, ip, user_agent, detail").order("at", { ascending: false }).limit(150);
  const kinds = FILTERS[filter].kinds;
  if (kinds) events = events.in("kind", [...kinds]);
  if (who) events = events.eq("user_id", who);
  const [overview, log, staff, settings, integrity] = await Promise.all([
    supabase.rpc("security_overview"),
    events,
    loadStaff(),
    supabase.from("app_settings").select("ip_lock_enabled, step_up_enabled, max_session_hours").single(),
    supabase.from("integrity_checks").select("run_at, run_by, ok, counts, problems").order("run_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  if (integrity.error) throw new Error(integrity.error.message);
  if (overview.error) throw new Error(overview.error.message);
  if (log.error) throw new Error(log.error.message);
  if (settings.error) throw new Error(settings.error.message);
  const o = overview.data as unknown as Overview;
  const byUser = new Map(o.staff.map((s) => [s.user_id, s]));
  const names = new Map(staff.rows.map((s) => [s.userId, s.fullName]));
  const active = staff.rows.filter((s) => s.active);
  const withMfa = active.filter((s) => s.mfa).length;
  const lastLogin = (id: string, fallback: string | null) => byUser.get(id)?.last_login ?? fallback;
  const quiet = active.filter((s) => {
    const t = lastLogin(s.userId, s.lastSignInAt);
    return !t || olderThan(t, 30 * DAY);
  });

  const href = (f: Filter, w: string | null = who) => `/security?${new URLSearchParams({ ...(f !== "all" ? { f } : {}), ...(w ? { who: w } : {}) }).toString()}`;

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title={say("Security", "নিরাপত্তা")} subtitle={say("Who signed in, when and from where, what went wrong, and who is signed in now.", "কে কখন কোথা থেকে ঢুকেছেন, কোথায় ভুল হয়েছে, আর কে এখন ঢুকে আছেন।")} />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card className="p-4">
          <b className={`block text-2xl ${staff.hasKey && withMfa < active.length ? "text-bad" : ""}`}>
            {staff.hasKey ? `${bnNumber(withMfa)}/${bnNumber(active.length)}` : "—"}
          </b>
          <span className="text-sm text-muted">{say("have 2FA on", "জনের 2FA চালু")}</span>
        </Card>
        <Card className="p-4">
          <b className={`block text-2xl ${o.failed_today > 0 ? "text-bad" : ""}`}>{bnNumber(o.failed_today)}</b>
          <span className="text-sm text-muted">{say("Wrong passwords or codes, today", "ভুল পাসওয়ার্ড বা কোড, আজ")}</span>
        </Card>
        <Card className="p-4">
          <b className="block text-2xl">{bnNumber(quiet.length)}</b>
          <span className="text-sm text-muted">{say("Not signed in for 30 days", "৩০ দিন ঢোকেননি")}</span>
        </Card>
        <Card className="p-4">
          <b className={`block text-2xl ${o.blocked_today > 0 ? "text-warn" : ""}`}>{settings.data.ip_lock_enabled ? bnNumber(o.blocked_today) : "—"}</b>
          <span className="text-sm text-muted">{settings.data.ip_lock_enabled ? say("Blocked from outside, today", "বাইরে থেকে আটকানো, আজ") : say("IP list is off", "IP তালিকা বন্ধ")}</span>
        </Card>
      </div>

      <p className="text-sm text-muted">
        {say(`${settings.data.ip_lock_enabled ? "The IP list is on. " : "The IP list is off: the sign-in page opens from anywhere. "}${settings.data.step_up_enabled ? "Risky actions ask for a code again. " : "Risky actions do not ask for a code again. "}A session lasts at most ${bnNumber(settings.data.max_session_hours)} ${plural(bnNumber(settings.data.max_session_hours), "hour", "hours")}. `, `${settings.data.ip_lock_enabled ? "IP তালিকা চালু। " : "IP তালিকা বন্ধ: যেকোনো জায়গা থেকে লগইন পাতা খোলে। "}${settings.data.step_up_enabled ? "ঝুঁকির কাজে আবার কোড চায়। " : "ঝুঁকির কাজে আবার কোড চাওয়া বন্ধ। "}সেশন সর্বোচ্চ ${bnNumber(settings.data.max_session_hours)} ঘণ্টা। `)}
        <Link href="/settings?section=security" className={btn.link}>
          {say("Change the rules", "নিয়ম বদলান")}
        </Link>
      </p>

      <IntegrityCard run={integrity.data as IntegrityRun | null} names={names} />

      <section className="flex flex-col gap-2">
        <h2 className="text-base font-semibold">{say("Staff", "স্টাফ")}</h2>
        <Table>
          <thead>
            <tr>
              <th>{say("Name", "নাম")}</th>
              <th>2FA</th>
              <th>{say("Last sign-in", "শেষ লগইন")}</th>
              <th>{say("Signed in now", "এখন ঢুকে আছেন")}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {active.map((s) => {
              const ov = byUser.get(s.userId);
              const t = lastLogin(s.userId, s.lastSignInAt);
              return (
                <tr key={s.userId}>
                  <td>
                    <Link href={href(filter, s.userId)} className="font-medium hover:underline">
                      {s.fullName}
                    </Link>
                    <span className="block text-[12px] text-muted">{ROLE_NAMES[s.role]}</span>
                  </td>
                  <td>{s.mfa === null ? "—" : s.mfa ? <Badge tone="ok">{say("On", "চালু")}</Badge> : <Badge tone="bad">{say("Off", "বন্ধ")}</Badge>}</td>
                  <td className="whitespace-nowrap">
                    {t ? bnDateTime(t) : say("Never", "কখনো না")}
                    {quiet.some((q) => q.userId === s.userId) ? <span className="block text-[12px] text-warn">{say("More than 30 days", "৩০ দিনের বেশি")}</span> : null}
                  </td>
                  <td>{ov?.sessions ? say(`In ${bnNumber(ov.sessions)} ${plural(bnNumber(ov.sessions), "place", "places")}`, `${bnNumber(ov.sessions)}টি জায়গায়`) : "—"}</td>
                  <td>
                    <SignOutButton userId={s.userId} name={s.fullName} self={s.userId === me.id} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </Table>
        <p className="text-[13px] text-muted">{say("To keep someone out completely, turn off their access on the Staff page; that also signs them out of all devices at once.", "কাউকে একেবারে আটকাতে স্টাফ পাতা থেকে তাঁর প্রবেশ বন্ধ করুন; তাতেও সব ডিভাইস থেকে সাথে সাথে বের হয়ে যান।")}</p>
      </section>

      <section className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold">
            {say(`History of sign-ins${who ? ` · ${names.get(who) ?? ""}` : ""}`, `লগইনের ইতিহাস${who ? ` · ${names.get(who) ?? ""}` : ""}`)}
          </h2>
          <nav className="flex flex-wrap gap-1.5 text-sm" aria-label={say("Filter", "ছাঁকুন")}>
            {(Object.keys(FILTERS) as Filter[]).map((f) => (
              <Link
                key={f}
                href={href(f)}
                aria-current={f === filter ? "page" : undefined}
                className={`rounded-full border px-3 py-1 ${f === filter ? "border-accent bg-accent-soft text-accent" : "border-line hover:border-accent"}`}
              >
                {FILTERS[f].label}
              </Link>
            ))}
            {who ? (
              <Link href={href(filter, null)} className={`${inputClass} h-auto! w-auto! rounded-full px-3 py-1`}>
                {say("Everyone ✕", "সবাই ✕")}
              </Link>
            ) : null}
          </nav>
        </div>
        {(log.data ?? []).length === 0 ? (
          <EmptyState art="done" title={say("Nothing here", "কিছু নেই")}>
            {say("Nothing fits this filter.", "এই ছাঁকনিতে কোনো ঘটনা নেই।")}
          </EmptyState>
        ) : (
          <Table>
            <thead>
              <tr>
                <th>{say("Time", "সময়")}</th>
                <th>{say("Who", "কে")}</th>
                <th>{say("What happened", "কী হলো")}</th>
                <th>{say("From where", "কোথা থেকে")}</th>
                <th>{say("Device", "ডিভাইস")}</th>
              </tr>
            </thead>
            <tbody>
              {(log.data ?? []).map((e) => {
                const kind = AUTH_EVENT_NAMES[e.kind] ?? { label: e.kind, tone: "neutral" as const };
                return (
                  <tr key={e.id}>
                    <td className="whitespace-nowrap">{bnDateTime(e.at)}</td>
                    <td>{(e.user_id && names.get(e.user_id)) || e.email || "—"}</td>
                    <td>
                      <Badge tone={kind.tone}>{kind.label}</Badge>
                      {e.kind === "ip_blocked" && e.detail ? <span className="block text-[12px] text-muted">{e.detail}</span> : null}
                    </td>
                    <td className="font-mono text-[13px]">{e.ip ?? "—"}</td>
                    <td>{e.user_agent ? deviceName(e.user_agent) : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        )}
        <p className="text-[13px] text-muted">{say("The latest 150 are shown.", "সর্বশেষ ১৫০টি দেখানো হচ্ছে।")}</p>
      </section>
    </div>
  );
}
