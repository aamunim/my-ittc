import type { Metadata } from "next";
import { Notice, PageHeader } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { can } from "@/lib/roles";
import { bnDate, todayDhaka } from "@/lib/format";
import { matchPreset, readRange } from "@/lib/reports";
import { say } from "@/lib/say";
import { CollectionReport } from "./collection";
import { DuesReport } from "./dues";
import { MoneyReport } from "./money";
import { type ReportTab, ReportTabs, isReportTab } from "./report-parts";
import { StaffReport } from "./staff";

export function generateMetadata(): Metadata {
  return { title: say("Reports", "রিপোর্ট") };
}

export default async function ReportsPage({ searchParams }: PageProps<"/reports">) {
  const staff = await requireStaff();
  const sp = await searchParams;
  const tab: ReportTab = isReportTab(sp.tab) ? sp.tab : "collection";
  const today = todayDhaka();
  const range = readRange(sp.from, sp.to, today);
  const preset = matchPreset(range, today);
  const when = range.from === range.to ? bnDate(range.from) : `${bnDate(range.from)} – ${bnDate(range.to)}`;

  return (
    <>
      <PageHeader
        title={say("Reports", "রিপোর্ট")}
        subtitle={
          tab === "dues"
            ? say(`Who owes how much, up to ${bnDate(today)}. Archived students are left out.`, `${bnDate(today)} পর্যন্ত কার কত বাকি। আর্কাইভ করা স্টুডেন্ট বাদ।`)
            : say(`${when} · compared with the same length of time before. Cancelled receipts and imported old accounts are not counted as paid.`, `${when} · আগের সমান সময়ের সাথে তুলনা। বাতিল রসিদ আর ইমপোর্ট করা পুরনো হিসাব জমায় ধরা হয় না।`)
        }
      />
      <ReportTabs current={tab} range={range} today={today} />
      {range.cut && tab !== "dues" ? (
        <Notice tone="warn">{say("At most 400 days can be shown at once; the start date has been moved forward for that.", "একবারে সর্বোচ্চ ৪০০ দিন দেখা যায়; শুরুর তারিখ সেই মতো এগিয়ে আনা হয়েছে।")}</Notice>
      ) : null}
      {tab === "collection" ? <CollectionReport range={range} preset={preset} today={today} /> : null}
      {tab === "dues" ? <DuesReport sp={sp} today={today} canSms={can(staff.role, "approve")} /> : null}
      {tab === "money" ? <MoneyReport range={range} preset={preset} today={today} /> : null}
      {tab === "staff" ? <StaffReport range={range} preset={preset} today={today} /> : null}
    </>
  );
}
