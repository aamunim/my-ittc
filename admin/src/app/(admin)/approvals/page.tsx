import type { Metadata } from "next";
import Link from "next/link";
import { Card, PageHeader } from "@/components/ui";
import { APPROVAL_TABS, type ApprovalTab, approvalTab } from "@/lib/approvals";
import { requireStaff } from "@/lib/auth";
import { bnNumber } from "@/lib/format";
import { can } from "@/lib/roles";
import { ApprovalCard } from "./approval-card";
import { loadApprovals, pendingApprovalCount } from "./load";

export const metadata: Metadata = { title: "অনুমোদন" };

const EMPTY: Record<ApprovalTab, string> = {
  pending: "কোনো অনুরোধ অপেক্ষায় নেই।",
  mine: "আপনি এখনো কোনো অনুরোধ করেননি।",
  done: "এখনো কোনো সিদ্ধান্ত হয়নি।",
};

export default async function ApprovalsPage({ searchParams }: PageProps<"/approvals">) {
  const staff = await requireStaff();
  const tab = approvalTab((await searchParams).tab);
  const canDecide = can(staff.role, "approve");
  const [items, pendingCount] = await Promise.all([
    loadApprovals(tab === "mine" ? { tab, userId: staff.id } : { tab }),
    pendingApprovalCount(),
  ]);

  return (
    <>
      <PageHeader
        title="অনুমোদন"
        subtitle="বড় ডিসকাউন্ট, রিফান্ড আর রিসিট বাতিল: একজন চান, আরেকজন অনুমোদন দেন।"
      />
      <nav aria-label="অনুমোদনের ভাগ" className="flex flex-wrap gap-1.5">
        {(Object.keys(APPROVAL_TABS) as ApprovalTab[]).map((t) => (
          <Link
            key={t}
            href={t === "pending" ? "/approvals" : `/approvals?tab=${t}`}
            aria-current={t === tab ? "page" : undefined}
            className="rounded-lg border border-line bg-card px-3.5 py-2 text-sm hover:bg-page aria-[current=page]:border-accent aria-[current=page]:bg-accent aria-[current=page]:text-white"
          >
            {APPROVAL_TABS[t]}
            {t === "pending" ? ` (${bnNumber(pendingCount)})` : ""}
          </Link>
        ))}
      </nav>
      {items.length === 0 ? (
        <Card className="p-4 text-muted">{EMPTY[tab]}</Card>
      ) : (
        <div className="flex flex-col gap-3">
          {items.map((item) => (
            <ApprovalCard key={item.id} item={item} userId={staff.id} canDecide={canDecide} />
          ))}
          {tab !== "pending" && items.length >= 100 ? <p className="text-[13px] text-muted">সর্বশেষ ১০০টি দেখানো হচ্ছে।</p> : null}
        </div>
      )}
      {!canDecide ? <p className="text-[13px] text-muted">অনুমোদন বা নাকচ করতে পারেন শুধু হিসাব আর সুপার অ্যাডমিন।</p> : null}
    </>
  );
}
