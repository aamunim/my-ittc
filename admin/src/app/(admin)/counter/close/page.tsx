import type { Metadata } from "next";
import Link from "next/link";
import { Icon } from "@/components/icons";
import { btn } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { DENOMINATIONS, verdict } from "@/lib/cash-close";
import { bnDate, bnNumber, bnTime, taka, todayDhaka } from "@/lib/format";
import { purposeName } from "@/lib/labels";
import { splitByPurpose } from "@/lib/other-pay";
import { CAN, can } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";
import { plural, say } from "@/lib/say";
import { CloseForm } from "./close-form";

export function generateMetadata(): Metadata {
  return { title: say("Close the day's cash", "দিন শেষে ক্যাশ মেলানো") };
}

export default async function CashClosePage() {
  const staff = await requireRole(CAN.takePayment);
  const everyone = can(staff.role, "approve");
  const supabase = await createClient();
  const [today, list, papers] = await Promise.all([
    supabase.rpc("my_cash_today"),
    // Accounts and super admin see everyone's; others, by RLS, only their own.
    supabase
      .from("cash_closings")
      .select("id, staff_id, day, opening, cash_in, cash_out, expected, counted, notes, note, closed_at, papers_total, papers_checked, staff(full_name)")
      .order("day", { ascending: false })
      .order("closed_at", { ascending: false })
      .limit(60),
    // Today's receipts of mine and whether their office copy was checked.
    supabase
      .from("receipts")
      .select("id, kind, purpose, amount, receipt_paper_checks(receipt_id)")
      .eq("received_by", staff.id)
      .is("cancelled_at", null)
      .is("import_batch_id", null)
      .gte("received_at", `${todayDhaka()}T00:00:00+06:00`)
      .limit(1000),
  ]);
  if (papers.error) throw new Error(papers.error.message);
  const paperRows = papers.data ?? [];
  const paperTotal = paperRows.length;
  const paperDone = paperRows.filter((r) => r.receipt_paper_checks).length;
  if (today.error) throw new Error(today.error.message);
  if (list.error) throw new Error(list.error.message);
  const t = today.data as { cash_in: number; cash_out: number; receipts: number };
  const rows = list.data ?? [];

  // Today's closing so far, if any, fills the form again.
  const mine = rows.find((r) => r.staff_id === staff.id && r.day === todayDhaka());
  const start: Record<string, string> = {};
  if (mine) {
    const notes = (mine.notes ?? {}) as Record<string, number>;
    start.opening = String(mine.opening);
    for (const d of DENOMINATIONS) if (notes[`${d}`]) start[`n${d}`] = String(notes[`${d}`]);
    if (notes.loose) start.loose = String(notes.loose);
    start.note = mine.note ?? "";
  }

  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[24px] font-bold">{say("Close the day's cash", "দিন শেষে ক্যাশ মেলানো")}</h1>
          <p className="text-muted">
            {bnDate(todayDhaka())} · {staff.fullName}
            {mine ? say(` · Sent once today at ${bnTime(mine.closed_at)}`, ` · আজ ${bnTime(mine.closed_at)}-এ একবার জমা দেওয়া হয়েছে`) : ""}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/bank" className={btn.secondary}>
            {say("Bank deposits", "ব্যাংকে জমা")}
          </Link>
          <Link href="/counter" className={btn.secondary}>
            {say("← Back to the counter", "← কাউন্টারে ফিরুন")}
          </Link>
        </div>
      </header>

      <Link
        href="/counter/papers"
        className={`flex flex-wrap items-center gap-4 rounded-[20px] border p-4 hover:border-accent ${
          paperTotal > 0 && paperDone === paperTotal ? "border-ok/30 bg-ok-soft/50" : "border-line bg-card"
        }`}
      >
        <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-accent-soft text-accent">
          <Icon name="scan" className="size-6" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[16px] font-semibold">{say("Match the office copies of receipts", "রসিদের অফিস কপি মেলান")}</span>
          <span className="text-[13.5px] text-muted">
            {paperTotal === 0
              ? say("No receipts yet today.", "আজ এখনো কোনো রসিদ নেই।")
              : paperDone === paperTotal
                ? say(`All the papers of today's ${bnNumber(paperTotal)} ${plural(bnNumber(paperTotal), "receipt", "receipts")} match ✓`, `আজকের ${bnNumber(paperTotal)}টি রসিদের সব কাগজ মিলেছে ✓`)
                : say(`Papers of ${bnNumber(paperDone)} of today's ${bnNumber(paperTotal)} ${plural(bnNumber(paperTotal), "receipt", "receipts")} match, ${bnNumber(paperTotal - paperDone)} to go. Match them with the scanner.`, `আজকের ${bnNumber(paperTotal)}টি রসিদের ${bnNumber(paperDone)}টির কাগজ মিলেছে, ${bnNumber(paperTotal - paperDone)}টি বাকি। স্ক্যানার দিয়ে মিলিয়ে নিন।`)}
          </span>
        </span>
        {paperTotal > 0 ? (
          <span className="h-2 w-32 overflow-hidden rounded-full bg-page" aria-hidden>
            <span className="block h-full rounded-full bg-ok" style={{ width: `${Math.round((paperDone / paperTotal) * 100)}%` }} />
          </span>
        ) : null}
        <span className="text-[14px] font-semibold text-accent">{say("Match →", "মেলান →")}</span>
      </Link>

      <section aria-label={say("What today's money was for", "আজকের টাকা কিসের")} className="grid gap-3 sm:grid-cols-3">
        {splitByPurpose(paperRows.map((r) => ({ purpose: r.purpose, kind: r.kind, amount: Number(r.amount) }))).map((x) => (
          <Link key={x.purpose} href={`/receipts?purpose=${x.purpose}&from=${todayDhaka()}&to=${todayDhaka()}&staff=${staff.id}`} className="rounded-[20px] border border-line bg-card px-4 py-3 hover:border-accent">
            <span className="text-[13px] text-muted">{purposeName(x.purpose)}</span>
            <b className="block text-[20px]">{taka(x.net)}</b>
            <span className="text-[12.5px] text-muted">{say(`${bnNumber(x.count)} ${plural(bnNumber(x.count), "receipt", "receipts")}`, `${bnNumber(x.count)}টি রসিদ`)}</span>
          </Link>
        ))}
        <p className="text-[12.5px] text-muted sm:col-span-3">{say("By every method, refunds taken off. The cash below is counted together.", "সব মাধ্যম মিলিয়ে, ফেরত বাদে। নিচের নগদ একসাথেই গোনা হয়।")}</p>
      </section>

      <CloseForm today={{ cashIn: Number(t.cash_in), cashOut: Number(t.cash_out), receipts: Number(t.receipts) }} start={start} />

      <section className="rounded-[20px] border border-line bg-card p-5">
        <h2 className="text-[16px] font-semibold">{everyone ? say("Everyone's closings", "সবার ক্যাশ মেলানো") : say("My earlier closings", "আমার আগের ক্যাশ মেলানো")}</h2>
        <p className="mb-2 text-[13px] text-muted">{say("The last 60", "শেষ ৬০টি")}</p>
        {rows.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-[14px]">
              <thead className="text-left text-[12.5px] text-muted">
                <tr className="border-b border-line">
                  <th className="py-2 pr-3 font-normal">{say("Day", "দিন")}</th>
                  {everyone ? <th className="py-2 pr-3 font-normal">{say("Who", "কে")}</th> : null}
                  <th className="py-2 pr-3 text-right font-normal">{say("Should be", "থাকার কথা")}</th>
                  <th className="py-2 pr-3 text-right font-normal">{say("Counted", "গোনা")}</th>
                  <th className="py-2 pr-3 text-right font-normal">{say("Difference", "পার্থক্য")}</th>
                  <th className="py-2 pr-3 text-right font-normal">{say("Paper", "কাগজ")}</th>
                  <th className="py-2 font-normal">{say("Note", "নোট")}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const v = verdict(Number(r.counted), Number(r.expected));
                  return (
                    <tr key={r.id} className="border-b border-dashed border-line last:border-0">
                      <td className="py-2 pr-3 whitespace-nowrap">
                        {bnDate(r.day)}
                        <span className="block text-[12px] text-muted">{bnTime(r.closed_at)}</span>
                      </td>
                      {everyone ? <td className="py-2 pr-3">{r.staff?.full_name ?? "—"}</td> : null}
                      <td className="py-2 pr-3 text-right whitespace-nowrap">{taka(r.expected)}</td>
                      <td className="py-2 pr-3 text-right whitespace-nowrap">{taka(r.counted)}</td>
                      <td className="py-2 pr-3 text-right whitespace-nowrap">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[12.5px] font-semibold ${
                            v.tone === "ok" ? "bg-ok-soft text-ok" : v.tone === "short" ? "bg-bad-soft text-bad" : "bg-warn-soft text-warn"
                          }`}
                        >
                          {v.tone === "ok" ? say("Matched", "মিলেছে") : `${taka(v.amount)} ${v.tone === "short" ? say("less", "কম") : say("more", "বেশি")}`}
                        </span>
                      </td>
                      <td className="py-2 pr-3 text-right text-[13px] whitespace-nowrap">
                        {r.papers_total === null ? (
                          <span className="text-muted">—</span>
                        ) : (
                          <span className={r.papers_checked === r.papers_total ? "text-ok" : "text-warn"}>
                            {bnNumber(r.papers_checked ?? 0)}/{bnNumber(r.papers_total)}
                          </span>
                        )}
                      </td>
                      <td className="py-2 text-[13px] text-muted">{r.note ?? ""}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-sm text-muted">{say("Nobody has closed the cash yet.", "এখনো কেউ ক্যাশ মেলায়নি।")}</p>
        )}
      </section>
    </>
  );
}
