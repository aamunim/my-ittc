import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader, btn } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { FEE_TABS, feeTab, planStatus, type FeeTab } from "@/lib/fee-overview";
import { can } from "@/lib/roles";
import { AssignTab } from "./assign-tab";
import { HeadsTab } from "./heads-tab";
import { LateTab } from "./late-tab";
import { OverviewTab } from "./overview-tab";
import { PlansTab } from "./plans-tab";
import { RulesTab } from "./rules-tab";
import { ServicesTab } from "./services-tab";
import { SuccessNotice } from "@/components/toast";
import { say } from "@/lib/say";

export function generateMetadata(): Metadata {
  return { title: say("Fee setup", "ফি সেটআপ") };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const DONE: Record<string, string> = {
  get head() {
    return say("The fee head is saved.", "ফি হেড সেভ হয়েছে।");
  },
  get order() {
    return say("The new order of fee heads is saved. Receipts will show this order.", "ফি হেডের নতুন ক্রম সেভ হয়েছে। রসিদে এই ক্রমে দেখাবে।");
  },
  get plan() {
    return say("The plan is saved.", "প্ল্যান সেভ হয়েছে।");
  },
  get rule() {
    return say("The discount rule is saved.", "ছাড়ের নিয়ম সেভ হয়েছে।");
  },
  get draft() {
    return say("The draft is saved. When it is ready, press \"Turn on\" on its card; it cannot be given to anyone before that.", 'খসড়া সেভ হয়েছে। তৈরি হলে কার্ড থেকে "চালু করুন" চাপুন; তার আগে কাউকে দেওয়া যাবে না।');
  },
};

function one(v: string | string[] | undefined): string {
  return typeof v === "string" ? v : "";
}

// Fee set-up in tabs: an overview of plans and what needs a look, the plans as cards, the heads.
export default async function FeesPage({ searchParams }: PageProps<"/fees">) {
  const staff = await requireStaff();
  const editable = can(staff.role, "editFees");
  const params = await searchParams;
  const doneKey = one(params.done);
  const done = Object.hasOwn(DONE, doneKey) ? DONE[doneKey] : null;
  const tab = feeTab(one(params.tab), doneKey);

  return (
    <>
      <PageHeader
        title={say("Fee setup", "ফি সেটআপ")}
        subtitle={say("Plans, fee heads, discount rules, late fees, and whose fees need a look, all in one place. Only the super admin and accounts can change them.", "প্ল্যান, ফি হেড, ছাড়ের নিয়ম, বিলম্ব ফি আর কার ফি-তে কী দেখা দরকার, এক জায়গায়। শুধু সুপার অ্যাডমিন ও হিসাব বদলাতে পারেন।")}
        actions={
          editable ? (
            <Link href="/fees/plans/new" className={btn.primary}>
              {say("+ New plan", "+ নতুন প্ল্যান")}
            </Link>
          ) : null
        }
      />
      <nav aria-label={say("Parts of fee setup", "ফি সেটআপের ভাগ")} className="flex w-fit max-w-full overflow-x-auto rounded-xl border border-line bg-card p-1">
        {(Object.keys(FEE_TABS) as FeeTab[]).map((t) => (
          <Link
            key={t}
            href={t === "overview" ? "/fees" : `/fees?tab=${t}`}
            aria-current={t === tab ? "page" : undefined}
            className="rounded-lg px-4 py-1.5 text-sm whitespace-nowrap hover:bg-page aria-[current=page]:bg-nav aria-[current=page]:text-white"
          >
            {FEE_TABS[t]}
          </Link>
        ))}
      </nav>
      {done ? <SuccessNotice>{done}</SuccessNotice> : null}

      {tab === "overview" ? <OverviewTab /> : null}
      {tab === "plans" ? (
        <PlansTab
          editable={editable}
          course={UUID.test(one(params.course)) ? one(params.course) : ""}
          status={planStatus(one(params.status))}
          q={one(params.q).trim().slice(0, 60)}
        />
      ) : null}
      {tab === "heads" ? <HeadsTab editable={editable} /> : null}
      {tab === "rules" ? <RulesTab editable={editable} /> : null}
      {tab === "late" ? <LateTab editable={editable} settingsEditable={can(staff.role, "manageSettings")} /> : null}
      {tab === "services" ? <ServicesTab editable={editable} /> : null}
      {tab === "assign" ? (
        <AssignTab
          editable={editable}
          course={UUID.test(one(params.course)) ? one(params.course) : ""}
          batch={UUID.test(one(params.batch)) || one(params.batch) === "none" ? one(params.batch) : ""}
        />
      ) : null}
    </>
  );
}
