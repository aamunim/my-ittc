import Link from "next/link";
import { btn } from "@/components/ui";
import { bnNumber, taka } from "@/lib/format";
import type { Preset } from "@/lib/reports";
import { plural, say } from "@/lib/say";
import { loadInsights } from "./insights";
import { Bars, Kpi, Panel, RangeBar } from "./report-parts";
import { CsvButton, PrintReportButton } from "./report-tools";

const n = (x: number | string) => Number(x);

/** Money that did not come in: discounts given, refunds paid and receipts cancelled. */
export async function MoneyReport({ range, preset, today }: { range: { from: string; to: string }; preset: Preset | null; today: string }) {
  const ins = await loadInsights(range.from, range.to);
  const d = ins.discounts;
  const m = ins.money_back;
  const byRule = d.by_rule.reduce((t, r) => t + n(r.amount), 0);
  const byHand = Math.max(0, n(d.given) - byRule);
  const rows = [
    ...d.by_rule.map((r) => ({ label: r.name, value: n(r.amount), note: say(`${bnNumber(r.uses)} ${plural(bnNumber(r.uses), "time", "times")}`, `${bnNumber(r.uses)} বার`) })),
    ...(byHand > 0 ? [{ label: say("Without a rule", "নিয়ম ছাড়া"), value: byHand, note: say("Given by hand", "হাতে দেওয়া") }] : []),
  ];

  return (
    <section className="flex flex-col gap-4">
      <RangeBar
        tab="money"
        range={range}
        preset={preset}
        today={today}
        tools={
          <>
            <CsvButton
              fileName={`chhar-ferot-${range.from}-${range.to}.csv`}
              rows={[
                [say("Item", "বিষয়"), say("Number", "সংখ্যা"), say("Amount", "টাকা")],
                [say("Discounts given", "ডিসকাউন্ট দেওয়া"), n(d.given_count), n(d.given)],
                [say("Discounts cancelled", "ডিসকাউন্ট বাতিল"), "", n(d.reversed)],
                ...d.by_rule.map((r) => [say(`Rule: ${r.name}`, `নিয়ম: ${r.name}`), n(r.uses), n(r.amount)]),
                [say("Discounts without a rule", "নিয়ম ছাড়া ডিসকাউন্ট"), "", byHand],
                [say("Refund", "রিফান্ড"), n(m.refund_count), n(m.refunded)],
                [say("Cancelled receipts", "বাতিল রিসিট"), n(m.cancelled_count), n(m.cancelled)],
              ]}
            />
            <PrintReportButton />
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi
          dark
          label={say(`Discounts · ${bnNumber(d.given_count)} ${plural(bnNumber(d.given_count), "entry", "entries")}`, `ডিসকাউন্ট · ${bnNumber(d.given_count)}টি এন্ট্রি`)}
          value={taka(d.given)}
          sub={
            <span className="text-[12.5px] text-white/75">
              {n(d.reversed) > 0 ? say(`${taka(d.reversed)} cancelled later`, `${taka(d.reversed)} পরে বাতিল হয়েছে`) : say("None cancelled", "কোনোটা বাতিল হয়নি")}
            </span>
          }
        />
        <Kpi
          label={say("Given by a rule", "নিয়ম মেনে দেওয়া")}
          value={taka(byRule)}
          sub={<span className="text-[12.5px] text-muted">{say(`Given by hand ${taka(byHand)}`, `হাতে দেওয়া ${taka(byHand)}`)}</span>}
        />
        <Kpi
          label={say(`Refunds · ${bnNumber(m.refund_count)}`, `রিফান্ড · ${bnNumber(m.refund_count)}টি`)}
          value={n(m.refunded) ? `− ${taka(m.refunded)}` : taka(0)}
          tone={n(m.refunded) ? "bad" : undefined}
          sub={<span className="text-[12.5px] text-muted">{say("Money given back", "টাকা ফেরত দেওয়া হয়েছে")}</span>}
        />
        <Kpi
          label={say("Cancelled receipts", "বাতিল রিসিট")}
          value={bnNumber(m.cancelled_count)}
          sub={<span className="text-[12.5px] text-muted">{say(`${taka(m.cancelled)} in all, cancelled in this time`, `মোট ${taka(m.cancelled)}, এই সময়ে বাতিল`)}</span>}
        />
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Panel title={say("How much discount by which rule", "কোন নিয়মে কত ছাড়")}>
          {rows.length > 0 ? <Bars rows={rows} format={taka} /> : <p className="text-muted">{say("No discount was given in this time.", "এই সময়ে কোনো ডিসকাউন্ট দেওয়া হয়নি।")}</p>}
          <p className="mt-3 text-[12.5px] text-muted">
            {say("Rules are counted by the amounts approved. Discounts waiting or refused are not counted.", "নিয়মের হিসাব অনুমোদিত টাকায়। অনুমোদনের অপেক্ষায় থাকা বা নাকচ হওয়া ছাড় ধরা হয়নি।")}
          </p>
        </Panel>
        <Panel title={say("See also", "আরও দেখুন")}>
          <ul className="grid gap-2 text-[14.5px]">
            <li>
              <Link href="/approvals?tab=done" className={btn.link}>
                {say("History of approvals →", "অনুমোদনের ইতিহাস →")}
              </Link>
              <div className="text-[12.5px] text-muted">{say("Who asked for which discount, refund or cancellation, and who gave it", "কে কোন ছাড়, ফেরত বা বাতিল চেয়েছেন আর কে দিয়েছেন")}</div>
            </li>
            <li>
              <Link href={`/reports?from=${range.from}&to=${range.to}`} className={btn.link}>
                {say("All receipts of this time →", "এই সময়ের সব রিসিট →")}
              </Link>
              <div className="text-[12.5px] text-muted">{say("In the Collection tab, with refunds", "আদায়ের ট্যাবে, ফেরতসহ")}</div>
            </li>
          </ul>
        </Panel>
      </div>
    </section>
  );
}
