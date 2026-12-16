import type { Metadata } from "next";
import Link from "next/link";
import { loadStaff } from "@/app/(admin)/staff/load";
import { Badge, Card, PageHeader, btn } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { bnNumber, todayDhaka } from "@/lib/format";
import { getInstitution } from "@/lib/institution-load";
import { CAN } from "@/lib/roles";
import { SETTING_SECTIONS, type SettingSection, isSettingSection, sectionReady, setupChecklist } from "@/lib/settings-status";
import { createClient } from "@/lib/supabase/server";
import { type GatewayStatus, GatewayForm } from "./gateway-form";
import { GeneralForm } from "./general-form";
import { InstitutionForm } from "./institution-form";

export const metadata: Metadata = { title: "সেটিং" };

const ICONS: Record<SettingSection, string> = {
  institution: "M3 21h18M5 21V8l7-5 7 5v13M9 21v-6h6v6",
  receipt: "M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6",
  gateway: "M3 6h18v12H3zM3 10h18M7 15h3",
  security: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z",
};

function StatusBadge({ ready }: { ready: boolean }) {
  return <Badge tone={ready ? "ok" : "warn"}>{ready ? "✓ ঠিক আছে" : "সেট করা হয়নি"}</Badge>;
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

export default async function SettingsPage({ searchParams }: PageProps<"/settings">) {
  await requireRole(CAN.manageSettings);
  const sp = await searchParams;
  const section: SettingSection = isSettingSection(sp.section) ? sp.section : "institution";
  const supabase = await createClient();
  const [institution, gateway, general, templates, courses, plans, card, staff] = await Promise.all([
    getInstitution(),
    supabase.rpc("gateway_settings_status"),
    supabase
      .from("app_settings")
      .select("discount_approval_threshold, partial_payment_enabled, receipt_prefix, gateway_charge_payer, gateway_charge_percent")
      .single(),
    supabase.from("receipt_templates").select("id", { count: "exact", head: true }).eq("is_default", true).eq("active", true),
    supabase.from("courses").select("id", { count: "exact", head: true }).eq("active", true),
    supabase.from("fee_plans").select("id", { count: "exact", head: true }).eq("active", true),
    supabase.from("id_card_design").select("updated_by").maybeSingle(),
    loadStaff(),
  ]);
  for (const r of [gateway, general, templates, courses, plans, card]) if (r.error) throw new Error(r.error.message);
  const status = gateway.data as GatewayStatus;
  const g = general.data!;

  const active = staff.rows.filter((s) => s.active);
  const input = {
    institution,
    gateway: status,
    hasDefaultTemplate: (templates.count ?? 0) > 0,
    courses: courses.count ?? 0,
    activePlans: plans.count ?? 0,
    idCardDesigned: Boolean(card.data?.updated_by),
    hasKey: staff.hasKey,
    staff2fa: staff.hasKey ? { active: active.length, withMfa: active.filter((s) => s.mfa).length } : null,
  };
  const ready = sectionReady(input);
  const list = setupChecklist(input);
  const done = list.filter((i) => i.done).length;

  return (
    <>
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
            <i className="block h-full rounded-full bg-ok" style={{ width: `${(done / list.length) * 100}%` }} />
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
                    <span className={`flex-1 ${i.done ? "line-through decoration-1" : "font-medium"}`}>{i.label}</span>
                    {i.done ? null : <span className="text-accent">সেট করুন →</span>}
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
            <h2 className="text-lg font-semibold">{SETTING_SECTIONS[section]}</h2>
            <StatusBadge ready={ready[section]} />
          </div>

          {section === "institution" ? (
            <>
              <p className="text-sm text-muted">
                এই নাম, ঠিকানা আর লোগো প্রতিটি রসিদের মাথায় আর রসিদ যাচাইয়ের পাতায় দেখাবে, পুরোনো রসিদেও।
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
                    discount_approval_threshold: Number(g.discount_approval_threshold),
                    partial_payment_enabled: g.partial_payment_enabled,
                    receipt_prefix: g.receipt_prefix,
                  }}
                  year={Number(todayDhaka().slice(0, 4))}
                />
              </Card>
            </>
          ) : null}

          {section === "gateway" ? (
            <>
              <p className="text-sm text-muted">
                SSLCommerz থেকে পাওয়া store ID আর password এখানে দিন। পরীক্ষার জন্য developer.sslcommerz.com-এ sandbox store খুলুন।
              </p>
              <Card className="p-5">
                <GatewayForm status={status} charge={{ payer: g.gateway_charge_payer, percent: Number(g.gateway_charge_percent) }} />
              </Card>
            </>
          ) : null}

          {section === "security" ? (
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
                  <p className="text-sm text-muted">কে কখন কী বদলেছেন, সব লেখা থাকে। কেউ মুছতে বা বদলাতে পারেন না।</p>
                </div>
                <Link href="/audit" className={btn.secondary}>
                  অডিট লগ
                </Link>
              </div>
            </Card>
          ) : null}
        </section>
      </div>
    </>
  );
}
