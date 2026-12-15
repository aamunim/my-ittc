import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { CollectionReport } from "./collection";
import { DuesReport } from "./dues";

export const metadata: Metadata = { title: "রিপোর্ট" };

const TABS = { collection: "জমা", dues: "বকেয়া" } as const;

export default async function ReportsPage({ searchParams }: PageProps<"/reports">) {
  await requireStaff();
  const sp = await searchParams;
  const tab = sp.tab === "dues" ? "dues" : "collection";
  return (
    <>
      <PageHeader title="রিপোর্ট" subtitle="ড্যাশবোর্ডের একই হিসাব, বিস্তারিত। বাতিল রসিদ আর ইমপোর্ট করা পুরনো হিসাব জমায় ধরা হয় না।" />
      <nav aria-label="রিপোর্টের ভাগ" className="flex gap-1.5 print:hidden">
        {(Object.keys(TABS) as (keyof typeof TABS)[]).map((t) => (
          <Link
            key={t}
            href={t === "collection" ? "/reports" : "/reports?tab=dues"}
            aria-current={t === tab ? "page" : undefined}
            className="rounded-lg border border-line bg-card px-4 py-2 text-sm hover:bg-page aria-[current=page]:border-accent aria-[current=page]:bg-accent aria-[current=page]:text-white"
          >
            {TABS[t]}
          </Link>
        ))}
      </nav>
      {tab === "collection" ? <CollectionReport sp={sp} /> : <DuesReport sp={sp} />}
    </>
  );
}
