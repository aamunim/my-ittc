import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Badge, Card, Notice, PageHeader, Table, btn, inputClass } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { bnDate, bnDateTime, bnNumber, taka } from "@/lib/format";
import { INSTALLMENT_STATUS, METHOD_NAMES, STUDENT_STATUS_NAMES } from "@/lib/labels";
import { CAN } from "@/lib/roles";
import { studentSearchFilter } from "@/lib/search";
import { createClient } from "@/lib/supabase/server";
import { takePayment } from "./actions";
import { PaymentForm } from "./payment-form";

export const metadata: Metadata = { title: "কাউন্টার মোড" };

// Installments listed at the counter; the rest are on the student page.
const SHOWN = 8;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function CounterPage({ searchParams }: PageProps<"/counter">) {
  await requireRole(CAN.takePayment);
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 60) : "";
  const id = typeof sp.id === "string" && UUID.test(sp.id) ? sp.id : null;
  const supabase = await createClient();

  // A search with exactly one match (a scanned code, a phone number) opens that student.
  let matches: { id: string; student_code: string; full_name: string; phone: string | null; status: string }[] = [];
  if (!id && q) {
    const filter = studentSearchFilter(q);
    if (filter) {
      const { data, error } = await supabase
        .from("students")
        .select("id, student_code, full_name, phone, status")
        .or(filter)
        .neq("status", "archived")
        .order("student_code")
        .limit(20);
      if (error) throw new Error(error.message);
      matches = data ?? [];
      if (matches.length === 1) redirect(`/counter?id=${matches[0].id}`);
    }
  }

  return (
    <>
      <PageHeader title="কাউন্টার মোড" subtitle="স্টুডেন্ট খুঁজে বাকি দেখুন, টাকা নিন, রসিদ দিন।" />
      <form action="/counter" className="flex flex-wrap gap-3" role="search">
        <input
          name="q"
          defaultValue={id ? "" : q}
          autoFocus
          placeholder="নাম, স্টুডেন্ট কোড বা ফোন নম্বর; বারকোডও স্ক্যান করা যায়"
          aria-label="স্টুডেন্ট খুঁজুন"
          className={`${inputClass} min-w-0 flex-1`}
        />
        <button type="submit" className={btn.primary}>
          খুঁজুন
        </button>
      </form>
      {id ? (
        <StudentPanel id={id} />
      ) : q ? (
        matches.length === 0 ? (
          <Notice tone="warn">“{q}” দিয়ে কাউকে পাওয়া যায়নি।</Notice>
        ) : (
          <Card className="p-2">
            <Table>
              <thead>
                <tr>
                  <th>কোড</th>
                  <th>নাম</th>
                  <th>ফোন</th>
                  <th>অবস্থা</th>
                </tr>
              </thead>
              <tbody>
                {matches.map((m) => (
                  <tr key={m.id}>
                    <td className="font-mono">
                      <Link href={`/counter?id=${m.id}`} className={btn.link}>
                        {m.student_code}
                      </Link>
                    </td>
                    <td>{m.full_name}</td>
                    <td>{m.phone ?? "—"}</td>
                    <td>{STUDENT_STATUS_NAMES[m.status as keyof typeof STUDENT_STATUS_NAMES] ?? m.status}</td>
                  </tr>
                ))}
              </tbody>
            </Table>
            {matches.length === 20 ? <p className="p-3 text-sm text-muted">প্রথম ২০ জন দেখানো হলো; আরও নির্দিষ্ট করে খুঁজুন।</p> : null}
          </Card>
        )
      ) : null}
    </>
  );
}

async function StudentPanel({ id }: { id: string }) {
  const supabase = await createClient();
  const [student, balance, installments, receipts] = await Promise.all([
    supabase
      .from("students")
      .select("id, student_code, full_name, phone, status, courses(name), batches(name)")
      .eq("id", id)
      .maybeSingle(),
    supabase.from("student_balances").select("balance, paid").eq("student_id", id).maybeSingle(),
    supabase
      .from("installment_balances")
      .select("installment_id, seq, label, due_on, balance, status")
      .eq("student_id", id)
      .gt("balance", 0)
      .order("due_on")
      .order("seq"),
    supabase
      .from("receipts")
      .select("id, receipt_no, kind, amount, method, received_at, cancelled_at")
      .eq("student_id", id)
      .order("received_at", { ascending: false })
      .limit(5),
  ]);
  for (const r of [student, balance, installments, receipts]) if (r.error) throw new Error(r.error.message);
  const s = student.data;
  if (!s) return <Notice tone="warn">স্টুডেন্টকে পাওয়া যায়নি।</Notice>;

  const due = (installments.data ?? []).filter((i) => i.status !== "cancelled");
  const total = Number(balance.data?.balance ?? 0);
  const overdue = due.filter((i) => i.status === "overdue").reduce((t, i) => t + Number(i.balance), 0);
  const last = (receipts.data ?? []).find((r) => r.kind === "payment" && !r.cancelled_at);

  return (
    <>
      <Card className="flex flex-wrap items-center justify-between gap-3 p-5">
        <div>
          <div className="text-lg font-semibold">
            <Link href={`/students/${s.id}`} className={btn.link}>
              {s.full_name}
            </Link>{" "}
            <span className="font-mono text-base text-muted">{s.student_code}</span>
          </div>
          <div className="text-sm text-muted">
            {s.courses?.name ?? "কোর্স নেই"}
            {s.batches?.name ? ` › ${s.batches.name}` : ""}
            {s.phone ? ` · ${s.phone}` : ""}
          </div>
        </div>
        {s.status === "archived" ? (
          <Badge tone="bad">আর্কাইভ</Badge>
        ) : overdue > 0 ? (
          <Badge tone="warn">মেয়াদ পার {taka(overdue)}</Badge>
        ) : null}
      </Card>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Card className="p-4">
          <div className="text-[13px] text-muted">মোট বাকি</div>
          <div className="text-2xl font-bold">{taka(total)}</div>
        </Card>
        <Card className="p-4">
          <div className="text-[13px] text-muted">মেয়াদ পার</div>
          <div className={`text-2xl font-bold ${overdue > 0 ? "text-warn" : ""}`}>{taka(overdue)}</div>
        </Card>
        <Card className="p-4">
          <div className="text-[13px] text-muted">শেষ জমা</div>
          <div className="text-2xl font-bold">{last ? taka(last.amount) : "—"}</div>
          {last ? <div className="text-[13px] text-muted">{bnDate(last.received_at)}</div> : null}
        </Card>
      </div>

      {s.status === "archived" ? (
        <Notice tone="warn">আর্কাইভ করা স্টুডেন্টের টাকা নেওয়া যায় না।</Notice>
      ) : total <= 0 ? (
        <Notice tone="ok">কোনো বাকি নেই।</Notice>
      ) : (
        <Card className="p-5">
          <PaymentForm
            action={takePayment.bind(null, s.id)}
            due={total}
            installments={due.map((i) => ({ id: i.installment_id!, label: `${i.label} · বাকি ${taka(i.balance)}` }))}
            requestId={crypto.randomUUID()}
          />
        </Card>
      )}

      {due.length > 0 ? (
        <Card className="p-2">
          <Table>
            <thead>
              <tr>
                <th>কিস্তি</th>
                <th>শেষ তারিখ</th>
                <th className="text-right">বাকি</th>
                <th>অবস্থা</th>
              </tr>
            </thead>
            <tbody>
              {due.slice(0, SHOWN).map((i) => (
                <tr key={i.installment_id}>
                  <td>{i.label}</td>
                  <td className="whitespace-nowrap">{bnDate(i.due_on)}</td>
                  <td className="text-right">{taka(i.balance)}</td>
                  <td>
                    <Badge tone={INSTALLMENT_STATUS[i.status ?? ""]?.tone ?? "neutral"}>
                      {INSTALLMENT_STATUS[i.status ?? ""]?.label ?? i.status}
                    </Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
          {due.length > SHOWN ? (
            <p className="px-3 py-2 text-sm text-muted">
              আরও {bnNumber(due.length - SHOWN)}টি কিস্তিতে বাকি আছে;{" "}
              <Link href={`/students/${s.id}`} className={btn.link}>
                সব দেখুন
              </Link>
              ।
            </p>
          ) : null}
        </Card>
      ) : null}

      {(receipts.data ?? []).length > 0 ? (
        <Card className="p-2">
          <h2 className="px-3 pt-2 font-semibold">সাম্প্রতিক রসিদ</h2>
          <Table>
            <tbody>
              {(receipts.data ?? []).map((r) => (
                <tr key={r.id}>
                  <td className="font-mono">
                    <Link href={`/receipts/${r.id}`} className={btn.link}>
                      {r.receipt_no}
                    </Link>
                  </td>
                  <td>{bnDateTime(r.received_at)}</td>
                  <td>{METHOD_NAMES[r.method]}</td>
                  <td className="text-right">{taka(r.amount)}</td>
                  <td>{r.cancelled_at ? <Badge tone="bad">বাতিল</Badge> : r.kind === "refund" ? <Badge>রিফান্ড</Badge> : null}</td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Card>
      ) : null}
    </>
  );
}
