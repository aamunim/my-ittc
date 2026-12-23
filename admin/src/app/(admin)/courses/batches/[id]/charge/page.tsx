import type { Metadata } from "next";
import Link from "next/link";
import { addBatchCharge } from "@/app/(admin)/fees/money-actions";
import { BatchChargeForm } from "@/components/fee-forms";
import { Card, Notice, PageHeader, btn } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { CAN } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";
import { say, headLabel } from "@/lib/say";
import { loadBatch } from "../../load-batch";

export function generateMetadata(): Metadata {
  return { title: say("Charge a batch", "ব্যাচে চার্জ") };
}

export default async function BatchChargePage({ params }: PageProps<"/courses/batches/[id]/charge">) {
  await requireRole(CAN.editFees);
  const { id } = await params;
  const supabase = await createClient();
  const b = await loadBatch(supabase, id);
  const back = `/students?batch=${b.id}&status=all`;

  const [heads, active, all] = await Promise.all([
    supabase.from("fee_heads").select("id, code, name_bn, name_en, default_amount").eq("active", true).order("sort_order").order("name_bn"),
    supabase.from("students").select("id", { count: "exact", head: true }).eq("batch_id", b.id).eq("status", "active"),
    supabase.from("students").select("id", { count: "exact", head: true }).eq("batch_id", b.id),
  ]);
  for (const r of [heads, active, all]) if (r.error) throw new Error(r.error.message);
  const activeCount = active.count ?? 0;

  return (
    <>
      <PageHeader
        title={say("Charge the whole batch", "পুরো ব্যাচের উপর চার্জ")}
        subtitle={`${b.courses?.name ?? ""} › ${b.name}`}
        actions={
          <Link href="/courses" className={btn.secondary}>
            {say("← Courses and batches", "← কোর্স ও ব্যাচ")}
          </Link>
        }
      />
      {activeCount === 0 ? (
        <Notice tone="warn">{say("This batch has no active students.", "এই ব্যাচে কোনো চলমান স্টুডেন্ট নেই।")}</Notice>
      ) : (
        <Card className="p-5">
          <BatchChargeForm
            action={addBatchCharge.bind(null, b.id)}
            heads={(heads.data ?? []).filter((h) => h.code !== "OPENING").map((h) => ({ id: h.id, name: headLabel(h), amount: h.default_amount }))}
            activeCount={activeCount}
            otherCount={(all.count ?? 0) - activeCount}
            requestId={crypto.randomUUID()}
            cancelHref={back}
          />
        </Card>
      )}
    </>
  );
}
