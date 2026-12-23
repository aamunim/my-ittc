import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { giveStudentDiscount } from "@/app/(admin)/fees/money-actions";
import { DiscountForm } from "@/components/fee-forms";
import { Card, Notice, PageHeader, btn } from "@/components/ui";
import { countsAsDirectReduction } from "@/lib/approvals";
import { headDues, ruleKind } from "@/lib/discount-rules";
import { requireRole } from "@/lib/auth";
import { todayDhaka } from "@/lib/format";
import { addDays } from "@/lib/money";
import { CAN } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";
import { say, headLabel } from "@/lib/say";

export function generateMetadata(): Metadata {
  return { title: say("Discount", "ডিসকাউন্ট") };
}

export default async function StudentDiscountPage({ params }: PageProps<"/students/[id]/discount">) {
  await requireRole(CAN.approve);
  const { id } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) notFound();
  const supabase = await createClient();
  const { data: s, error } = await supabase
    .from("students")
    .select("id, student_code, full_name, status")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!s) notFound();
  const back = `/students/${s.id}`;
  const header = <PageHeader title={say("Discount", "ডিসকাউন্ট")} subtitle={`${s.student_code} · ${s.full_name}`} />;
  if (s.status === "archived")
    return (
      <>
        {header}
        <Notice tone="warn">{say("Discounts cannot be given to an archived student.", "আর্কাইভ করা স্টুডেন্টকে ডিসকাউন্ট দেওয়া যায় না।")}</Notice>
        <Link href={back} className={btn.secondary}>
          {say("← Student's page", "← স্টুডেন্টের পাতা")}
        </Link>
      </>
    );

  // The same 30-day window as give_discount (today_dhaka() - 30, exclusive).
  const since = addDays(todayDhaka(), -29);
  const [balance, installments, heads, settings, recent, rules, lines] = await Promise.all([
    supabase.from("student_balances").select("balance").eq("student_id", s.id).maybeSingle(),
    supabase.from("installment_balances").select("installment_id, label, due_on, balance, seq").eq("student_id", s.id).order("seq"),
    supabase.from("fee_heads").select("id, name_bn, name_en").order("sort_order").order("name_bn"),
    supabase.from("app_settings").select("discount_approval_threshold").maybeSingle(),
    supabase
      .from("ledger_entries")
      .select("kind, is_reversal, approval_id, plan_update_id, amount")
      .eq("student_id", s.id)
      .gte("entry_date", since)
      .in("kind", ["discount", "charge"]),
    supabase
      .from("discount_rules")
      .select("id, name, kind, value, fee_head_id, always_approve")
      .eq("active", true)
      .order("sort_order")
      .order("name"),
    // Every row on the student's account, to work out what is due on each head for the rules.
    supabase.from("ledger_entries").select("fee_head_id, signed_amount").eq("student_id", s.id).limit(1000),
  ]);
  for (const r of [balance, installments, heads, settings, recent, rules, lines]) if (r.error) throw new Error(r.error.message);
  const owed = Number(balance.data?.balance ?? 0);
  const recentDirect = (recent.data ?? []).filter(countsAsDirectReduction).reduce((sum, e) => sum + Number(e.amount), 0);

  return (
    <>
      {header}
      {owed <= 0 ? (
        <>
          <Notice tone="info">{say("This student owes nothing, so there is nothing to discount.", "এই স্টুডেন্টের কোনো বাকি নেই, তাই ডিসকাউন্ট দেওয়ার কিছু নেই।")}</Notice>
          <Link href={back} className={btn.secondary}>
            {say("← Student's page", "← স্টুডেন্টের পাতা")}
          </Link>
        </>
      ) : (
        <Card className="p-5">
          <DiscountForm
            action={giveStudentDiscount.bind(null, s.id)}
            installments={(installments.data ?? []).flatMap((i) =>
              i.installment_id && i.label && i.due_on
                ? [{ id: i.installment_id, label: i.label, due_on: i.due_on, balance: Number(i.balance ?? 0) }]
                : [],
            )}
            heads={(heads.data ?? []).map((h) => ({ id: h.id, name: headLabel(h) }))}
            rules={(rules.data ?? []).map((r) => ({ ...r, kind: ruleKind(r.kind), value: Number(r.value) }))}
            dues={headDues(lines.data ?? [], owed)}
            balance={owed}
            threshold={Number(settings.data?.discount_approval_threshold ?? 2000)}
            recentDirect={recentDirect}
            requestId={crypto.randomUUID()}
            cancelHref={back}
          />
        </Card>
      )}
    </>
  );
}
