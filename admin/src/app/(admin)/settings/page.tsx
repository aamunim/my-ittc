import { requestInfo } from "@/lib/auth-events";
import { ipInList } from "@/lib/security";
import { shortTime } from "@/lib/money-safety";
import { IpListForm, MoneyLimitsForm, SessionSettingsForm } from "./security-form";
import type { Metadata } from "next";
import Link from "next/link";
import { loadStaff } from "@/app/(admin)/staff/load";
import { Badge, Card, PageHeader, btn } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { bnDateTime, bnNumber, todayDhaka } from "@/lib/format";
import { getInstitution } from "@/lib/institution-load";
import { CAN } from "@/lib/roles";
import {
  SETTING_SECTIONS,
  type SettingSection,
  isSettingSection,
  sectionReady,
  setupChecklist,
} from "@/lib/settings-status";
import { createClient } from "@/lib/supabase/server";
import { supabaseEnv } from "@/lib/env";
import { type GatewayStatus, GatewayForm } from "./gateway-form";
import { GeneralForm } from "./general-form";
import { AppLoginForm } from "./app-form";
import { HelplineSettings } from "./helpline-form";
import { SeriesForm } from "./series-form";
import { type SeriesRow, type SeriesYear, groupSeries, nextReceiptNo, seriesLabel } from "@/lib/receipt-series";
import { InstitutionForm } from "./institution-form";
import { markSmtp } from "./email-actions";
import { SmsSettingsForm } from "./sms-form";
import { SubmitButton } from "@/components/submit-button";

export const metadata: Metadata = { title: "সেটিং" };

const ICONS: Record<SettingSection, string> = {
  institution: "M3 21h18M5 21V8l7-5 7 5v13M9 21v-6h6v6",
  receipt: "M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6",
  gateway: "M3 6h18v12H3zM3 10h18M7 15h3",
  sms: "M4 5h16v11H8l-4 4zM8 9h8M8 12h5",
  email: "M3 6h18v12H3zM3 7l9 6 9-6",
  security: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z",
  app: "M7 2h10v20H7zM11 18h2",
};

function StatusBadge({ ready }: { ready: boolean }) {
  return (
    <Badge tone={ready ? "ok" : "warn"}>
      {ready ? "✓ ঠিক আছে" : "সেট করা হয়নি"}
    </Badge>
  );
}

function Check({ done }: { done: boolean }) {
  return (
    <span
      aria-hidden
      className={`grid size-5 shrink-0 place-items-center rounded-full text-[11px] ${done ? "bg-ok text-white" : "border-2 border-line"}`}
    >
      {done ? "✓" : null}
    </span>
  );
}

export default async function SettingsPage({
  searchParams,
}: PageProps<"/settings">) {
  await requireRole(CAN.manageSettings);
  const sp = await searchParams;
  const section: SettingSection = isSettingSection(sp.section)
    ? sp.section
    : "institution";
  const supabase = await createClient();
  const [
    institution,
    gateway,
    general,
    templates,
    courses,
    plans,
    card,
    staff,
    sms,
    smsStatus,
    sec,
    ips,
    here,
    seriesRows,
    seriesYears,
    appLogin,
    appOverview,
    helplines,
  ] = await Promise.all([
    getInstitution(),
    supabase.rpc("gateway_settings_status"),
    supabase
      .from("app_settings")
      .select(
        "discount_approval_threshold, partial_payment_enabled, gateway_charge_payer, gateway_charge_percent",
      )
      .single(),
    supabase
      .from("receipt_templates")
      .select("id", { count: "exact", head: true })
      .eq("is_default", true)
      .eq("active", true),
    supabase
      .from("courses")
      .select("id", { count: "exact", head: true })
      .eq("active", true),
    supabase
      .from("fee_plans")
      .select("id", { count: "exact", head: true })
      .eq("active", true)
      .is("student_id", null),
    supabase.from("id_card_design").select("updated_by").maybeSingle(),
    loadStaff(),
    supabase
      .from("app_settings")
      .select(
        "sms_enabled, sms_url_template, sms_method, sms_sender_id, sms_success_match, sms_country_code, sms_template, sms_updated_at, smtp_confirmed_at, smtp_confirmed_by",
      )
      .single(),
    supabase.rpc("sms_settings_status"),
    supabase
      .from("app_settings")
      .select(
        "idle_lock_cashier_min, idle_lock_other_min, max_session_hours, step_up_enabled, ip_lock_enabled, daily_refund_approve_limit, daily_cancel_approve_limit, large_discount_alert, office_start, office_end",
      )
      .single(),
    supabase
      .from("ip_allowlist")
      .select("id, cidr, label, created_by")
      .order("created_at"),
    requestInfo(),
    supabase
      .from("receipt_series")
      .select("id, prefix, yearly_reset, start_no, start_year, note, started_at, started_by, closed_at, closed_by"),
    supabase.rpc("receipt_series_overview"),
    supabase.from("app_settings").select("app_password_login, app_otp_with_password").single(),
    supabase.rpc("app_login_overview"),
    supabase.from("app_helplines").select("id, title, name, phone, sort_order, active").order("sort_order").order("title"),
  ]);
  for (const r of [
    gateway,
    general,
    templates,
    courses,
    plans,
    card,
    sms,
    smsStatus,
    sec,
    ips,
    seriesRows,
    seriesYears,
    appLogin,
    appOverview,
    helplines,
  ])
    if (r.error) throw new Error(r.error.message);
  const security = sec.data!;
  const thisYear = Number(todayDhaka().slice(0, 4));
  const allSeries = groupSeries(
    (seriesRows.data ?? []) as SeriesRow[],
    (seriesYears.data ?? []) as SeriesYear[],
  );
  const openSeries = allSeries.find((x) => !x.closed_at) ?? null;
  const closedSeries = allSeries.filter((x) => x.closed_at);
  const staffName = new Map(staff.rows.map((s) => [s.userId, s.fullName]));
  const allowed = (ips.data ?? []).map((r) => ({
    id: r.id,
    cidr: r.cidr,
    label: r.label,
    createdBy: staffName.get(r.created_by) ?? null,
  }));
  const currentListed = ipInList(here.ip, allowed.map((a) => a.cidr).join(","));
  const m = sms.data!;
  const status = gateway.data as GatewayStatus;
  const g = general.data!;

  const active = staff.rows.filter((s) => s.active);
  const app = appLogin.data!;
  const appCounts = (appOverview.data ?? {}) as { with_password?: number; changed?: number };
  const input = {
    institution,
    gateway: status,
    sms: { enabled: m.sms_enabled },
    smtpConfirmedAt: m.smtp_confirmed_at,
    hasDefaultTemplate: (templates.count ?? 0) > 0,
    courses: courses.count ?? 0,
    activePlans: plans.count ?? 0,
    idCardDesigned: Boolean(card.data?.updated_by),
    hasKey: staff.hasKey,
    staff2fa: staff.hasKey
      ? { active: active.length, withMfa: active.filter((s) => s.mfa).length }
      : null,
    app: { passwordOn: app.app_password_login, withPassword: appCounts.with_password ?? 0 },
  };
  const ready = sectionReady(input);
  const list = setupChecklist(input);
  const done = list.filter((i) => i.done).length;

  return (
    // Every settings change needs a fresh authenticator code (the database checks it too).
    <div data-step-up className="contents">
      <PageHeader title="সেটিং" subtitle="শুধু সুপার অ্যাডমিন এই পাতা দেখেন।" />

      {done < list.length ? (
        <Card className="flex flex-col gap-3 p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-semibold">শুরু করার তালিকা</h2>
            <span className="text-sm text-muted">
              {bnNumber(done)} / {bnNumber(list.length)} হয়েছে
            </span>
          </div>
          <span
            className="block h-2 overflow-hidden rounded-full bg-line"
            role="img"
            aria-label={`${bnNumber(done)} / ${bnNumber(list.length)}`}
          >
            <i
              className="block h-full rounded-full bg-ok"
              style={{ width: `${(done / list.length) * 100}%` }}
            />
          </span>
          <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {[...list]
              .sort((a, b) => Number(a.done) - Number(b.done))
              .map((i) => (
                <li key={i.key}>
                  <Link
                    href={i.href}
                    className={`flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-sm ${i.done ? "border-line text-muted" : "border-warn-line bg-warn-soft/40 hover:bg-warn-soft"}`}
                  >
                    <Check done={i.done} />
                    <span
                      className={`flex-1 ${i.done ? "line-through decoration-1" : "font-medium"}`}
                    >
                      {i.label}
                    </span>
                    {i.done ? null : (
                      <span className="text-accent">সেট করুন →</span>
                    )}
                  </Link>
                </li>
              ))}
          </ul>
        </Card>
      ) : (
        <Card className="flex items-center gap-2 p-4 text-sm">
          <Check done /> সব প্রস্তুত — শুরু করার তালিকার সব কাজ হয়ে গেছে।
        </Card>
      )}

      <div className="grid gap-4 lg:grid-cols-[220px_minmax(0,1fr)]">
        <nav
          aria-label="সেটিংয়ের বিভাগ"
          className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 lg:sticky lg:top-4 lg:mx-0 lg:flex-col lg:self-start lg:overflow-visible lg:px-0"
        >
          {(Object.keys(SETTING_SECTIONS) as SettingSection[]).map((k) => {
            const on = k === section;
            return (
              <Link
                key={k}
                href={`/settings?section=${k}`}
                aria-current={on ? "page" : undefined}
                className={`flex shrink-0 items-center gap-2.5 rounded-xl border px-3 py-2.5 text-sm whitespace-nowrap ${on ? "border-accent bg-accent-soft font-semibold text-accent" : "border-line bg-card hover:bg-page"}`}
              >
                <svg
                  viewBox="0 0 24 24"
                  className="size-4.5 shrink-0"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden
                >
                  <path d={ICONS[k]} />
                </svg>
                <span className="flex-1">{SETTING_SECTIONS[k]}</span>
                <span
                  className={`size-2 rounded-full ${ready[k] ? "bg-ok" : "bg-[#e3843a]"}`}
                  aria-label={ready[k] ? "ঠিক আছে" : "সেট করা হয়নি"}
                />
              </Link>
            );
          })}
        </nav>

        <section className="flex min-w-0 flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-semibold">
              {SETTING_SECTIONS[section]}
            </h2>
            <StatusBadge ready={ready[section]} />
          </div>

          {section === "institution" ? (
            <>
              <p className="text-sm text-muted">
                এই নাম, ঠিকানা আর লোগো প্রতিটি রসিদের মাথায় আর রসিদ যাচাইয়ের
                পাতায় দেখাবে, পুরোনো রসিদেও।
              </p>
              <Card className="p-5">
                <InstitutionForm initial={institution} />
              </Card>
            </>
          ) : null}

          {section === "receipt" ? (
            <>
              <Card className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
                <span>
                  {input.hasDefaultTemplate
                    ? "রসিদের মূল নকশা বসানো আছে।"
                    : "রসিদের কোনো মূল (ডিফল্ট) নকশা নেই — রসিদ সাধারণ নকশায় ছাপা হবে।"}
                </span>
                <Link href="/receipt-designer" className={btn.secondary}>
                  রিসিট ডিজাইনার খুলুন
                </Link>
              </Card>
              <Card className="p-5">
                <GeneralForm
                  initial={{
                    discount_approval_threshold: Number(
                      g.discount_approval_threshold,
                    ),
                    partial_payment_enabled: g.partial_payment_enabled,
                  }}
                />
              </Card>
              <Card className="flex flex-col gap-4 p-5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h2 className="text-[16.5px] font-bold">রসিদ নম্বর</h2>
                    <p className="text-[13.5px] text-muted">
                      নম্বর শুধু সামনে যায়: কোনো নম্বর বাদ পড়ে না, দুবারও আসে না। নতুন শুরুর নম্বর দিতে নতুন সিরিজ চালু করুন।
                    </p>
                  </div>
                  <Link href="/receipts/register" className={btn.secondary}>
                    রসিদ রেজিস্টার
                  </Link>
                </div>
                {openSeries ? (
                  <div className="rounded-xl border border-ok-line bg-ok-soft p-3 text-sm">
                    <Badge tone="ok">চালু</Badge>{" "}
                    <b>{seriesLabel(openSeries.prefix, openSeries.yearly_reset)}</b> · শুরু{" "}
                    <span className="font-mono">{bnNumber(openSeries.start_no)}</span> · পরের নম্বর{" "}
                    <b className="font-mono">{nextReceiptNo(openSeries, thisYear)}</b>
                    {openSeries.note ? <span className="block text-[13px] text-muted">{openSeries.note}</span> : null}
                  </div>
                ) : null}
                <SeriesForm year={thisYear} next={openSeries ? nextReceiptNo(openSeries, thisYear) : "—"} />
                {closedSeries.length > 0 ? (
                  <div>
                    <h3 className="mb-1.5 text-[14.5px] font-bold">আগের সিরিজ (বন্ধ)</h3>
                    <ul className="flex flex-col divide-y divide-line rounded-xl border border-line text-[13.5px]">
                      {closedSeries.map((x) => (
                        <li key={x.id} className="flex flex-wrap items-center justify-between gap-2 p-2.5">
                          <span>
                            <b>{seriesLabel(x.prefix, x.yearly_reset)}</b>
                            <span className="block text-[12.5px] text-muted">
                              {x.years.length
                                ? x.years.map((y) => `${y.first_text} – ${y.last_text}`).join(" · ")
                                : "কোনো রসিদ হয়নি"}
                            </span>
                          </span>
                          <span className="text-[12.5px] text-muted">
                            বন্ধ {bnDateTime(x.closed_at!)}
                            {x.closed_by && staffName.get(x.closed_by) ? ` · ${staffName.get(x.closed_by)}` : ""}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </Card>
            </>
          ) : null}

          {section === "gateway" ? (
            <>
              <p className="text-sm text-muted">
                SSLCommerz বা Moneybag: যেটা দিয়ে টাকা নেবেন সেটা বাছুন, আর
                তাদের পোর্টাল থেকে পাওয়া তথ্য এখানে দিন। প্রথমে sandbox-এ
                পরীক্ষা করে নিন।
              </p>
              <Card className="p-5">
                <GatewayForm
                  status={status}
                  callbackUrl={`${supabaseEnv().url.replace(/\/+$/, "")}/functions/v1/moneybag-callback`}
                  charge={{
                    payer: g.gateway_charge_payer,
                    percent: Number(g.gateway_charge_percent),
                  }}
                />
              </Card>
            </>
          ) : null}

          {section === "app" ? (
            <>
              <p className="text-sm text-muted">
                ছাত্ররা MY ITTC অ্যাপে কীভাবে লগইন করবে। শুরুতে শুধু SMS কোড চালু থাকে: ছাত্র নিজের মোবাইল নম্বর দেয়, SMS-এ কোড আসে।
                রোল নম্বর আর পাসওয়ার্ড চালু করার আগে ছাত্রদের পাসওয়ার্ড দিয়ে রাখুন: ছাত্রের পাতা → কার্ড → অ্যাপ লগইন, বা পুরো ব্যাচের জন্য
                কোর্স → ব্যাচের পাতা → অ্যাপের পাসওয়ার্ড।
              </p>
              <Card className="flex flex-wrap gap-x-6 gap-y-1 p-4 text-sm">
                <span>
                  পাসওয়ার্ড দেওয়া আছে: <b>{bnNumber(appCounts.with_password ?? 0)}</b> জন
                </span>
                <span>
                  নিজের পাসওয়ার্ড বানিয়েছে: <b>{bnNumber(appCounts.changed ?? 0)}</b> জন
                </span>
              </Card>
              <Card className="p-5">
                <AppLoginForm passwordOn={app.app_password_login} otpWithPassword={app.app_otp_with_password} />
              </Card>
              <HelplineSettings rows={helplines.data ?? []} />
            </>
          ) : null}

          {section === "sms" ? (
            <>
              <p className="text-sm text-muted">
                বকেয়ার কথা অভিভাবককে SMS-এ জানাতে যেকোনো বাংলাদেশি SMS
                প্রোভাইডারের API কাজ করবে। প্রোভাইডারের সাথে চুক্তি করে তাদের
                প্যানেল থেকে API key আর (থাকলে) Sender ID নিন। পাঠানো হয়
                “বকেয়া SMS” পাতা থেকে।
              </p>
              <Card className="p-5">
                <SmsSettingsForm
                  s={{
                    enabled: m.sms_enabled,
                    url: m.sms_url_template,
                    method: m.sms_method,
                    senderId: m.sms_sender_id,
                    success: m.sms_success_match,
                    countryCode: m.sms_country_code,
                    template: m.sms_template,
                    hasKey: Boolean(
                      (smsStatus.data as { has_api_key?: boolean } | null)
                        ?.has_api_key,
                    ),
                    updatedAt: m.sms_updated_at,
                  }}
                />
              </Card>
            </>
          ) : null}

          {section === "email" ? (
            <>
              <p className="text-sm text-muted">
                স্টাফকে আমন্ত্রণ আর পাসওয়ার্ড রিসেটের ইমেইল এখন Supabase-এর
                নিজের সার্ভিস থেকে যায়, যা ঘণ্টায় মাত্র ২–৩টা ইমেইল পাঠায় আর
                অনেক সময় স্প্যামে পড়ে। প্রতিষ্ঠানের নিজের ইমেইল সার্ভার (SMTP)
                বসালে এই সীমা থাকে না। এটা Supabase-এর ড্যাশবোর্ডে বসাতে হয়;
                প্যানেল থেকে করা যায় না।
              </p>
              <Card className="flex flex-col gap-4 p-5 text-[15px]">
                <ol className="flex list-decimal flex-col gap-3 pl-5">
                  <li>
                    <b>একটা ইমেইল সার্ভিস বেছে নিন</b> এবং সেখান থেকে SMTP-র
                    তথ্য নিন: host, port, username, password। যেমন:
                    <ul className="mt-1 list-disc pl-5 text-sm text-muted">
                      <li>
                        Brevo (আগের Sendinblue): বিনামূল্যে দিনে ৩০০ ইমেইল। host
                        smtp-relay.brevo.com, port 587।
                      </li>
                      <li>
                        Google Workspace বা Gmail: host smtp.gmail.com, port
                        465; পাসওয়ার্ডের জায়গায় “App password” লাগে।
                      </li>
                      <li>
                        Zoho Mail, Resend বা আপনার হোস্টিংয়ের ইমেইলও চলবে।
                      </li>
                    </ul>
                  </li>
                  <li>
                    <b>প্রতিষ্ঠানের ডোমেইনে ইমেইল যাচাই করুন</b> (সার্ভিসটি
                    যেভাবে বলে: SPF আর DKIM রেকর্ড)। এতে ইমেইল স্প্যামে যায় না।
                  </li>
                  <li>
                    <b>Supabase ড্যাশবোর্ডে বসান:</b> প্রজেক্ট “myittc
                    production” → Authentication → Emails → SMTP Settings →
                    Enable custom SMTP। পাঠানোর ইমেইল (যেমন
                    no-reply@আপনার-ডোমেইন), পাঠানোর নাম (যেমন MY ITTC), host,
                    port, username আর password দিয়ে সেভ করুন। (মেনুর নাম
                    সামান্য আলাদা হতে পারে।)
                  </li>
                  <li>
                    <b>সীমা বাড়ান:</b> Authentication → Rate Limits-এ “emails
                    sent per hour” প্রয়োজনমতো বাড়ান (যেমন ৩০)।
                  </li>
                  <li>
                    <b>পরীক্ষা করুন:</b> অন্য একটা ব্রাউজারে প্যানেলের লগইন
                    পাতায় “পাসওয়ার্ড ভুলে গেছেন?” থেকে নিজের ইমেইলে লিংক চান।
                    ইমেইল এলে (স্প্যাম ফোল্ডারও দেখুন) কাজ হয়ে গেছে। লিংকটা
                    ব্যবহার না করলেও চলবে।
                  </li>
                </ol>
                <p className="text-sm text-muted">
                  ইমেইলের নকশা (Email Templates) যেমন আছে তেমনই থাকবে; শুধু
                  পাঠানোর পথ বদলাবে।
                </p>
                <form
                  action={markSmtp}
                  className="flex flex-wrap items-center gap-3 border-t border-line pt-4"
                >
                  {m.smtp_confirmed_at ? (
                    <>
                      <span className="text-sm">
                        <Badge tone="ok">✓ হয়ে গেছে</Badge>{" "}
                        {bnDateTime(m.smtp_confirmed_at)}-এ চিহ্ন দেওয়া হয়েছে।
                      </span>
                      <input type="hidden" name="done" value="0" />
                      <SubmitButton className={btn.secondary}>
                        চিহ্ন তুলে নিন
                      </SubmitButton>
                    </>
                  ) : (
                    <>
                      <input type="hidden" name="done" value="1" />
                      <SubmitButton className={btn.primary}>
                        ওপরের সব করেছি, পরীক্ষার ইমেইলও এসেছে
                      </SubmitButton>
                    </>
                  )}
                </form>
              </Card>
            </>
          ) : null}

          {section === "security" ? (
            <>
              <Card className="flex flex-col gap-3 p-5">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="font-semibold">লগইন আর সেশন</h3>
                  <Link href="/security" className={`${btn.link} text-sm`}>
                    লগইনের ইতিহাস ও কে কোথায় ঢুকে আছেন →
                  </Link>
                </div>
                <SessionSettingsForm
                  s={{
                    idleCashier: security.idle_lock_cashier_min,
                    idleOther: security.idle_lock_other_min,
                    hours: security.max_session_hours,
                    stepUp: security.step_up_enabled,
                  }}
                />
              </Card>
              <Card className="flex flex-col gap-3 p-5">
                <h3 className="font-semibold">টাকার সীমা আর অফিস সময়</h3>
                <MoneyLimitsForm
                  s={{
                    refundLimit: security.daily_refund_approve_limit,
                    cancelLimit: security.daily_cancel_approve_limit,
                    largeDiscount: security.large_discount_alert,
                    officeStart: shortTime(security.office_start),
                    officeEnd: shortTime(security.office_end),
                  }}
                />
              </Card>
              <Card className="flex flex-col gap-3 p-5">
                <h3 className="font-semibold">
                  কোথা থেকে প্যানেল খোলা যাবে (IP তালিকা)
                </h3>
                <IpListForm
                  list={allowed}
                  enabled={security.ip_lock_enabled}
                  currentIp={here.ip}
                  currentListed={currentListed}
                  emergencySet={Boolean(
                    process.env.EMERGENCY_ALLOWED_IPS?.trim(),
                  )}
                  hasKey={staff.hasKey}
                />
              </Card>
              <Card className="divide-y divide-line">
                <div className="flex flex-wrap items-start justify-between gap-3 p-4">
                  <div className="min-w-0 flex-1">
                    <div className="font-medium">সার্ভারের গোপন key</div>
                    <p className="text-sm text-muted">
                      {staff.hasKey
                        ? "বসানো আছে। স্টাফকে আমন্ত্রণ, পাসওয়ার্ড আর 2FA রিসেট কাজ করবে।"
                        : "বসানো নেই। Vercel → my-ittc → Settings → Environment Variables-এ SUPABASE_SERVICE_ROLE_KEY নামে বসান (শুধু Production), তারপর আবার deploy করুন।"}
                    </p>
                  </div>
                  <StatusBadge ready={staff.hasKey} />
                </div>
                <div className="flex flex-wrap items-start justify-between gap-3 p-4">
                  <div className="min-w-0 flex-1">
                    <div className="font-medium">স্টাফের 2FA</div>
                    <p className="text-sm text-muted">
                      {input.staff2fa
                        ? `${bnNumber(input.staff2fa.active)} জন সক্রিয় স্টাফের মধ্যে ${bnNumber(input.staff2fa.withMfa)} জনের 2FA চালু।`
                        : "key ছাড়া দেখা যায় না।"}{" "}
                      2FA ছাড়া কেউ টাকার কাজ করতে পারেন না।
                    </p>
                    {staff.hasKey && active.some((s) => !s.mfa) ? (
                      <p className="mt-1 text-sm">
                        বাকি:{" "}
                        {active
                          .filter((s) => !s.mfa)
                          .map((s) => s.fullName)
                          .join(", ")}
                      </p>
                    ) : null}
                  </div>
                  <Link href="/staff" className={btn.secondary}>
                    স্টাফ পাতা
                  </Link>
                </div>
                <div className="flex flex-wrap items-start justify-between gap-3 p-4">
                  <div className="min-w-0 flex-1">
                    <div className="font-medium">অডিট লগ</div>
                    <p className="text-sm text-muted">
                      কে কখন কী বদলেছেন, সব লেখা থাকে। কেউ মুছতে বা বদলাতে পারেন
                      না।
                    </p>
                  </div>
                  <Link href="/audit" className={btn.secondary}>
                    অডিট লগ
                  </Link>
                </div>
              </Card>
            </>
          ) : null}
        </section>
      </div>
    </div>
  );
}
