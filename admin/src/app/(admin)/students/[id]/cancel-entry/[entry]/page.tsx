import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cancelLedgerEntry } from "@/app/(admin)/fees/money-actions";
import { CancelEntryForm } from "@/components/fee-forms";
import { Card, Notice, PageHeader, btn } from "@/components/ui";
import { countsAsDirectReduction, discountNeedsApproval, isCancellable, lineDue } from "@/lib/approvals";
import { requireRole } from "@/lib/auth";
import { feeActionError } from "@/lib/fee-errors";
import { bnDate, taka, todayDhaka } from "@/lib/format";
import { ENTRY_KIND_NAMES } from "@/lib/labels";
import { addDays } from "@/lib/money";
import { CAN } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";
import { say, headLabel } from "@/lib/say";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function generateMetadata(): Metadata {
  return { title: say("Cancel an entry", "এন্ট্রি বাতিল") };
}

export default async function CancelEntryPage({ params }: PageProps<"/students/[id]/cancel-entry/[entry]">) {
  await requireRole(CAN.approve);
  const { id, entry } = await params;
  if (!UUID.test(id) || !UUID.test(entry)) notFound();
  const supabase = await createClient();
  const [student, found] = await Promise.all([
    supabase.from("students").select("id, student_code, full_name, status").eq("id", id).maybeSingle(),
    supabase
      .from("ledger_entries")
      .select("id, kind, amount, is_reversal, fee_head_id, installment_id, entry_date, note")
      .eq("id", entry)
      .eq("student_id", id)
      .maybeSingle(),
  ]);
  for (const r of [student, found]) if (r.error) throw new Error(r.error.message);
  const s = student.data;
  const e = found.data;
  if (!s || !e) notFound();

  // The same 30-day window as reverse_entry (today_dhaka() - 30, exclusive).
  const since = addDays(todayDhaka(), -29);
  const [reversal, waiting, late, head, installment, line, recent, settings] = await Promise.all([
    supabase.from("ledger_entries").select("id").eq("reverses_id", e.id).limit(1),
    supabase.from("approvals").select("id").eq("entry_id", e.id).eq("status", "pending").limit(1),
    supabase.from("late_fee_charges").select("entry_id").eq("entry_id", e.id).limit(1),
    supabase.from("fee_heads").select("name_bn, name_en").eq("id", e.fee_head_id).maybeSingle(),
    supabase.from("student_installments").select("label").eq("id", e.installment_id).maybeSingle(),
    supabase
      .from("ledger_entries")
      .select("installment_id, fee_head_id, signed_amount")
      .eq("installment_id", e.installment_id)
      .eq("fee_head_id", e.fee_head_id),
    supabase
      .from("ledger_entries")
      .select("kind, is_reversal, approval_id, plan_update_id, amount")
      .eq("student_id", s.id)
      .gte("entry_date", since)
      .in("kind", ["discount", "charge"]),
    supabase.from("app_settings").select("discount_approval_threshold").maybeSingle(),
  ]);
  for (const r of [reversal, waiting, late, head, installment, line, recent, settings]) if (r.error) throw new Error(r.error.message);

  const amount = Number(e.amount);
  const back = `/students/${s.id}?tab=ledger`;
  const threshold = Number(settings.data?.discount_approval_threshold ?? 2000);
  const recentDirect = (recent.data ?? []).filter(countsAsDirectReduction).reduce((sum, r) => sum + Number(r.amount), 0);
  const charge = e.kind === "charge";
  // Why it cannot be done, in the order the database checks.
  const blocked =
    s.status === "archived"
      ? say("Entries of an archived student cannot be cancelled.", "আর্কাইভ করা স্টুডেন্টের এন্ট্রি বাতিল করা যায় না।")
      : !isCancellable(e)
        ? feeActionError({ message: "entry_not_reversible" })
        : (reversal.data ?? []).length > 0
          ? feeActionError({ message: "entry_already_reversed" })
          : (waiting.data ?? []).length > 0
            ? say("A request to cancel this entry is already waiting for approval.", "এই এন্ট্রি বাতিলের একটি অনুরোধ আগেই অনুমোদনের অপেক্ষায় আছে।")
            : charge && lineDue(e, line.data ?? []) < amount
              ? feeActionError({ message: "charge_already_settled" })
              : null;

  return (
    <>
      <PageHeader title={say("Cancel an entry", "এন্ট্রি বাতিল")} subtitle={`${s.student_code} · ${s.full_name}`} />
      <Card className="flex flex-col gap-4 p-5">
        <div className="rounded-xl bg-page px-4 py-3">
          <div className="text-lg font-bold">
            {(late.data ?? []).length > 0 ? say("Late fee", "বিলম্ব ফি") : ENTRY_KIND_NAMES[e.kind]} {taka(amount)}
          </div>
          <div className="text-sm text-muted">
            {[head.data ? headLabel(head.data) : null, installment.data?.label, bnDate(e.entry_date), e.note].filter(Boolean).join(" · ")}
          </div>
        </div>
        {blocked ? (
          <>
            <Notice tone="warn">{blocked}</Notice>
            <Link href={back} className={`${btn.secondary} w-fit`}>
              {say("← Ledger", "← হিসাবের খাতা")}
            </Link>
          </>
        ) : (
          <>
            <p className="text-sm text-muted">
              {charge
                ? say(
                    `The dues go down by ${taka(amount)}. The entry stays in the ledger with an opposite one beside it.`,
                    `বাকি ${taka(amount)} কমবে। এন্ট্রিটা খাতায় থাকবে, পাশে একটা উল্টো এন্ট্রি বসবে।`,
                  )
                : say(
                    `The dues go up by ${taka(amount)} at once. The entry stays in the ledger with an opposite one beside it.`,
                    `বাকি সাথে সাথে ${taka(amount)} বাড়বে। এন্ট্রিটা খাতায় থাকবে, পাশে একটা উল্টো এন্ট্রি বসবে।`,
                  )}
            </p>
            <CancelEntryForm
              action={cancelLedgerEntry.bind(null, s.id, e.id)}
              needsApproval={charge && discountNeedsApproval(amount, recentDirect, threshold)}
              threshold={threshold}
              requestId={crypto.randomUUID()}
              cancelHref={back}
            />
          </>
        )}
      </Card>
    </>
  );
}
