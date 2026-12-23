import Link from "next/link";
import { Badge, Card, btn } from "@/components/ui";
import { bnDate, bnDateTime, bnNumber, taka } from "@/lib/format";
import { INTEGRITY_CHECKS, type IntegrityProblem, integrityCounts, integrityProblems } from "@/lib/money-safety";
import { say } from "@/lib/say";
import { CheckNowButton } from "./check-now-button";

export type IntegrityRun = { run_at: string; run_by: string | null; ok: boolean; counts: unknown; problems: unknown };

function Problem({ p, names }: { p: IntegrityProblem; names: Map<string, string> }) {
  switch (p.check) {
    case "receipts":
      return (
        <>
          {say("Receipt ", "রসিদ ")}
          <Link href={`/receipts/${p.receipt_id}`} className={btn.link}>
            {p.receipt_no}
          </Link>
          {say(`: ${taka(p.expected)} on the receipt, ${taka(p.found)} in the ledger.`, `: রসিদে ${taka(p.expected)}, খাতায় ${taka(p.found)}।`)}
        </>
      );
    case "reversals":
      return (
        <>
          {say("A reversed entry in the ledger does not match its original. ", "খাতার একটি উল্টো এন্ট্রি আসলটির সাথে মেলে না। ")}
          <Link href={`/students/${p.student_id}`} className={btn.link}>
            {say("Student's account →", "স্টুডেন্টের হিসাব →")}
          </Link>
        </>
      );
    case "cash": {
      const who = names.get(p.staff_id) ?? say("A staff member", "একজন স্টাফ");
      const parts: string[] = [];
      if (Number(p.difference) < 0) parts.push(say(`${taka(-Number(p.difference))} short`, `${taka(-Number(p.difference))} কম ছিল`));
      if (Number(p.difference) > 0) parts.push(say(`${taka(p.difference)} over`, `${taka(p.difference)} বেশি ছিল`));
      if (Number(p.cash_in) !== Number(p.cash_in_now) || Number(p.cash_out) !== Number(p.cash_out_now))
        parts.push(say(`The day's cash changed after it was closed (then ${taka(Number(p.cash_in) - Number(p.cash_out))}, now ${taka(Number(p.cash_in_now) - Number(p.cash_out_now))})`, `দিন শেষ করার পর সেদিনের নগদ হিসাব বদলেছে (তখন ${taka(Number(p.cash_in) - Number(p.cash_out))}, এখন ${taka(Number(p.cash_in_now) - Number(p.cash_out_now))})`));
      return (
        <>
          {say(`${bnDate(p.day)}, at the closing of ${who}: ${parts.join("; ")}.`, `${bnDate(p.day)}, ${who}-এর দিনশেষে ${parts.join("; ")}।`)}
        </>
      );
    }
    case "guards":
      return <>{say(`The guard “${p.trigger}” is off or missing. Tell the developer at once.`, `পাহারা “${p.trigger}” বন্ধ বা নেই। ডেভেলপারকে এখনই জানান।`)}</>;
    case "gaps":
      return (
        <>
          {say(`There is no receipt with the number ${p.from_no === p.to_no ? p.from_no : `${p.from_no} – ${p.to_no}`}. `, `রসিদ নম্বর ${p.from_no === p.to_no ? p.from_no : `${p.from_no} – ${p.to_no}`}-এর কোনো রসিদ নেই। `)}
          <Link href={`/receipts/register?series=${p.series_id}&year=${p.year}`} className={btn.link}>
            {say("Register →", "রেজিস্টার →")}
          </Link>
        </>
      );
  }
}

// The latest nightly check of the books, and a button to run it now.
export function IntegrityCard({ run, names }: { run: IntegrityRun | null; names: Map<string, string> }) {
  const counts = integrityCounts(run?.counts);
  const problems = integrityProblems(run?.problems);
  return (
    <section id="integrity" className="flex flex-col gap-2">
      <h2 className="text-base font-semibold">{say("The nightly check of the accounts", "রাতের হিসাব যাচাই")}</h2>
      <Card className="flex flex-col gap-3 p-4">
        <p className="text-sm">
          {run ? (
            <>
              {say(`Last check: ${bnDateTime(run.run_at)}${run.run_by ? ` (${names.get(run.run_by) ?? "run by hand"})` : ""} · `, `শেষ যাচাই: ${bnDateTime(run.run_at)}${run.run_by ? ` (${names.get(run.run_by) ?? "হাতে চালানো"})` : ""} · `)}
              {run.ok ? <Badge tone="ok">{say("Everything matches", "সব মিলেছে")}</Badge> : <Badge tone="bad">{say("Something does not match", "গরমিল আছে")}</Badge>}
            </>
          ) : (
            say("No check yet. It runs by itself every night at 2 AM.", "এখনো কোনো যাচাই হয়নি। প্রতি রাত ২টায় নিজে থেকে চলে।")
          )}
        </p>
        {run ? (
          <ul className="divide-y divide-line rounded-xl border border-line text-sm">
            {INTEGRITY_CHECKS.map((c) => (
              <li key={c.key} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                <span>{c.label}</span>
                {counts[c.key] === 0 ? <Badge tone="ok">{say("OK", "ঠিক")}</Badge> : <Badge tone={c.key === "cash" ? "warn" : "bad"}>{c.problem(counts[c.key])}</Badge>}
              </li>
            ))}
          </ul>
        ) : null}
        {problems.length ? (
          <ul className="flex flex-col gap-1.5 rounded-xl bg-bad-soft p-3 text-sm text-ink">
            {problems.slice(0, 30).map((p, i) => (
              <li key={i}>
                <Problem p={p} names={names} />
              </li>
            ))}
            {problems.length > 30 ? <li className="text-muted">{say(`${bnNumber(problems.length - 30)} more…`, `আরও ${bnNumber(problems.length - 30)}টি…`)}</li> : null}
          </ul>
        ) : null}
        <p className="text-[13px] text-muted">
          {say("It runs by itself every night at 2 AM: every receipt is compared with the ledger, every reversed entry with its original, the cash counted in the last 7 days with the accounts, and the guards against changing the ledger are checked. If something does not match, the dashboard shows a red mark.", "প্রতি রাত ২টায় নিজে থেকে চলে: প্রতিটি রসিদের টাকা খাতার এন্ট্রির সাথে, উল্টো এন্ট্রি আসলটির সাথে, গত ৭ দিনের দিনশেষের ক্যাশ গোনা হিসাবের সাথে মেলানো হয়, আর খাতা বদল ঠেকানোর পাহারাগুলো চালু আছে কিনা দেখা হয়। গরমিল থাকলে ড্যাশবোর্ডে লাল দাগ ওঠে।")}
        </p>
        <div>
          <CheckNowButton />
        </div>
      </Card>
    </section>
  );
}
