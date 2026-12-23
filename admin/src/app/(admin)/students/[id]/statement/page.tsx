import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PrintButton } from "@/app/(admin)/receipts/[id]/print-button";
import { InstitutionHeader } from "@/components/institution-header";
import { btn, inputClass } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { bnDate, bnDateTime, taka, todayDhaka } from "@/lib/format";
import { getInstitution } from "@/lib/institution-load";
import { INSTALLMENT_STATUS, METHOD_NAMES } from "@/lib/labels";
import { parseDate } from "@/lib/money";
import { type StatementEntry, type StatementReceipt, buildStatement, statementWindow } from "@/lib/statement";
import { createClient } from "@/lib/supabase/server";
import { say, headLabel } from "@/lib/say";

export function generateMetadata(): Metadata {
  return { title: say("Statement of account", "হিসাব বিবরণী") };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// A student's account statement on one A4 sheet, for the guardian or the student's file: the
// fee, every payment and discount, the installments and what is still owed.
export default async function StatementPage({ params, searchParams }: PageProps<"/students/[id]/statement">) {
  const staff = await requireStaff();
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const sp = await searchParams;
  let from = parseDate(typeof sp.from === "string" ? sp.from : "") ?? null;
  let to = parseDate(typeof sp.to === "string" ? sp.to : "") ?? null;
  if (from && to && from > to) [from, to] = [to, from];
  const supabase = await createClient();

  const { data: s, error } = await supabase
    .from("students")
    .select("id, student_code, full_name, phone, guardian_name, guardian_phone, admitted_on, courses(name), batches(name)")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!s) notFound();

  const [balance, installments, entries, receipts, heads, lateFees, institution] = await Promise.all([
    supabase.from("student_balances").select("charged, discounted, paid, refunded, balance").eq("student_id", id).maybeSingle(),
    supabase
      .from("installment_balances")
      .select("installment_id, seq, label, due_on, charged, discounted, paid, refunded, balance, status")
      .eq("student_id", id)
      .order("seq"),
    supabase
      .from("ledger_entries")
      .select("id, seq, kind, amount, signed_amount, is_reversal, reverses_id, fee_head_id, installment_id, receipt_id, entry_date, created_at, note")
      .eq("student_id", id)
      .order("seq")
      .limit(5000),
    supabase.from("receipts").select("id, receipt_no, method").eq("student_id", id),
    supabase.from("fee_heads").select("id, name_bn, name_en"),
    supabase.from("late_fee_charges").select("entry_id").eq("student_id", id),
    getInstitution(),
  ]);
  for (const r of [balance, installments, entries, receipts, heads, lateFees]) if (r.error) throw new Error(r.error.message);

  const entryRows = entries.data ?? [];
  const late = new Set((lateFees.data ?? []).map((x) => x.entry_id));
  for (const e of entryRows) if (e.reverses_id && late.has(e.reverses_id)) late.add(e.id);
  const all = buildStatement(
    entryRows as StatementEntry[],
    {
      head: new Map((heads.data ?? []).map((h) => [h.id, headLabel(h)])),
      installment: new Map((installments.data ?? []).filter((i) => i.installment_id).map((i) => [i.installment_id!, i.label ?? ""])),
      receipt: new Map((receipts.data ?? []).map((r) => [r.id, r as StatementReceipt])),
      method: (m) => METHOD_NAMES[m as keyof typeof METHOD_NAMES] ?? m,
    },
    late,
  );
  const { opening, lines } = statementWindow(all, from, to);
  const b = balance.data;
  const due = Number(b?.balance ?? 0);
  const inst = (installments.data ?? []).filter((i) => i.status !== "cancelled");
  const today = todayDhaka();
  const sum = (k: "debit" | "credit") => lines.reduce((t, l) => t + l[k], 0);

  return (
    <div className="flex flex-col gap-5">
      <style>{"@media print { @page { size: A4; margin: 12mm; } }"}</style>
      <div className="flex flex-wrap items-end justify-between gap-3 print:hidden">
        <div>
          <Link href={`/students/${s.id}`} className={`${btn.link} text-sm`}>
            ← {s.full_name}
          </Link>
          <h1 className="text-[26px] font-bold">{say("Statement of account", "হিসাব বিবরণী")}</h1>
        </div>
        <form className="flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1 text-[13px] text-muted">
            {say("From the date", "যে তারিখ থেকে")}
            <input type="date" name="from" defaultValue={from ?? ""} className={inputClass} />
          </label>
          <label className="flex flex-col gap-1 text-[13px] text-muted">
            {say("To the date", "যে তারিখ পর্যন্ত")}
            <input type="date" name="to" defaultValue={to ?? ""} className={inputClass} />
          </label>
          <button type="submit" className={btn.secondary}>
            {say("Show", "দেখান")}
          </button>
          {from || to ? (
            <Link href={`/students/${s.id}/statement`} className={btn.secondary}>
              {say("The whole time", "পুরো সময়")}
            </Link>
          ) : null}
          <PrintButton />
        </form>
      </div>

      <article className="mx-auto w-full max-w-[210mm] max-sm:overflow-x-auto print:overflow-visible rounded-xl border border-line bg-white p-8 text-[13px] text-black shadow-sm print:max-w-none print:rounded-none print:border-0 print:p-0 print:shadow-none">
        <InstitutionHeader institution={institution} />
        <div className="mt-3 flex items-baseline justify-between gap-3">
          <h2 className="text-lg font-bold">{say("Statement of account", "হিসাব বিবরণী")}</h2>
          <div className="text-right text-[12px]">
            {from || to ? say(`${from ? bnDate(from) : "Start"} to ${to ? bnDate(to) : "Today"}`, `${from ? bnDate(from) : "শুরু"} থেকে ${to ? bnDate(to) : "আজ"} পর্যন্ত`) : say("From the start until today", "শুরু থেকে আজ পর্যন্ত")}
            <br />
            {say(`Made on ${bnDate(today)}`, `তৈরি: ${bnDate(today)}`)}
          </div>
        </div>

        <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-1 rounded-lg border border-neutral-300 p-3 [&_dt]:text-neutral-600">
          <div className="flex gap-2">
            <dt>{say("Name:", "নাম:")}</dt>
            <dd className="font-semibold">{s.full_name}</dd>
          </div>
          <div className="flex gap-2">
            <dt>Student ID:</dt>
            <dd className="font-mono font-semibold">{s.student_code}</dd>
          </div>
          <div className="flex gap-2">
            <dt>{say("Course:", "কোর্স:")}</dt>
            <dd>
              {s.courses?.name ?? "—"}
              {s.batches?.name ? ` · ${s.batches.name}` : ""}
            </dd>
          </div>
          <div className="flex gap-2">
            <dt>{say("Admitted:", "ভর্তি:")}</dt>
            <dd>{bnDate(s.admitted_on)}</dd>
          </div>
          <div className="flex gap-2">
            <dt>{say("Guardian:", "অভিভাবক:")}</dt>
            <dd>{s.guardian_name ?? "—"}</dd>
          </div>
          <div className="flex gap-2">
            <dt>{say("Phone:", "ফোন:")}</dt>
            <dd>{s.guardian_phone ?? s.phone ?? "—"}</dd>
          </div>
        </dl>

        <div className="mt-3 grid grid-cols-5 overflow-hidden rounded-lg border border-neutral-300 text-center">
          {[
            [say("Total fee", "মোট ফি"), Number(b?.charged ?? 0)],
            [say("Discount", "ছাড়"), Number(b?.discounted ?? 0)],
            [say("Paid", "জমা"), Number(b?.paid ?? 0)],
            [say("Refund", "ফেরত"), Number(b?.refunded ?? 0)],
            [due < 0 ? say("Paid in advance", "অগ্রিম জমা") : say("Due", "বাকি"), Math.abs(due)],
          ].map(([label, value], i) => (
            <div key={label as string} className={`p-2 ${i ? "border-l border-neutral-300" : ""} ${i === 4 ? "bg-neutral-100" : ""}`}>
              <div className="text-[11px] text-neutral-600">{label}</div>
              <div className={`font-bold ${i === 4 ? "text-[15px]" : ""}`}>{taka(value as number)}</div>
            </div>
          ))}
        </div>

        <h3 className="mt-4 mb-1.5 font-bold">{say("Transaction", "লেনদেন")}</h3>
        <table className="w-full border-collapse [&_td]:border [&_td]:border-neutral-300 [&_td]:px-2 [&_td]:py-1 [&_th]:border [&_th]:border-neutral-300 [&_th]:bg-neutral-100 [&_th]:px-2 [&_th]:py-1 [&_th]:text-left">
          <thead>
            <tr>
              <th>{say("Date", "তারিখ")}</th>
              <th>{say("Details", "বিবরণ")}</th>
              <th className="text-right!">{say("Charged / refunded", "ধার্য / ফেরত")}</th>
              <th className="text-right!">{say("Paid / discounted", "জমা / ছাড়")}</th>
              <th className="text-right!">{say("Due", "বাকি")}</th>
            </tr>
          </thead>
          <tbody>
            {from ? (
              <tr>
                <td className="whitespace-nowrap">{bnDate(from)}</td>
                <td className="italic">{say("Due from before", "আগের বাকি")}</td>
                <td />
                <td />
                <td className="text-right font-semibold whitespace-nowrap">{taka(opening)}</td>
              </tr>
            ) : null}
            {lines.map((l) => (
              <tr key={l.key} className="break-inside-avoid">
                <td className="whitespace-nowrap">{bnDate(l.date)}</td>
                <td>
                  <span className="font-semibold">{l.title}</span>
                  {l.detail ? <span className="text-neutral-700"> · {l.detail}</span> : null}
                </td>
                <td className="text-right whitespace-nowrap">{l.debit ? taka(l.debit) : ""}</td>
                <td className="text-right whitespace-nowrap">{l.credit ? taka(l.credit) : ""}</td>
                <td className="text-right font-semibold whitespace-nowrap">{taka(l.balance)}</td>
              </tr>
            ))}
            {lines.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-3 text-center text-neutral-600">
                  {say("No transactions in this time.", "এই সময়ে কোনো লেনদেন নেই।")}
                </td>
              </tr>
            ) : (
              <tr className="font-bold">
                <td colSpan={2} className="text-right">
                  {say("Total", "মোট")}
                </td>
                <td className="text-right whitespace-nowrap">{taka(sum("debit"))}</td>
                <td className="text-right whitespace-nowrap">{taka(sum("credit"))}</td>
                <td className="text-right whitespace-nowrap">{taka(lines[lines.length - 1].balance)}</td>
              </tr>
            )}
          </tbody>
        </table>

        {inst.length ? (
          <>
            <h3 className="mt-4 mb-1.5 font-bold">{say("Instalments", "কিস্তি")}</h3>
            <table className="w-full border-collapse [&_td]:border [&_td]:border-neutral-300 [&_td]:px-2 [&_td]:py-1 [&_th]:border [&_th]:border-neutral-300 [&_th]:bg-neutral-100 [&_th]:px-2 [&_th]:py-1 [&_th]:text-left">
              <thead>
                <tr>
                  <th>{say("Instalment", "কিস্তি")}</th>
                  <th>{say("Due date", "শেষ তারিখ")}</th>
                  <th className="text-right!">{say("Fee", "ফি")}</th>
                  <th className="text-right!">{say("Discount", "ছাড়")}</th>
                  <th className="text-right!">{say("Paid", "জমা")}</th>
                  <th className="text-right!">{say("Due", "বাকি")}</th>
                  <th>{say("Status", "অবস্থা")}</th>
                </tr>
              </thead>
              <tbody>
                {inst.map((i) => (
                  <tr key={i.installment_id ?? i.seq} className="break-inside-avoid">
                    <td>{i.label ?? "—"}</td>
                    <td className="whitespace-nowrap">{bnDate(i.due_on)}</td>
                    <td className="text-right whitespace-nowrap">{taka(i.charged)}</td>
                    <td className="text-right whitespace-nowrap">{Number(i.discounted) ? taka(i.discounted) : ""}</td>
                    <td className="text-right whitespace-nowrap">{taka(Number(i.paid) - Number(i.refunded))}</td>
                    <td className="text-right font-semibold whitespace-nowrap">{taka(i.balance)}</td>
                    <td>{INSTALLMENT_STATUS[i.status ?? "due"]?.label ?? ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        ) : null}

        <div className="mt-10 flex items-end justify-between gap-6 text-[12px] break-inside-avoid">
          <p className="max-w-[60%] text-neutral-600">
            {say(`This statement is made by computer. Scan the QR on a receipt to check that it is genuine. Made by ${staff.fullName}, ${bnDateTime(new Date())}`, `এই বিবরণী কম্পিউটারে তৈরি। প্রতিটি রসিদের QR স্ক্যান করে তা আসল কি না যাচাই করা যায়। তৈরি করেছেন: ${staff.fullName}, ${bnDateTime(new Date())}`)}
          </p>
          <div className="w-44 border-t border-black pt-1 text-center">{say("Accounts department", "হিসাব বিভাগ")}</div>
        </div>
      </article>
    </div>
  );
}
