import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { FormAutoSubmit, SlashToSearch } from "@/components/form-autosubmit";
import { Icon } from "@/components/icons";
import { Badge, EmptyState, Notice, PageHeader, Table, btn, inputClass } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { bnDate, bnDateTime, bnNumber, taka } from "@/lib/format";
import {
  GATEWAYS,
  type Gateway,
  ONLINE_STATES,
  type OnlineOverview,
  type OnlineState,
  applyOnlineFilters,
  gatewayName,
  hasOnlineFilters,
  needsAttention,
  onlineHref,
  readOnlineParams,
  standing,
} from "@/lib/online-payments";
import { can } from "@/lib/roles";
import { plural, say } from "@/lib/say";
import { createClient } from "@/lib/supabase/server";
import { ONLINE_SELECT, onlineSearch } from "./load";
import { OnlineRecheck, ResolveMismatch } from "./recheck";

export function generateMetadata(): Metadata {
  return { title: say("Online payments", "অনলাইন পেমেন্ট") };
}

const PAGE_SIZE = 50;

function Total({ label, value, note, href, active, bad = false }: { label: string; value: string; note?: string; href: string; active: boolean; bad?: boolean }) {
  return (
    <Link
      href={href}
      aria-current={active ? "true" : undefined}
      className={`rounded-2xl border px-4 py-3 transition hover:shadow-md ${bad ? "border-bad/40 bg-bad-soft text-bad" : "border-line bg-card"} ${active ? "ring-2 ring-accent" : ""}`}
    >
      <div className={`text-[13px] ${bad ? "" : "text-muted"}`}>{label}</div>
      <div className="text-xl font-bold">{value}</div>
      {note ? <div className={`text-[12.5px] ${bad ? "" : "text-muted"}`}>{note}</div> : null}
    </Link>
  );
}

// Every attempt to pay online, newest first: what is paid, what the gateway has not confirmed
// yet (staff can ask it again) and what came in with another amount (the office deals with it).
export default async function OnlinePaymentsPage({ searchParams }: PageProps<"/online-payments">) {
  const staff = await requireStaff();
  const p = readOnlineParams(await searchParams);
  const supabase = await createClient();
  const search = await onlineSearch(supabase, p);

  const list = () =>
    applyOnlineFilters(supabase.from("online_payments").select(ONLINE_SELECT, { count: "exact" }), p, search === "none" ? null : search)
      .order("created_at", { ascending: false })
      .order("id")
      .range((p.page - 1) * PAGE_SIZE, p.page * PAGE_SIZE - 1);
  const [found, totals, people] = await Promise.all([
    search === "none" ? null : list(),
    supabase.rpc("online_payments_overview", { p_from: p.from || undefined, p_to: p.to || undefined }),
    supabase.from("staff").select("user_id, full_name"),
  ]);
  if (found?.status === 416 && p.page > 1) redirect(onlineHref(p, { page: 1 }));
  for (const r of [found, totals, people]) if (r?.error) throw new Error(r.error.message);
  const rows = found?.data ?? [];
  const total = found?.count ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const t = totals.data as unknown as OnlineOverview;
  const names = new Map((people.data ?? []).map((s) => [s.user_id, s.full_name]));
  const canAsk = can(staff.role, "takePayment");
  const canResolve = can(staff.role, "approve");
  const tile = (state: OnlineState) => ({ href: onlineHref(p, { state: p.state === state ? "" : state }), active: p.state === state });
  const times = (n: number) => say(`${bnNumber(n)} ${plural(bnNumber(n), "payment", "payments")}`, `${bnNumber(n)}টি পেমেন্ট`);

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title={say("Online payments", "অনলাইন পেমেন্ট")}
        subtitle={say("Every payment started from the app or a payment link, whether the money came or not.", "অ্যাপ বা পেমেন্ট লিংক থেকে শুরু হওয়া সব পেমেন্ট, টাকা আসুক বা না আসুক।")}
        actions={
          canResolve ? (
            // A file, not a page: no prefetch.
            <a href={onlineHref(p, { page: 1 }, "/online-payments/export")} className={btn.secondary}>
              {say("Excel (CSV)", "Excel (CSV)")}
            </a>
          ) : null
        }
      />

      <section aria-label={say("Totals", "মোট")} className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <Total label={ONLINE_STATES.paid} value={taka(t.paid_amount)} note={`${times(t.paid)}${Number(t.paid_charge) > 0 ? say(` · charge ${taka(t.paid_charge)}`, ` · চার্জ ${taka(t.paid_charge)}`) : ""}`} {...tile("paid")} />
        <Total label={ONLINE_STATES.waiting} value={bnNumber(t.waiting)} note={taka(t.waiting_amount)} {...tile("waiting")} />
        <Total label={ONLINE_STATES.failed} value={bnNumber(t.failed)} note={say("No money taken", "টাকা কাটা হয়নি")} {...tile("failed")} />
        {/* Counted whatever the days, so its link leaves the days out too. */}
        <Total
          label={ONLINE_STATES.mismatch}
          value={bnNumber(t.mismatch)}
          note={t.mismatch > 0 ? say("The office has to look", "অফিসকে দেখতে হবে") : say("Nothing to look at", "দেখার কিছু নেই")}
          bad={t.mismatch > 0}
          href={p.state === "mismatch" ? "/online-payments" : "/online-payments?state=mismatch"}
          active={p.state === "mismatch"}
        />
      </section>

      {p.state === "mismatch" && t.mismatch > 0 ? (
        <Notice tone="warn">
          {say(
            "Money came in for these, but not the amount asked for, so no receipt was made. Find the payment in the gateway's own panel. Then take it at the counter with the gateway's ID as the reference, or give the money back from the gateway's panel. Write here what was done.",
            "এগুলোতে টাকা এসেছে, কিন্তু যত চাওয়া হয়েছিল তত নয়। তাই রসিদ হয়নি। গেটওয়ের নিজের প্যানেলে পেমেন্টটা মিলিয়ে নিন। তারপর গেটওয়ের ID রেফারেন্স দিয়ে কাউন্টারে জমা নিন, অথবা গেটওয়ের প্যানেল থেকে টাকা ফেরত দিন। কী করলেন এখানে লিখে রাখুন।",
          )}
        </Notice>
      ) : null}
      {p.state === "waiting" && t.waiting > 0 ? (
        <Notice>
          {say(
            "Most of these were left before paying. If a student says the money was cut, check that one with the gateway again: if it was paid, the receipt is made at once.",
            "এর বেশিরভাগই টাকা না দিয়ে ছেড়ে দেওয়া। কোনো ছাত্র টাকা কাটা গেছে বললে তারটা গেটওয়েতে আবার যাচাই করুন: টাকা এসে থাকলে রসিদ তখনই হয়ে যাবে।",
          )}
        </Notice>
      ) : null}

      <form id="online-filters" action="/online-payments" className="flex flex-col gap-3 rounded-2xl border border-line bg-card p-4 print:hidden">
        <FormAutoSubmit formId="online-filters" />
        <SlashToSearch inputId="online-q" />
        <div className="flex flex-wrap gap-2">
          <label className="relative min-w-60 flex-1">
            <span className="sr-only">{say("Search", "খুঁজুন")}</span>
            <Icon name="search" className="pointer-events-none absolute top-3 left-3 size-5 text-muted" />
            <input id="online-q" name="q" defaultValue={p.q} placeholder={say("Student ID, name or phone, or a transaction ID", "স্টুডেন্টের ID, নাম বা ফোন, অথবা ট্রানজেকশন ID")} className={`${inputClass} pl-10`} />
          </label>
          <button type="submit" className={btn.primary}>
            {say("Search", "খুঁজুন")}
          </button>
        </div>
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
          <label className="flex flex-col gap-1 text-[13px] text-muted">
            {say("From the date", "যে তারিখ থেকে")}
            <input type="date" name="from" defaultValue={p.from} className={inputClass} />
          </label>
          <label className="flex flex-col gap-1 text-[13px] text-muted">
            {say("To the date", "যে তারিখ পর্যন্ত")}
            <input type="date" name="to" defaultValue={p.to} className={inputClass} />
          </label>
          <label className="flex flex-col gap-1 text-[13px] text-muted">
            {say("Status", "অবস্থা")}
            <select name="state" defaultValue={p.state} className={inputClass}>
              <option value="">{say("All", "সব")}</option>
              {Object.entries(ONLINE_STATES).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-[13px] text-muted">
            {say("Gateway", "গেটওয়ে")}
            <select name="gateway" defaultValue={p.gateway} className={inputClass}>
              <option value="">{say("All", "সব")}</option>
              {Object.entries(GATEWAYS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
        </div>
        {hasOnlineFilters(p) ? (
          <div className="text-sm">
            <Link href="/online-payments" className={btn.link}>
              {say("Clear all filters", "সব ফিল্টার মুছুন")}
            </Link>
          </div>
        ) : null}
      </form>

      {rows.length === 0 ? (
        <EmptyState art="search" title={hasOnlineFilters(p) ? say("No payment fits this search", "এই খোঁজে কোনো পেমেন্ট নেই") : say("No online payments yet", "এখনো কোনো অনলাইন পেমেন্ট নেই")}>
          {say("Payments show here as soon as a student starts one.", "ছাত্র পেমেন্ট শুরু করলেই এখানে দেখা যাবে।")}
        </EmptyState>
      ) : (
        <>
          <p className="text-sm text-muted">
            {say(`${times(total)} in all`, `মোট ${times(total)}`)}
            {pages > 1 ? say(` · page ${bnNumber(p.page)} / ${bnNumber(pages)}`, ` · পাতা ${bnNumber(p.page)} / ${bnNumber(pages)}`) : ""}
          </p>
          <Table>
            <thead>
              <tr>
                <th scope="col">{say("Time", "সময়")}</th>
                <th scope="col">{say("Student", "স্টুডেন্ট")}</th>
                <th scope="col" className="text-right!">
                  {say("Amount", "টাকা")}
                </th>
                <th scope="col">{say("Status", "অবস্থা")}</th>
                <th scope="col">{say("Details", "বিবরণ")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((o) => {
                const s = standing(o);
                return (
                  <tr key={o.id} className="align-top">
                    <td className="whitespace-nowrap">
                      {bnDateTime(o.created_at)}
                      <div className="text-xs text-muted">{o.source === "app" ? say("App", "অ্যাপ") : say("Payment link", "পেমেন্ট লিংক")}</div>
                    </td>
                    <td>
                      <Link href={`/students/${o.student_id}?tab=receipts`} className={`${btn.link} font-medium`}>
                        {o.students?.full_name}
                      </Link>
                      <div className="text-xs text-muted">{o.students?.student_code}</div>
                    </td>
                    <td className="text-right font-semibold whitespace-nowrap">
                      {taka(o.amount)}
                      {Number(o.charge) > 0 ? <div className="text-xs font-normal text-muted">{say(`+ charge ${taka(o.charge)}`, `+ চার্জ ${taka(o.charge)}`)}</div> : null}
                    </td>
                    <td>
                      <div className="flex flex-wrap gap-1">
                        <Badge tone={s.tone}>{s.label}</Badge>
                        {o.risk_level === 1 ? <Badge tone="warn">{say("Risky", "ঝুঁকিপূর্ণ")}</Badge> : null}
                      </div>
                    </td>
                    <td className="text-sm">
                      {o.receipt_id && o.receipts ? (
                        <div>
                          <Link href={`/receipts/${o.receipt_id}`} className={`${btn.link} font-mono font-semibold`}>
                            {o.receipts.receipt_no}
                          </Link>
                          {o.receipts.cancelled_at ? <span className="text-bad"> {say("(receipt cancelled)", "(রসিদ বাতিল)")}</span> : null}
                        </div>
                      ) : null}
                      <div className="text-[13px] text-muted">
                        {[gatewayName(o.gateway), o.card_type].filter(Boolean).join(" · ")}
                        <div className="font-mono text-xs break-all">{[o.tran_id, o.val_id ?? o.gateway_txn_id, o.bank_tran_id].filter(Boolean).join(" · ")}</div>
                        {o.note ? <div>{o.note}</div> : null}
                      </div>
                      {o.mismatch_at ? (
                        <div className={`mt-1 rounded-lg px-3 py-2 text-[13px] ${needsAttention(o) ? "bg-bad-soft text-bad" : "bg-page text-ink"}`}>
                          <div>
                            {say(
                              `Asked for ${taka(Number(o.amount) + Number(o.charge))}, came in ${bnNumber(Number(o.mismatch_amount ?? 0))} ${o.mismatch_currency ?? ""} on ${bnDateTime(o.mismatch_at)}`,
                              `চাওয়া হয়েছিল ${taka(Number(o.amount) + Number(o.charge))}, এসেছে ${bnNumber(Number(o.mismatch_amount ?? 0))} ${o.mismatch_currency ?? ""}, ${bnDateTime(o.mismatch_at)}`,
                            )}
                          </div>
                          {o.mismatch_ref ? <div className="font-mono text-xs break-all">{o.mismatch_ref}</div> : null}
                          {o.resolved_at ? (
                            <div className="mt-1">
                              {o.resolved_note}
                              <span className="text-muted">
                                {" · "}
                                {o.resolved_by ? (names.get(o.resolved_by) ?? say("Unknown", "অজানা")) : ""} {bnDate(o.resolved_at)}
                              </span>
                            </div>
                          ) : canResolve ? (
                            <ResolveMismatch id={o.id} />
                          ) : null}
                        </div>
                      ) : null}
                      {o.status !== "paid" && !o.mismatch_at && canAsk ? <OnlineRecheck tranId={o.tran_id} gateway={o.gateway as Gateway} studentId={o.student_id} /> : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
          {pages > 1 ? (
            <nav aria-label={say("Page", "পাতা")} className="flex items-center justify-center gap-2 print:hidden">
              {p.page > 1 ? (
                <Link href={onlineHref(p, { page: p.page - 1 })} className={btn.secondary}>
                  {say("Previous page", "আগের পাতা")}
                </Link>
              ) : null}
              <span className="px-2 text-sm text-muted">
                {bnNumber(p.page)} / {bnNumber(pages)}
              </span>
              {p.page < pages ? (
                <Link href={onlineHref(p, { page: p.page + 1 })} className={btn.secondary}>
                  {say("Next page", "পরের পাতা")}
                </Link>
              ) : null}
            </nav>
          ) : null}
        </>
      )}
    </div>
  );
}
