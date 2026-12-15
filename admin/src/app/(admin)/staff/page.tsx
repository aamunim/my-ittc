import type { Metadata } from "next";
import { Badge, Card, Notice, PageHeader, Table } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { bnDateTime } from "@/lib/format";
import { CAN, ROLE_NAMES } from "@/lib/roles";
import { staffState } from "@/lib/staff";
import { loadStaff } from "./load";
import { InviteForm, StaffRowActions } from "./staff-forms";

export const metadata: Metadata = { title: "স্টাফ" };

const STATE = {
  active: { label: "সক্রিয়", tone: "ok" },
  invited: { label: "আমন্ত্রণ পাঠানো", tone: "warn" },
  off: { label: "বন্ধ", tone: "bad" },
} as const;

export default async function StaffPage() {
  const me = await requireRole(CAN.manageStaff);
  const { rows, hasKey } = await loadStaff();

  return (
    <>
      <PageHeader title="স্টাফ" subtitle="প্যানেলে কে ঢুকতে পারবেন, কী করতে পারবেন। শুধু সুপার অ্যাডমিন এই পাতা দেখেন।" />
      {!hasKey ? (
        <Notice tone="warn">
          আমন্ত্রণ পাঠাতে আর 2FA রিসেট করতে সার্ভারের একটা গোপন key লাগবে। Vercel → my-ittc → Settings → Environment Variables-এ{" "}
          <code className="font-mono">SUPABASE_SERVICE_ROLE_KEY</code> নামে বসান (শুধু Production), তারপর আবার deploy করুন। key পাবেন
          Supabase → Project Settings → API Keys-এ। ভূমিকা বদলানো আর বন্ধ করা key ছাড়াও চলে।
        </Notice>
      ) : null}

      <section className="flex flex-col gap-2.5">
        <h2 className="text-lg font-semibold">নতুন স্টাফ</h2>
        <Card className="p-5">
          <InviteForm disabled={!hasKey} />
        </Card>
      </section>

      <section className="flex flex-col gap-2.5">
        <h2 className="text-lg font-semibold">সবাই</h2>
        <Table>
          <thead>
            <tr>
              <th scope="col">নাম · ইমেইল</th>
              <th scope="col">2FA</th>
              <th scope="col">শেষ লগইন</th>
              <th scope="col">অবস্থা</th>
              <th scope="col">ভূমিকা ও কাজ</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((s) => {
              const self = s.userId === me.id;
              const st = staffState(s);
              return (
                <tr key={s.userId} className={st === "off" ? "text-muted" : undefined}>
                  <td>
                    <div className="font-medium">{self ? `${s.fullName} (আপনি)` : s.fullName}</div>
                    {s.email ? <div className="text-[13px] text-muted">{s.email}</div> : null}
                  </td>
                  <td>
                    {s.mfa === null ? "—" : s.mfa ? <Badge tone="ok">চালু</Badge> : <Badge>এখনো নয়</Badge>}
                  </td>
                  <td className="whitespace-nowrap text-[13px]">{s.lastSignInAt ? bnDateTime(s.lastSignInAt) : "—"}</td>
                  <td>
                    <Badge tone={STATE[st].tone}>{STATE[st].label}</Badge>
                  </td>
                  <td>
                    {self ? (
                      <span className="text-[13px]">
                        {ROLE_NAMES[s.role]} · <span className="text-muted">নিজের সারি বদলানো যায় না</span>
                      </span>
                    ) : (
                      <StaffRowActions
                        userId={s.userId}
                        name={s.fullName}
                        role={s.role}
                        active={s.active}
                        invited={st === "invited"}
                        hasKey={hasKey}
                      />
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </Table>
        <p className="text-[13px] text-muted">
          কাউকে একেবারে মোছা হয় না, যাতে তাঁর কাটা রসিদ আর অনুমোদনের হিসাব থাকে। বন্ধ করলেই প্যানেলে ঢোকা বন্ধ হয়।
        </p>
      </section>
    </>
  );
}
