import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { addStudentCharge } from "@/app/(admin)/fees/money-actions";
import { StudentChargeForm } from "@/components/fee-forms";
import { Card, Notice, PageHeader, btn } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { CAN } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";
import { say, headLabel } from "@/lib/say";

export function generateMetadata(): Metadata {
  return { title: say("Add a charge", "চার্জ যোগ") };
}

export default async function StudentChargePage({ params }: PageProps<"/students/[id]/charge">) {
  await requireRole(CAN.editFees);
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
  const header = <PageHeader title={say("Add a charge", "চার্জ যোগ")} subtitle={`${s.student_code} · ${s.full_name}`} />;
  if (s.status === "archived")
    return (
      <>
        {header}
        <Notice tone="warn">{say("Charges cannot be added to an archived student.", "আর্কাইভ করা স্টুডেন্টের হিসাবে চার্জ যোগ করা যায় না।")}</Notice>
        <Link href={back} className={btn.secondary}>
          {say("← Student's page", "← স্টুডেন্টের পাতা")}
        </Link>
      </>
    );

  const [heads, installments] = await Promise.all([
    supabase.from("fee_heads").select("id, code, name_bn, name_en, default_amount").eq("active", true).order("sort_order").order("name_bn"),
    supabase.from("student_installments").select("id, label, due_on, seq").eq("student_id", s.id).order("seq"),
  ]);
  if (heads.error) throw new Error(heads.error.message);
  if (installments.error) throw new Error(installments.error.message);

  return (
    <>
      {header}
      <p className="text-sm text-muted">{say("A one-time fee outside the plan, such as an exam fee or ID card.", "প্ল্যানের বাইরের একবারের ফি, যেমন পরীক্ষার ফি বা আইডি কার্ড।")}</p>
      <Card className="p-5">
        <StudentChargeForm
          action={addStudentCharge.bind(null, s.id)}
          heads={(heads.data ?? []).filter((h) => h.code !== "OPENING").map((h) => ({ id: h.id, name: headLabel(h), amount: h.default_amount }))}
          installments={(installments.data ?? []).map((i) => ({ id: i.id, label: i.label, due_on: i.due_on }))}
          requestId={crypto.randomUUID()}
          cancelHref={back}
        />
      </Card>
    </>
  );
}
