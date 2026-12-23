import type { Metadata } from "next";
import Link from "next/link";
import { Badge, Card, EmptyState, PageHeader, Table, btn, inputClass } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { type CashDay, DEPOSIT_MAX_DAYS_BACK, daysSinceDeposit, readBankRange } from "@/lib/bank";
import { bnDate, bnDateTime, bnNumber, taka, todayDhaka } from "@/lib/format";
import { addDays } from "@/lib/money";
import { CAN, can } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";
import { plural, say } from "@/lib/say";
import { AccountForm, CancelDeposit, CashBookStartForm, DepositForm } from "./bank-forms";

export function generateMetadata(): Metadata {
  return { title: say("Bank deposits", "ব্যাংকে জমা") };
}

type Book = {
  from: string;
  to: string;
  book_from: string | null;
  opening: number;
  in_hand_before: number;
  in_hand_now: number;
  days: CashDay[];
  last_deposit: { deposit_date: string; amount: number; account: string } | null;
};

// Where the counter's cash went: the cash the office should hold, each day's cash in and out,
// and the deposit slips taken to the bank.
export default async function BankPage({ searchParams }: PageProps<"/bank">) {
  const staff = await requireRole(CAN.takePayment);
  const today = todayDhaka();
  const range = readBankRange(await searchParams, today);
  const supabase = await createClient();
  const [book, accounts, deposits, people] = await Promise.all([
    supabase.rpc("cash_book", { p_from: range.from, p_to: range.to }),
    supabase.from("bank_accounts").select("id, name, account_hint, active").order("sort_order").order("name"),
    supabase
      .from("bank_deposits")
      .select("id, account_id, deposit_date, amount, slip_no, note, created_by, created_at, cancelled_at, cancelled_by, cancel_reason")
      .gte("deposit_date", range.from)
      .lte("deposit_date", range.to)
      .order("deposit_date", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(500),
    supabase.from("staff").select("user_id, full_name"),
  ]);
  for (const r of [book, accounts, deposits, people]) if (r.error) throw new Error(r.error.message);
  const b = book.data as unknown as Book;
  const accountRows = accounts.data ?? [];
  const accountName = new Map(accountRows.map((a) => [a.id, a.name]));
  const who = new Map((people.data ?? []).map((p) => [p.user_id, p.full_name]));
  const live = accountRows.filter((a) => a.active);
  const inHand = Number(b.in_hand_now);
  const since = daysSinceDeposit(b.last_deposit?.deposit_date ?? null, inHand, today);
  const days = [...b.days].reverse();
  const total = (k: "cash_in" | "cash_out" | "deposited") => b.days.reduce((t, d) => t + Number(d[k]), 0);
  const canManage = can(staff.role, "approve");
  const depositRows = deposits.data ?? [];

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={say("Bank deposits", "ব্যাংকে জমা")}
        subtitle={say("When and how much of the counter's cash went to the bank, and how much should be in the office now.", "কাউন্টারের নগদ কবে কত ব্যাংকে গেল, আর অফিসে এখন কত নগদ থাকার কথা।")}
        actions={
          <Link href="/counter/close" className={btn.secondary}>
            {say("Close the day's cash", "দিনশেষে ক্যাশ মেলানো")}
          </Link>
        }
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <Card className="p-4">
          <div className="text-[13px] text-muted">{say("Cash that should be in the office now", "অফিসে এখন নগদ থাকার কথা")}</div>
          <div className={`text-[26px] font-bold ${inHand < 0 ? "text-bad" : ""}`}>{taka(inHand)}</div>
          <div className="text-[12.5px] text-muted">
            {say(`Cash collected − cash refunded − bank deposits${b.book_from ? `, since ${bnDate(b.book_from)} (starting with ${taka(b.opening)})` : ""}`, `নগদ আদায় − নগদ ফেরত − ব্যাংকে জমা${b.book_from ? `, ${bnDate(b.book_from)} থেকে (শুরুতে ${taka(b.opening)})` : ""}`)}
          </div>
          {inHand < 0 ? <div className="mt-1 text-[13px] text-bad">{say("More has been deposited than collected. Please check the deposits.", "আদায়ের চেয়ে বেশি জমা লেখা হয়েছে। জমাগুলো আবার দেখুন।")}</div> : null}
        </Card>
        <Card className="p-4">
          <div className="text-[13px] text-muted">{say("Last bank deposit", "শেষ ব্যাংক জমা")}</div>
          {b.last_deposit ? (
            <>
              <div className="text-[22px] font-bold">{taka(b.last_deposit.amount)}</div>
              <div className="text-[12.5px] text-muted">
                {bnDate(b.last_deposit.deposit_date)} · {b.last_deposit.account}
              </div>
              {since !== null && since >= 3 ? (
                <div className="mt-1">
                  <Badge tone="warn">{say(`No cash deposited for ${bnNumber(since)} ${plural(bnNumber(since), "day", "days")}`, `${bnNumber(since)} দিন ধরে নগদ জমা হয়নি`)}</Badge>
                </div>
              ) : null}
            </>
          ) : (
            <div className="text-[15px] text-muted">{say("No deposit entered yet", "এখনো কোনো জমা লেখা হয়নি")}</div>
          )}
        </Card>
        <Card className="p-4">
          <div className="text-[13px] text-muted">
            {bnDate(range.from)} – {bnDate(range.to)}
          </div>
          <div className="mt-1 grid grid-cols-3 gap-2 text-center">
            <div>
              <div className="text-[12px] text-muted">{say("Cash collected", "নগদ আদায়")}</div>
              <div className="font-bold">{taka(total("cash_in"))}</div>
            </div>
            <div>
              <div className="text-[12px] text-muted">{say("Cash refunded", "নগদ ফেরত")}</div>
              <div className="font-bold">{taka(total("cash_out"))}</div>
            </div>
            <div>
              <div className="text-[12px] text-muted">{say("To the bank", "ব্যাংকে")}</div>
              <div className="font-bold">{taka(total("deposited"))}</div>
            </div>
          </div>
        </Card>
      </div>

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <Card className="p-5">
          <h2 className="mb-3 text-[16.5px] font-bold">{say("New deposit", "নতুন জমা")}</h2>
          {live.length ? (
            <DepositForm accounts={live} today={today} minDate={addDays(today, -DEPOSIT_MAX_DAYS_BACK)} inHand={inHand} />
          ) : (
            <p className="text-sm text-muted">
              {canManage ? say("First add the college's bank account below.", "আগে নিচে প্রতিষ্ঠানের ব্যাংক অ্যাকাউন্ট যোগ করুন।") : say("No bank account has been added yet. Ask the accounts department.", "এখনো কোনো ব্যাংক অ্যাকাউন্ট যোগ হয়নি। হিসাব বিভাগকে বলুন।")}
            </p>
          )}
        </Card>

        <section className="flex flex-col gap-2.5">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <h2 className="text-[16.5px] font-bold">{say("Cash day by day", "দিনভিত্তিক নগদ")}</h2>
            <form className="flex flex-wrap items-end gap-2">
              <input type="date" name="from" defaultValue={range.from} max={today} aria-label={say("From the date", "যে তারিখ থেকে")} className={`${inputClass} h-9 w-auto`} />
              <input type="date" name="to" defaultValue={range.to} max={today} aria-label={say("To the date", "যে তারিখ পর্যন্ত")} className={`${inputClass} h-9 w-auto`} />
              <button type="submit" className={`${btn.secondary} h-9`}>
                {say("Show", "দেখান")}
              </button>
            </form>
          </div>
          {days.length ? (
            <Table>
              <thead>
                <tr>
                  <th>{say("Day", "দিন")}</th>
                  <th className="text-right!">{say("Cash collected", "নগদ আদায়")}</th>
                  <th className="text-right!">{say("Cash refunded", "নগদ ফেরত")}</th>
                  <th className="text-right!">{say("Bank deposits", "ব্যাংকে জমা")}</th>
                  <th className="text-right!">{say("In hand at the day's end", "দিনশেষে হাতে")}</th>
                </tr>
              </thead>
              <tbody>
                {days.map((d) => (
                  <tr key={d.day}>
                    <td className="whitespace-nowrap">
                      {bnDate(d.day)}
                      {d.day === today ? <span className="ml-1 text-[12px] text-muted">{say("(today)", "(আজ)")}</span> : null}
                    </td>
                    <td className="text-right whitespace-nowrap">{Number(d.cash_in) ? taka(d.cash_in) : "—"}</td>
                    <td className="text-right whitespace-nowrap">{Number(d.cash_out) ? taka(d.cash_out) : "—"}</td>
                    <td className="text-right whitespace-nowrap text-ok">{Number(d.deposited) ? taka(d.deposited) : "—"}</td>
                    <td className={`text-right font-semibold whitespace-nowrap ${Number(d.in_hand) < 0 ? "text-bad" : ""}`}>{taka(d.in_hand)}</td>
                  </tr>
                ))}
              </tbody>
            </Table>
          ) : (
            <Card className="p-4 text-sm text-muted">{say("This is before the cash account starts.", "এই সময়টা নগদের হিসাব শুরুর আগে।")}</Card>
          )}
        </section>
      </div>

      <section className="flex flex-col gap-2.5">
        <h2 className="text-[16.5px] font-bold">{say("Deposits", "জমার তালিকা")}</h2>
        {depositRows.length ? (
          <Table>
            <thead>
              <tr>
                <th>{say("Date", "তারিখ")}</th>
                <th>{say("Account", "অ্যাকাউন্ট")}</th>
                <th className="text-right!">{say("Amount", "টাকা")}</th>
                <th>{say("Slip · note", "স্লিপ · নোট")}</th>
                <th>{say("Entered by", "লিখেছেন")}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {depositRows.map((d) => (
                <tr key={d.id} className={d.cancelled_at ? "text-muted" : ""}>
                  <td className="whitespace-nowrap">{bnDate(d.deposit_date)}</td>
                  <td>{accountName.get(d.account_id) ?? "—"}</td>
                  <td className={`text-right font-semibold whitespace-nowrap ${d.cancelled_at ? "line-through" : ""}`}>{taka(d.amount)}</td>
                  <td>
                    {[d.slip_no ? say(`Slip ${d.slip_no}`, `স্লিপ ${d.slip_no}`) : "", d.note ?? ""].filter(Boolean).join(" · ") || "—"}
                    {d.cancelled_at ? (
                      <div className="text-[12.5px] text-bad">
                        {say("Cancelled: ", "বাতিল: ")}{d.cancel_reason} ({who.get(d.cancelled_by ?? "") ?? "—"}, {bnDateTime(d.cancelled_at)})
                      </div>
                    ) : null}
                  </td>
                  <td className="whitespace-nowrap">
                    {who.get(d.created_by) ?? "—"}
                    <div className="text-[12px] text-muted">{bnDateTime(d.created_at)}</div>
                  </td>
                  <td>
                    {d.cancelled_at ? (
                      <Badge tone="bad">{say("Cancelled", "বাতিল")}</Badge>
                    ) : canManage && (d.created_by !== staff.id || staff.role === "super_admin") ? (
                      <CancelDeposit id={d.id} />
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        ) : (
          <EmptyState art="money" title={say("No bank deposit in this time", "এই সময়ে কোনো ব্যাংক জমা নেই")}>
            {say("After taking money to the bank, enter the slip's details in the form above.", "ব্যাংকে টাকা দিয়ে এলে ওপরের ফর্মে স্লিপের তথ্য লিখুন।")}
          </EmptyState>
        )}
      </section>

      {canManage ? (
        <section className="grid grid-cols-1 items-start gap-5 lg:grid-cols-2">
          <Card className="p-5">
            <h2 className="mb-1 text-[16.5px] font-bold">{say("Bank accounts", "ব্যাংক অ্যাকাউন্ট")}</h2>
            <p className="mb-3 text-[13px] text-muted">{say("An account cannot be deleted; close it when it is not needed.", "অ্যাকাউন্ট মোছা যায় না; দরকার না থাকলে বন্ধ করুন।")}</p>
            <div className="flex flex-col gap-4">
              {accountRows.map((a) => (
                <details key={a.id} className="rounded-xl border border-line px-3 py-2">
                  <summary className="cursor-pointer text-[15px]">
                    {a.name}
                    {a.account_hint ? <span className="text-muted"> ({a.account_hint})</span> : null}
                    {a.active ? null : (
                      <>
                        {" "}
                        <Badge>{say("Off", "বন্ধ")}</Badge>
                      </>
                    )}
                  </summary>
                  <div className="pt-3">
                    <AccountForm account={a} />
                  </div>
                </details>
              ))}
              <div className="border-t border-line pt-3">
                <h3 className="mb-2 text-[14px] font-semibold">{say("New account", "নতুন অ্যাকাউন্ট")}</h3>
                <AccountForm />
              </div>
            </div>
          </Card>
          {can(staff.role, "manageSettings") ? (
            <Card className="p-5">
              <h2 className="mb-1 text-[16.5px] font-bold">{say("When the cash account starts", "নগদের হিসাব কবে থেকে")}</h2>
              <p className="mb-3 text-[13px] text-muted">
                {say("If cash from before MY ITTC has already gone to the bank, enter the day you began keeping accounts here and the cash in hand that morning. Receipts from before that day are not counted here.", "MY ITTC চালুর আগের নগদ যদি আগেই ব্যাংকে গিয়ে থাকে, যে দিন থেকে হিসাব রাখা শুরু করলেন সেই দিন আর সেদিন সকালে হাতে থাকা নগদ দিন। তার আগের রসিদ এখানে গোনা হবে না।")}
              </p>
              <CashBookStartForm from={b.book_from} opening={Number(b.opening)} />
            </Card>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
