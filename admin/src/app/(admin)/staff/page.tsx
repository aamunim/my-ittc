import type { Metadata } from "next";
import type { ReactNode } from "react";
import { loadInsights } from "@/app/(admin)/reports/insights";
import { Badge, Card, Notice, PageHeader, Table } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { bnDateTime, bnNumber, taka, todayDhaka } from "@/lib/format";
import { CAN, ROLE_NAMES, can, type StaffRole } from "@/lib/roles";
import { addDays } from "@/lib/money";
import { createClient } from "@/lib/supabase/server";
import { staffState } from "@/lib/staff";
import { plural, say } from "@/lib/say";
import { loadStaff } from "./load";
import { InviteForm, StaffRowActions } from "./staff-forms";

export function generateMetadata(): Metadata {
  return { title: say("Staff", "স্টাফ") };
}

const STATE = {
  active: { get label() {
    return say("Active", "সক্রিয়");
  }, tone: "ok" },
  invited: { get label() {
    return say("Invited", "আমন্ত্রণ পাঠানো");
  }, tone: "warn" },
  off: { get label() {
    return say("Off", "বন্ধ");
  }, tone: "bad" },
} as const;

const ROLES = Object.keys(ROLE_NAMES) as StaffRole[];
const AVATAR: Record<StaffRole, string> = {
  super_admin: "bg-accent text-white",
  accounts: "bg-accent-soft text-accent",
  cashier: "bg-ok-soft text-ok",
  viewer: "bg-page text-muted",
};

// What each permission means, for the role table.
const CAN_LABELS: Record<keyof typeof CAN, string> = {
  get takePayment() {
    return say("Taking money and giving receipts", "টাকা নেওয়া ও রসিদ কাটা");
  },
  get editStudents() {
    return say("Admitting students and changing details", "স্টুডেন্ট ভর্তি ও তথ্য বদল");
  },
  get importStudents() {
    return say("Importing students from Excel", "এক্সেল থেকে স্টুডেন্ট ইমপোর্ট");
  },
  get editCourses() {
    return say("Courses and batches", "কোর্স ও ব্যাচ");
  },
  get editFees() {
    return say("Fee plans, charges, late fees", "ফি প্ল্যান, চার্জ, বিলম্ব ফি");
  },
  get approve() {
    return say("Asking for and deciding on discounts, refunds and cancellations", "ছাড়, ফেরত, বাতিলের অনুরোধ ও সিদ্ধান্ত");
  },
  get cancelReceiptNow() {
    return say("Cancelling receipts without approval", "অনুমোদন ছাড়াই রসিদ বাতিল");
  },
  get designReceipts() {
    return say("Receipt design", "রসিদের নকশা");
  },
  get idCards() {
    return say("ID cards", "আইডি কার্ড");
  },
  get manageExams() {
    return say("Exams, who may sit and admit cards", "পরীক্ষা, কে বসবে ও প্রবেশপত্র");
  },
  get allowExamCard() {
    return say("Special permission for an admit card", "প্রবেশপত্রের বিশেষ অনুমতি");
  },
  get viewAudit() {
    return say("Seeing the audit log", "অডিট লগ দেখা");
  },
  get manageStaff() {
    return say("Adding staff and changing roles", "স্টাফ যোগ ও ভূমিকা বদল");
  },
  get manageSettings() {
    return say("Settings", "সেটিং");
  },
};

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0 rounded-xl bg-page px-3 py-2">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="font-medium break-words">{children}</dd>
    </div>
  );
}

function Yes() {
  return (
    <span className="inline-grid size-6 place-items-center rounded-full bg-ok-soft text-ok" aria-label={say("Yes", "হ্যাঁ")}>
      ✓
    </span>
  );
}

export default async function StaffPage() {
  const me = await requireRole(CAN.manageStaff);
  const today = todayDhaka();
  const supabase = await createClient();
  const [{ rows, hasKey }, insights, closings] = await Promise.all([
    loadStaff(),
    loadInsights(today, today),
    supabase.from("cash_closings").select("staff_id, difference").gte("day", addDays(today, -30)).neq("difference", 0),
  ]);
  if (closings.error) throw new Error(closings.error.message);
  const todayOf = new Map((insights.staff ?? []).map((x) => [x.user_id, x]));
  const diffOf = new Map<string, { days: number; amount: number }>();
  for (const c of closings.data ?? []) {
    const d = diffOf.get(c.staff_id) ?? { days: 0, amount: 0 };
    diffOf.set(c.staff_id, { days: d.days + 1, amount: d.amount + Math.abs(Number(c.difference)) });
  }

  return (
    <>
      <PageHeader title={say("Staff", "স্টাফ")} subtitle={say("Who can enter the panel and what they can do. Only the super admin can see this page.", "প্যানেলে কে ঢুকতে পারবেন, কী করতে পারবেন। শুধু সুপার অ্যাডমিন এই পাতা দেখেন।")} />
      {!hasKey ? (
        <Notice tone="warn">
          {say("To send invitations and reset 2FA, the server needs a secret key. In Vercel → my-ittc → Settings → Environment Variables, set it as ", "আমন্ত্রণ পাঠাতে আর 2FA রিসেট করতে সার্ভারের একটা গোপন key লাগবে। Vercel → my-ittc → Settings → Environment Variables-এ ")}
          <code className="font-mono">SUPABASE_SERVICE_ROLE_KEY</code>{say(" (Production only), then deploy again. The key is in Supabase → Project Settings → API Keys. Changing roles and turning staff off work without it.", " নামে বসান (শুধু Production), তারপর আবার deploy করুন। key পাবেন Supabase → Project Settings → API Keys-এ। ভূমিকা বদলানো আর বন্ধ করা key ছাড়াও চলে।")}
        </Notice>
      ) : null}

      <section className="flex flex-col gap-2.5">
        <h2 className="text-lg font-semibold">{say("New staff member", "নতুন স্টাফ")}</h2>
        <Card className="p-5">
          <InviteForm disabled={!hasKey} />
        </Card>
      </section>

      <section className="flex flex-col gap-2.5">
        <h2 className="text-lg font-semibold">
          {say("Everyone ", "সবাই ")}<span className="text-sm font-normal text-muted">{say(`· ${bnNumber(rows.filter((r) => r.active).length)} active`, `· ${bnNumber(rows.filter((r) => r.active).length)} জন সক্রিয়`)}</span>
        </h2>
        <div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
          {rows.map((s) => {
            const self = s.userId === me.id;
            const st = staffState(s);
            const today = todayOf.get(s.userId);
            const diff = diffOf.get(s.userId);
            return (
              <Card key={s.userId} className={`flex min-w-0 flex-col gap-3 p-4 ${st === "off" ? "opacity-70" : ""}`}>
                <div className="flex items-start gap-3">
                  <span
                    aria-hidden
                    className={`grid size-11 shrink-0 place-items-center rounded-full text-lg font-semibold ${AVATAR[s.role]}`}
                  >
                    {s.fullName.slice(0, 1)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold">{self ? say(`${s.fullName} (you)`, `${s.fullName} (আপনি)`) : s.fullName}</div>
                    {s.email ? <div className="truncate text-[13px] text-muted">{s.email}</div> : null}
                    <div className="mt-1 flex flex-wrap gap-1.5">
                      <Badge tone="accent">{ROLE_NAMES[s.role]}</Badge>
                      <Badge tone={STATE[st].tone}>{STATE[st].label}</Badge>
                    </div>
                  </div>
                </div>
                <dl className="grid grid-cols-2 gap-2 text-[13px]">
                  <Fact label="2FA">
                    {s.mfa === null ? (
                      <span className="text-muted">—</span>
                    ) : s.mfa ? (
                      <span className="text-ok">{say("✓ On", "✓ চালু")}</span>
                    ) : (
                      <span className="text-bad">{say("✕ Not on", "✕ চালু নেই")}</span>
                    )}
                  </Fact>
                  <Fact label={say("Last sign-in", "শেষ লগইন")}>{s.lastSignInAt ? bnDateTime(s.lastSignInAt) : <span className="text-muted">—</span>}</Fact>
                  <Fact label={say("Today's receipts", "আজকের রসিদ")}>
                    {today && today.receipts > 0 ? (
                      <>
                        {say(`${bnNumber(today.receipts)} · ${taka(today.paid)}`, `${bnNumber(today.receipts)}টি · ${taka(today.paid)}`)}
                      </>
                    ) : (
                      <span className="text-muted">{say("None", "নেই")}</span>
                    )}
                  </Fact>
                  <Fact label={say("Cash differences (30 days)", "ক্যাশে গরমিল (৩০ দিন)")}>
                    {diff && diff.days > 0 ? (
                      <span className="text-bad">
                        {say(`${bnNumber(diff.days)} ${plural(bnNumber(diff.days), "day", "days")} · ${taka(diff.amount)}`, `${bnNumber(diff.days)} দিন · ${taka(diff.amount)}`)}
                      </span>
                    ) : (
                      <span className="text-muted">{say("None", "নেই")}</span>
                    )}
                  </Fact>
                </dl>
                <div className="mt-auto border-t border-line pt-3">
                  {self ? (
                    <span className="text-[13px] text-muted">{say("You cannot change your own role or status", "নিজের ভূমিকা বা অবস্থা বদলানো যায় না")}</span>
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
                </div>
              </Card>
            );
          })}
        </div>
        <p className="text-[13px] text-muted">
          {say("Nobody is ever deleted, so that the receipts and approvals they gave are kept. Turning someone off is enough to keep them out of the panel.", "কাউকে একেবারে মোছা হয় না, যাতে তাঁর কাটা রসিদ আর অনুমোদনের হিসাব থাকে। বন্ধ করলেই প্যানেলে ঢোকা বন্ধ হয়।")}
        </p>
      </section>

      <section className="flex flex-col gap-2.5">
        <h2 className="text-lg font-semibold">{say("What each role can do", "কোন ভূমিকা কী করতে পারে")}</h2>
        <Table>
          <thead>
            <tr>
              <th scope="col">{say("Action", "কাজ")}</th>
              {ROLES.map((r) => (
                <th key={r} scope="col" className="text-center! whitespace-nowrap">
                  {ROLE_NAMES[r]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>{say("Seeing everything: dashboard, students, receipts, reports", "সব দেখা: ড্যাশবোর্ড, স্টুডেন্ট, রসিদ, রিপোর্ট")}</td>
              {ROLES.map((r) => (
                <td key={r} className="text-center">
                  <Yes />
                </td>
              ))}
            </tr>
            {(Object.keys(CAN_LABELS) as (keyof typeof CAN)[]).map((k) => (
              <tr key={k}>
                <td>{CAN_LABELS[k]}</td>
                {ROLES.map((r) => (
                  <td key={r} className="text-center">
                    {can(r, k) ? (
                      <Yes />
                    ) : (
                      <span className="text-muted" aria-label={say("No", "না")}>
                        —
                      </span>
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </Table>
        <p className="text-[13px] text-muted">{say("The database follows the same rules, so what is not here cannot be done in another way.", "ডাটাবেসও একই নিয়ম মানে, তাই এখানে না থাকা কাজ অন্য পথেও করা যায় না।")}</p>
      </section>
    </>
  );
}
