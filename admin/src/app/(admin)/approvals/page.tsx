import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Card, EmptyState, PageHeader } from "@/components/ui";
import { type ApprovalKind, KIND_FILTERS, kindFilter, neighbours } from "@/lib/approval-inbox";
import { historyQuery, readHistoryParams } from "@/lib/approval-history";
import { APPROVAL_TABS, type ApprovalTab, approvalTab } from "@/lib/approvals";
import { requireStaff } from "@/lib/auth";
import { bnNumber, taka, todayDhaka } from "@/lib/format";
import { APPROVAL_KIND_NAMES } from "@/lib/labels";
import { can } from "@/lib/roles";
import { plural, say } from "@/lib/say";
import { ApprovalKeys } from "./approval-keys";
import { ApproveBar } from "./approve-bar";
import { InboxDetail } from "./inbox-detail";
import { InboxList } from "./inbox-list";
import { HistoryPanel } from "./history-panel";
import { type ApprovalItem, loadApprovalDetail, loadApprovalReport, loadApprovals, loadApprovalStats, loadStaffNames } from "./load";

export function generateMetadata(): Metadata {
  return { title: say("Approvals", "অনুমোদন") };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const EMPTY: Record<ApprovalTab, string> = {
  get pending() {
    return say("No request is waiting.", "কোনো অনুরোধ অপেক্ষায় নেই।");
  },
  get mine() {
    return say("You have not made any request yet.", "আপনি এখনো কোনো অনুরোধ করেননি।");
  },
  get done() {
    return say("No decision fits this time and choice.", "এই সময়ে, এই বাছাইয়ে কোনো সিদ্ধান্ত নেই।");
  },
};

function inboxHref(tab: ApprovalTab, kind: ApprovalKind | "flagged" | null, id?: string | null, extra: [string, string][] = []): string {
  const q = new URLSearchParams();
  if (tab !== "pending") q.set("tab", tab);
  if (kind) q.set("kind", kind);
  for (const [k, v] of extra) q.set(k, v);
  if (id) q.set("id", id);
  const s = q.toString();
  return s ? `/approvals?${s}` : "/approvals";
}

function hoursText(h: number | null): string {
  if (h === null) return "—";
  return h < 1 ? say("Less than an hour", "এক ঘণ্টার কম") : h < 48 ? say(`${bnNumber(Math.round(h))} ${plural(bnNumber(Math.round(h)), "hour", "hours")}`, `${bnNumber(Math.round(h))} ঘণ্টা`) : say(`${bnNumber(Math.round(h / 24))} ${plural(bnNumber(Math.round(h / 24)), "day", "days")}`, `${bnNumber(Math.round(h / 24))} দিন`);
}

// An inbox: requests on the left, the open one on the right with what the decider needs to know.
export default async function ApprovalsPage({ searchParams }: PageProps<"/approvals">) {
  const staff = await requireStaff();
  const sp = await searchParams;
  const tab = approvalTab(sp.tab);
  const kind = kindFilter(sp.kind);
  const wanted = typeof sp.id === "string" && UUID.test(sp.id) ? sp.id : null;
  const canDecide = can(staff.role, "approve");

  // The history keeps its date range and pickers in every link.
  const history = tab === "done" ? readHistoryParams(sp, todayDhaka()) : null;
  const extra = history ? historyQuery(history) : [];
  const href = (t: ApprovalTab, k: ApprovalKind | "flagged" | null, id?: string | null) => inboxHref(t, k, id, t === tab ? extra : []);
  const historyKind = history && kind && kind !== "flagged" ? kind : null;

  const [items, stats, staffNames, report] = await Promise.all([
    loadApprovals(
      tab === "mine" ? { tab, userId: staff.id } : tab === "done" ? { tab, history: history ?? undefined, kind: historyKind } : { tab },
    ),
    loadApprovalStats(),
    history ? loadStaffNames() : Promise.resolve([]),
    history && canDecide ? loadApprovalReport(history) : Promise.resolve(null),
  ]);
  const shown = items.filter((i) => (kind === "flagged" ? i.flags.length > 0 : kind ? i.kind === kind : true));

  // Always open one, so deciding it keeps it on screen with its outcome.
  if (!wanted && shown.length > 0) redirect(href(tab, kind, shown[0].id));

  let open: ApprovalItem | undefined = shown.find((i) => i.id === wanted);
  if (!open && wanted) open = (await loadApprovals({ tab: "one", id: wanted }))[0];
  const detail = open ? await loadApprovalDetail(open) : null;
  const near = neighbours(
    shown.map((i) => i.id),
    open?.id ?? null,
  );
  const prevHref = near.prev ? href(tab, kind, near.prev) : null;
  const nextHref = near.next && near.next !== open?.id ? href(tab, kind, near.next) : null;

  const counts = new Map<string, number>();
  for (const i of items) counts.set(i.kind, (counts.get(i.kind) ?? 0) + 1);
  const flagged = items.filter((i) => i.flags.length > 0).length;
  const chip =
    "rounded-full border border-line bg-card px-3 py-1 text-[13px] hover:bg-page aria-[current=page]:border-accent aria-[current=page]:bg-accent-soft aria-[current=page]:font-semibold aria-[current=page]:text-accent";

  return (
    <>
      <PageHeader
        title={say("Approvals", "অনুমোদন")}
        subtitle={say("Large discounts, refunds, cancelled receipts and cancelled entries: one person asks, another looks and decides.", "বড় ডিসকাউন্ট, রিফান্ড, রিসিট বাতিল আর এন্ট্রি বাতিল: একজন চান, আরেকজন দেখে সিদ্ধান্ত দেন।")}
        actions={
          <nav aria-label={say("Parts of approvals", "অনুমোদনের ভাগ")} className="flex rounded-xl border border-line bg-card p-1">
            {(Object.keys(APPROVAL_TABS) as ApprovalTab[]).map((t) => (
              <Link
                key={t}
                href={href(t, null)}
                aria-current={t === tab ? "page" : undefined}
                className="rounded-lg px-3.5 py-1.5 text-sm hover:bg-page aria-[current=page]:bg-nav aria-[current=page]:text-white"
              >
                {APPROVAL_TABS[t]}
                {t === "pending" && stats.pendingCount > 0 ? (
                  <span className="ml-1.5 rounded-full bg-[#f47230] px-1.5 text-xs font-semibold text-white">
                    {bnNumber(stats.pendingCount)}
                  </span>
                ) : null}
              </Link>
            ))}
          </nav>
        }
      />

      <section aria-label={say("Overview", "সারসংক্ষেপ")} className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <Card className="px-4 py-3">
          <div className="text-[13px] text-muted">{say("Waiting", "অপেক্ষায়")}</div>
          <div className="text-[22px] font-bold">{say(`${bnNumber(stats.pendingCount)}`, `${bnNumber(stats.pendingCount)}টি`)}</div>
          <div className="text-xs text-muted">{say(`Total ${taka(stats.pendingTotal)}`, `মোট ${taka(stats.pendingTotal)}`)}</div>
        </Card>
        <Card
          className={`px-4 py-3 ${stats.oldest && hoursSince(stats.oldest.requestedAt) >= 24 ? "border-warn-line! bg-warn-soft!" : ""}`}
        >
          <div className="text-[13px] text-muted">{say("Oldest", "সবচেয়ে পুরনো")}</div>
          <div className="text-[22px] font-bold text-warn">{stats.oldest ? hoursText(hoursSince(stats.oldest.requestedAt)) : "—"}</div>
          <div className="truncate text-xs text-muted">
            {stats.oldest ? `${APPROVAL_KIND_NAMES[stats.oldest.kind]} · ${stats.oldest.studentName}` : say("Nothing is waiting", "কিছু অপেক্ষায় নেই")}
          </div>
        </Card>
        <Card className="px-4 py-3">
          <div className="text-[13px] text-muted">{say("Discounts approved this month", "এ মাসে অনুমোদিত ডিসকাউন্ট")}</div>
          <div className="text-[22px] font-bold">{taka(stats.discountApproved)}</div>
          <div className="text-xs text-muted">{say(`${bnNumber(stats.discountApprovedCount)} ${plural(bnNumber(stats.discountApprovedCount), "request", "requests")}`, `${bnNumber(stats.discountApprovedCount)}টি অনুরোধ`)}</div>
        </Card>
        <Card className="px-4 py-3">
          <div className="text-[13px] text-muted">{say("Refused this month", "এ মাসে নাকচ")}</div>
          <div className="text-[22px] font-bold">{say(`${bnNumber(stats.rejected)}`, `${bnNumber(stats.rejected)}টি`)}</div>
          <div className="text-xs text-muted">{say(`Average time to decide: ${hoursText(stats.avgHours)}`, `সিদ্ধান্তে গড় সময়: ${hoursText(stats.avgHours)}`)}</div>
        </Card>
      </section>

      {history ? <HistoryPanel h={history} kind={historyKind} staff={staffNames} report={report} /> : null}

      <nav aria-label={say("Type", "ধরন")} className="flex flex-wrap items-center gap-1.5">
        <Link href={href(tab, null)} aria-current={kind === null ? "page" : undefined} className={chip}>
          {say(`All ${history && historyKind ? "" : bnNumber(items.length)}`, `সব ${history && historyKind ? "" : bnNumber(items.length)}`)}
        </Link>
        {KIND_FILTERS.filter((k) => history || counts.has(k) || kind === k).map((k) => (
          <Link key={k} href={href(tab, k)} aria-current={kind === k ? "page" : undefined} className={chip}>
            {APPROVAL_KIND_NAMES[k]} {history ? "" : bnNumber(counts.get(k) ?? 0)}
          </Link>
        ))}
        {flagged > 0 || kind === "flagged" ? (
          <Link href={href(tab, "flagged")} aria-current={kind === "flagged" ? "page" : undefined} className={chip}>
            {say(`⚑ With a warning ${bnNumber(flagged)}`, `⚑ সতর্কতা আছে ${bnNumber(flagged)}`)}
          </Link>
        ) : null}
        <span className="ml-auto hidden text-xs text-muted lg:inline">
          <Kbd>J</Kbd>/<Kbd>K</Kbd>{say(" Before and after", " আগে-পরে")}
          {canDecide ? (
            <>
              {" "}
              · <Kbd>A</Kbd>{say(" Approvals · ", " অনুমোদন · ")}<Kbd>R</Kbd>{say(" Refused", " নাকচ")}
            </>
          ) : null}
        </span>
      </nav>

      {shown.length === 0 && !open ? (
        <EmptyState art={tab === "pending" && !kind ? "done" : "list"} title={kind ? say("There is no request of this kind", "এই ধরনের কোনো অনুরোধ নেই") : EMPTY[tab]}>
          {tab === "pending" && !kind ? say("All done. New requests will show here and in the menu.", "সব কাজ শেষ। নতুন অনুরোধ এলে এখানে আর মেনুতে দেখাবে।") : null}
        </EmptyState>
      ) : (
        <div className="grid items-start gap-3.5 lg:grid-cols-[360px_minmax(0,1fr)]">
          <div className="order-2 lg:order-none">
            {shown.length > 0 ? (
              <div className="flex flex-col gap-2">
                {tab === "pending" && canDecide ? <ApproveBar /> : null}
                <InboxList
                  items={shown}
                  openId={open?.id ?? null}
                  href={(id) => href(tab, kind, id)}
                  userId={staff.id}
                  canDecide={canDecide}
                />
              </div>
            ) : (
              <Card className="p-4 text-muted">{EMPTY[tab]}</Card>
            )}
            {tab !== "pending" && items.length >= 100 ? <p className="mt-2 text-[13px] text-muted">{say("The latest 100 are shown.", "সর্বশেষ ১০০টি দেখানো হচ্ছে।")}</p> : null}
          </div>
          {open && detail ? (
            <InboxDetail key={open.id} item={open} detail={detail} userId={staff.id} canDecide={canDecide} nextHref={nextHref} />
          ) : null}
        </div>
      )}
      {!canDecide ? <p className="text-[13px] text-muted">{say("Only accounts and the super admin can approve or refuse.", "অনুমোদন বা নাকচ করতে পারেন শুধু হিসাব আর সুপার অ্যাডমিন।")}</p> : null}
      <ApprovalKeys prevHref={prevHref} nextHref={nextHref} />
    </>
  );
}

function hoursSince(at: string): number {
  return (Date.now() - new Date(at).getTime()) / 3_600_000;
}

function Kbd({ children }: { children: string }) {
  return <kbd className="rounded border border-b-2 border-line bg-card px-1 font-mono text-[11px] text-muted">{children}</kbd>;
}
