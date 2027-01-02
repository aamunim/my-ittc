import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Icon } from "@/components/icons";
import { SuccessNotice } from "@/components/toast";
import { Notice, btn } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { tallyByMethod } from "@/lib/counter";
import { bnDate, bnNumber, bnTime, taka, todayDhaka } from "@/lib/format";
import { METHOD_NAMES, STUDENT_STATUS_NAMES, purposeName } from "@/lib/labels";
import { type PriceApproval, formerDetails } from "@/lib/other-pay";
import { photoLinks } from "@/lib/photo";
import { CAN, can } from "@/lib/roles";
import { studentSearchFilter } from "@/lib/search";
import { createClient } from "@/lib/supabase/server";
import { say } from "@/lib/say";
import { takePayment } from "./actions";
import { CounterDesk } from "./counter-desk";
import { CounterKeys } from "./counter-keys";
import { FormerDetailsForm, FormerForm, OldDueForm, RemoveDueForm } from "./former-forms";
import { removeOldDue, saveOldDue, takeOldDue, takeServices } from "./other-actions";
import { OldDueDesk, ServiceDesk } from "./other-desk";

export function generateMetadata(): Metadata {
  return { title: say("Counter mode", "কাউন্টার মোড") };
}

// Installments shown as tiles; the rest are on the student page.
const SHOWN = 8;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const card = "rounded-[20px] border border-line bg-card";

const DONE: Record<string, string> = {
  get asked() {
    return say("Sent for approval. Once it is approved, take the money here.", "অনুমোদনে পাঠানো হয়েছে। অনুমোদন হলে এখান থেকেই টাকা নিন।");
  },
  get former() {
    return say("The former student is saved. Now take the money.", "পুরোনো ছাত্র সেভ হয়েছে। এবার টাকা নিন।");
  },
  get due() {
    return say("The earlier dues are written.", "পূর্বের বকেয়া লেখা হয়েছে।");
  },
  get corrected() {
    return say("The details are corrected.", "তথ্য ঠিক করা হয়েছে।");
  },
  get removed() {
    return say("The earlier dues are removed.", "পূর্বের বকেয়া মুছে দেওয়া হয়েছে।");
  },
};

export default async function CounterPage({ searchParams }: PageProps<"/counter">) {
  const staff = await requireRole(CAN.takePayment);
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 60) : "";
  const id = typeof sp.id === "string" && UUID.test(sp.id) ? sp.id : null;
  const first = typeof sp.first === "string" && UUID.test(sp.first) ? sp.first : null;
  const service = sp.for === "service";
  const done = typeof sp.done === "string" && Object.hasOwn(DONE, sp.done) ? DONE[sp.done] : null;
  const addOld = !id && sp.new === "old";
  const supabase = await createClient();

  // A search with exactly one match (a scanned code, a phone number) opens that student.
  let matches: { id: string; student_code: string; full_name: string; phone: string | null; status: string; former: boolean }[] = [];
  if (!id && !addOld && q) {
    const filter = studentSearchFilter(q);
    if (filter) {
      const { data, error } = await supabase
        .from("students")
        .select("id, student_code, full_name, phone, status, former")
        .or(filter)
        // Former students are archived for every list but this one.
        .or("status.neq.archived,former.is.true")
        .order("student_code")
        .limit(20);
      if (error) throw new Error(error.message);
      matches = data ?? [];
      if (matches.length === 1) redirect(`/counter?id=${matches[0].id}`);
    }
  }

  // What this cashier took today, for the till card and the "again" list.
  const [{ data: mine, error: mineError }, drawer] = await Promise.all([
    supabase
      .from("receipts")
      .select("id, amount, method, received_at, students(id, full_name)")
      .eq("kind", "payment")
      .eq("received_by", staff.id)
      .is("cancelled_at", null)
      .is("import_batch_id", null)
      .gte("received_at", `${todayDhaka()}T00:00:00+06:00`)
      .order("received_at", { ascending: false })
      .limit(500),
    supabase.rpc("my_cash_today"),
  ]);
  if (mineError) throw new Error(mineError.message);
  if (drawer.error) throw new Error(drawer.error.message);
  // Cash given back leaves the drawer too, as when the day is closed.
  const cash = drawer.data as unknown as { cash_in: number; cash_out: number };
  const cashBack = Number(cash.cash_out);
  const tally = tallyByMethod((mine ?? []).map((r) => ({ amount: Number(r.amount), method: r.method })));
  // Each student once, with their latest payment (the rows are newest first).
  const seen = new Set<string>();
  const again = (mine ?? []).filter((r) => r.students && !seen.has(r.students.id) && seen.add(r.students.id)).slice(0, 6);

  return (
    <>
      <CounterKeys />
      <header className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-[24px] font-bold">{say("Counter mode", "কাউন্টার মোড")}</h1>
          <p className="text-muted">{say("Find the student or scan the ID card, take the money, give the receipt.", "স্টুডেন্ট খুঁজুন বা আইডি কার্ড স্ক্যান করুন, টাকা নিন, রসিদ দিন।")}</p>
        </div>
        <p className="hidden flex-wrap gap-x-3 text-[12.5px] text-muted lg:flex" aria-label={say("Keyboard shortcuts", "কীবোর্ড শর্টকাট")}>
          <Kbd k="/">{say("Search", "খুঁজুন")}</Kbd>
          <Kbd k="F1–F4">{say("Method", "মাধ্যম")}</Kbd>
          <Kbd k={say("1–9", "১–৯")}>{say("Instalment", "কিস্তি")}</Kbd>
          <Kbd k="Ctrl ↵">{say("Take payment", "টাকা নিন")}</Kbd>
          <Kbd k="Esc">{say("Next person", "পরের জন")}</Kbd>
        </p>
      </header>

      <div className="grid items-start gap-4 xl:grid-cols-[250px_minmax(0,1fr)_350px] xl:[grid-template-areas:'left_head_pay''left_inst_pay''left_rest_pay']">
        {/* Below xl the till and the "again" list go to the end, under the student. */}
        <div className="contents xl:flex xl:flex-col xl:gap-3.5 xl:[grid-area:left] xl:row-span-3">
          <form action="/counter" role="search" className="order-first flex xl:order-none items-center gap-2 rounded-2xl border-2 border-accent bg-card px-3 shadow-[0_6px_18px_#4f46e522]">
            <Icon name="search" className="size-5 shrink-0 text-accent" />
            <input
              id="counter-search"
              name="q"
              defaultValue={id ? "" : q}
              autoFocus={!id}
              placeholder={say("Name, code, phone or barcode", "নাম, কোড, ফোন বা বারকোড")}
              aria-label={say("Find a student", "স্টুডেন্ট খুঁজুন")}
              autoComplete="off"
              className="h-12 min-w-0 flex-1 bg-transparent text-[15px]"
              style={{ outline: "none" }}
            />
          </form>

          <div className="order-last grid gap-3.5 sm:grid-cols-2 xl:order-none xl:grid-cols-1">
            <div className="rounded-[20px] bg-linear-160 from-nav to-[#312e81] px-4 py-3.5 text-white">
              <div className="text-[13px] text-nav-muted">{say("At my counter today", "আজ আমার কাউন্টারে")}</div>
              <div className="text-[26px] leading-tight font-bold">{taka(tally.total)}</div>
              <ul className="mt-1.5 text-[12.5px] text-nav-ink">
                {tally.byMethod.map((m) => (
                  <li key={m.method} className="flex justify-between border-t border-dashed border-white/15 py-1">
                    <span>{m.method === "cash" && !cashBack ? say("Cash (should be in the drawer)", "নগদ (ড্রয়ারে থাকার কথা)") : METHOD_NAMES[m.method as keyof typeof METHOD_NAMES]}</span>
                    <span>{taka(m.amount)}</span>
                  </li>
                ))}
                {cashBack ? (
                  <>
                    <li className="flex justify-between border-t border-dashed border-white/15 py-1">
                      <span>{say("Cash refunded", "নগদ ফেরত")}</span>
                      <span>−{taka(cashBack)}</span>
                    </li>
                    <li className="flex justify-between border-t border-dashed border-white/15 py-1 font-semibold">
                      <span>{say("Should be in the drawer", "ড্রয়ারে থাকার কথা")}</span>
                      <span>{taka(Number(cash.cash_in) - cashBack)}</span>
                    </li>
                  </>
                ) : null}
                <li className="flex justify-between border-t border-dashed border-white/15 py-1">
                  <span>{say("Receipts", "রসিদ")}</span>
                  <span>{say(`${bnNumber(tally.count)}`, `${bnNumber(tally.count)}টি`)}</span>
                </li>
              </ul>
              <Link href="/counter/close" className="mt-2 flex items-center justify-center gap-1.5 rounded-xl bg-white/10 py-1.5 text-[13px] font-semibold hover:bg-white/20">
                <Icon name="cash" className="size-4" />{say(" Close the day's cash →", " দিন শেষে ক্যাশ মেলান →")}
              </Link>
            </div>

            {again.length > 0 ? (
              <div className={`${card} px-3 py-3`}>
                <h2 className="px-1 text-[14.5px] font-semibold">{say("Whom I took money from today", "আজ যাদের টাকা নিয়েছি")}</h2>
                <ul className="mt-1">
                  {again.map((r) => (
                    <li key={r.id}>
                      <Link href={`/counter?id=${r.students!.id}`} className="flex items-center gap-2.5 rounded-xl px-1.5 py-1.5 hover:bg-page">
                        <span className="grid size-8 shrink-0 place-items-center rounded-[10px] bg-accent-soft font-bold text-accent">{[...r.students!.full_name.trim()][0]}</span>
                        <span className="min-w-0 leading-tight">
                          <span className="block truncate text-sm">{r.students!.full_name}</span>
                          <span className="text-[12px] text-muted">
                            {taka(r.amount)} · {METHOD_NAMES[r.method]} · {bnTime(r.received_at)}
                          </span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        </div>

        {id ? (
          <StudentDesk id={id} first={first} canDiscount={can(staff.role, "approve")} service={service} dues={sp.for === "due"} done={done} superAdmin={staff.role === "super_admin"} canSetServices={can(staff.role, "editFees")} />
        ) : addOld ? (
          <section className={`${card} p-5 xl:col-span-2 xl:[grid-area:head]`}>
            <h2 className="text-lg font-bold">{say("A former student", "পুরোনো ছাত্র")}</h2>
            <p className="mb-4 text-[14px] text-muted">
              {say("For somebody who left before MY ITTC and is not in the database. They are saved once and found by their mobile number next time. They are not counted among the students, and get no SMS and no sign-in.", "যিনি MY ITTC-র আগেই পড়া শেষ করেছেন, ডাটাবেসে নেই। একবার সেভ করলে পরে মোবাইল নম্বর দিয়েই পাওয়া যাবে। ছাত্রসংখ্যা, বকেয়ার তালিকা, SMS বা লগইন কোথাও তিনি আসবেন না।")}
            </p>
            <FormerForm phone={/^[০-৯0-9+ -]+$/.test(q) ? q : ""} name={/[০-৯0-9]/.test(q) ? "" : q} requestId={crypto.randomUUID()} />
          </section>
        ) : (
          <div className="xl:col-span-2 xl:[grid-area:head]">
            {q ? (
              matches.length === 0 ? (
                <div className="flex flex-col items-start gap-3">
                  <div className="w-full">
                    <Notice tone="warn">{say(`Nobody found for “${q}”.`, `“${q}” দিয়ে কাউকে পাওয়া যায়নি।`)}</Notice>
                  </div>
                  <Link href={`/counter?new=old&q=${encodeURIComponent(q)}`} className={btn.secondary}>
                    {say("+ Add as a former student", "+ পুরোনো ছাত্র হিসেবে যোগ করুন")}
                  </Link>
                </div>
              ) : (
                <div className={`${card} p-2`}>
                  <ul>
                    {matches.map((m) => (
                      <li key={m.id}>
                        <Link href={`/counter?id=${m.id}`} className="flex items-center gap-3 rounded-xl px-3 py-2.5 hover:bg-page">
                          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-accent-soft font-bold text-accent">{[...m.full_name.trim()][0]}</span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate">{m.full_name}</span>
                            <span className="text-[13px] text-muted">
                              <span className="font-mono">{m.student_code}</span>
                              {m.phone ? ` · ${m.phone}` : ""}
                            </span>
                          </span>
                          <span className="text-[13px] text-muted">{m.former ? say("Former student", "পুরোনো ছাত্র") : (STUDENT_STATUS_NAMES[m.status as keyof typeof STUDENT_STATUS_NAMES] ?? m.status)}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                  {matches.length === 20 ? <p className="p-3 text-sm text-muted">{say("The first 20 are shown; search more exactly.", "প্রথম ২০ জন দেখানো হলো; আরও নির্দিষ্ট করে খুঁজুন।")}</p> : null}
                </div>
              )
            ) : (
              <div className={`${card} grid place-items-center px-6 py-16 text-center`}>
                <span className="grid size-16 place-items-center rounded-2xl bg-accent-soft text-accent">
                  <Icon name="card" className="size-8" />
                </span>
                <p className="mt-3 text-lg font-semibold">{say("Scan the student's ID card", "স্টুডেন্টের আইডি কার্ড স্ক্যান করুন")}</p>
                <p className="text-sm text-muted">{say("Or type a name, code or phone number in the box above and press Enter.", "অথবা উপরের ঘরে নাম, কোড বা ফোন নম্বর লিখে Enter চাপুন।")}</p>
                <Link href="/counter?new=old" className={`${btn.secondary} mt-5`}>
                  {say("A former student who is not in the database", "পুরোনো ছাত্র, ডাটাবেসে নেই")}
                </Link>
              </div>
            )}
          </div>
        )}
      </div>
    </>
  );
}

function Kbd({ k, children }: { k: string; children: React.ReactNode }) {
  return (
    <span>
      <kbd className="mr-1 rounded-md border border-b-2 border-line bg-card px-1.5 font-sans">{k}</kbd>
      {children}
    </span>
  );
}

async function StudentDesk({
  id,
  first,
  canDiscount,
  service,
  dues,
  done,
  superAdmin,
  canSetServices,
}: {
  id: string;
  first: string | null;
  canDiscount: boolean;
  service: boolean;
  dues: boolean;
  done: string | null;
  superAdmin: boolean;
  canSetServices: boolean;
}) {
  const supabase = await createClient();
  const [student, balance, installments, receipts, settings, former, oldLeft, services, prices] = await Promise.all([
    supabase
      .from("students")
      .select("id, student_code, full_name, phone, status, former, photo_path, courses(name), batches(name)")
      .eq("id", id)
      .maybeSingle(),
    supabase.from("student_balances").select("charged, discounted, paid, refunded, balance").eq("student_id", id).maybeSingle(),
    supabase
      .from("installment_balances")
      .select("installment_id, seq, label, due_on, balance, status")
      .eq("student_id", id)
      .gt("balance", 0)
      .order("due_on")
      .order("seq"),
    supabase
      .from("receipts")
      .select("id, receipt_no, kind, purpose, amount, method, received_at, cancelled_at")
      .eq("student_id", id)
      .order("received_at", { ascending: false })
      .limit(3),
    supabase.from("app_settings").select("online_payment_enabled").maybeSingle(),
    supabase.from("former_students").select("roll, course, session, due_total, due_source, due_by, due_at").eq("student_id", id).maybeSingle(),
    supabase.rpc("former_due_left", { p_student_id: id }),
    supabase.from("services").select("id, name_bn, name_en, price").eq("active", true).order("sort_order").order("name_bn"),
    supabase.rpc("open_price_approvals", { p_student_id: id }),
  ]);
  for (const r of [student, balance, installments, receipts, settings, former, oldLeft, services, prices]) if (r.error) throw new Error(r.error.message);
  const s = student.data;
  if (!s)
    return (
      <div className="xl:col-span-2">
        <Notice tone="warn">{say("The student was not found.", "স্টুডেন্টকে পাওয়া যায়নি।")}</Notice>
      </div>
    );

  const b = balance.data;
  const due = (installments.data ?? []).filter((i) => i.status !== "cancelled");
  // An instalment asked for by another page (an exam's fee) is always among those shown.
  const firstDue = first ? due.find((i) => i.installment_id === first) : undefined;
  const shown = firstDue && due.indexOf(firstDue) >= SHOWN ? [...due.slice(0, SHOWN - 1), firstDue] : due.slice(0, SHOWN);
  const total = Number(b?.balance ?? 0);
  const overdue = due.filter((i) => i.status === "overdue").reduce((t, i) => t + Number(i.balance), 0);
  const last = (receipts.data ?? []).find((r) => r.kind === "payment" && !r.cancelled_at);
  const photo = s.photo_path ? ((await photoLinks(supabase, [s.photo_path])).get(s.photo_path) ?? null) : null;
  const archived = s.status === "archived" && !s.former;
  const f = former.data;
  const left = Number(oldLeft.data ?? 0);
  // With the earlier dues paid, it opens on the other payments; the tab still shows the dues.
  const other = service || (s.former && !dues && f?.due_total != null && left <= 0);
  const writer = f?.due_by ? (await supabase.from("staff").select("full_name").eq("user_id", f.due_by).maybeSingle()).data?.full_name : null;
  const tab = "rounded-xl px-4 py-2 text-[14.5px] font-semibold whitespace-nowrap aria-[current=page]:bg-nav aria-[current=page]:text-white";

  return (
    <>
      <section aria-label={say("Student", "স্টুডেন্ট")} className={`${card} p-4.5 xl:[grid-area:head]`}>
        {done ? (
          <div className="mb-3">
            <SuccessNotice>{done}</SuccessNotice>
          </div>
        ) : null}
        <div className="flex items-center gap-4">
          {photo ? (
            // eslint-disable-next-line @next/next/no-img-element -- a short-lived signed link
            <img src={photo} alt="" className="h-25 w-21 shrink-0 rounded-2xl object-cover" />
          ) : (
            <span className="grid h-25 w-21 shrink-0 place-items-center rounded-2xl bg-linear-160 from-[#cfe3ec] to-[#9cc3d4] text-[32px] font-bold text-white">
              {[...s.full_name.trim()][0]}
            </span>
          )}
          <div className="min-w-0">
            <h2 className="text-[21px] leading-tight font-bold">
              {s.former ? (
                s.full_name
              ) : (
                <Link href={`/students/${s.id}`} className="hover:text-accent">
                  {s.full_name}
                </Link>
              )}{" "}
              <span className="font-mono text-[15px] font-normal whitespace-nowrap text-muted">{s.student_code}</span>
            </h2>
            <p className="text-muted">
              {s.former ? formerDetails(f, say("Roll", "রোল")) || say("Former student", "পুরোনো ছাত্র") : (s.courses?.name ?? say("No course", "কোর্স নেই"))}
              {s.batches?.name ? ` › ${s.batches.name}` : ""}
              {s.phone ? ` · ${s.phone}` : ""}
            </p>
            <div className="mt-1.5 flex flex-wrap gap-1.5 text-[12px]">
              {s.former ? <span className="rounded-full border border-line bg-page px-2.5">{say("Former student", "পুরোনো ছাত্র")}</span> : null}
              {archived ? <span className="rounded-full border border-bad/30 bg-bad-soft px-2.5 text-bad">{say("Archived", "আর্কাইভ")}</span> : null}
              {overdue > 0 ? <span className="rounded-full border border-warn-line bg-warn-soft px-2.5 text-warn">{say(`⚠ Overdue ${taka(overdue)}`, `⚠ মেয়াদ পার ${taka(overdue)}`)}</span> : null}
              {Number(b?.discounted ?? 0) > 0 ? <span className="rounded-full border border-line bg-page px-2.5">{say(`Discount ${taka(b?.discounted)}`, `ডিসকাউন্ট ${taka(b?.discounted)}`)}</span> : null}
              {last ? (
                <span className="rounded-full border border-ok-line bg-ok-soft px-2.5 text-ok">{say(`Last paid ${bnDate(last.received_at)}`, `শেষ জমা ${bnDate(last.received_at)}`)}</span>
              ) : (
                <span className="rounded-full border border-line bg-page px-2.5">{say("Nothing paid yet", "এখনো কোনো জমা নেই")}</span>
              )}
            </div>
          </div>
        </div>
        {s.former ? (
          f?.due_total != null ? (
            <div className="mt-3.5 grid grid-cols-3 gap-2.5">
              <div className="rounded-xl bg-page px-3 py-2">
                <div className="text-[12.5px] text-muted">{say("Earlier dues", "পূর্বের বকেয়া")}</div>
                <div className="text-lg font-bold">{taka(f.due_total)}</div>
              </div>
              <div className="rounded-xl bg-page px-3 py-2">
                <div className="text-[12.5px] text-muted">{say("Paid of it", "তার মধ্যে জমা")}</div>
                <div className="text-lg font-bold">{taka(Number(f.due_total) - left)}</div>
              </div>
              <div className={`rounded-xl px-3 py-2 ${left > 0 ? "bg-warn-soft text-warn" : "bg-ok-soft text-ok"}`}>
                <div className="text-[12.5px]">{say("Still due", "এখনো বাকি")}</div>
                <div className="text-lg font-bold">{taka(left)}</div>
              </div>
            </div>
          ) : null
        ) : (
          <div className="mt-3.5 grid grid-cols-3 gap-2.5">
            <div className="rounded-xl bg-page px-3 py-2">
              <div className="text-[12.5px] text-muted">{say("Total fee", "মোট ফি")}</div>
              <div className="text-lg font-bold">{taka(Number(b?.charged ?? 0) - Number(b?.discounted ?? 0))}</div>
            </div>
            <div className="rounded-xl bg-page px-3 py-2">
              <div className="text-[12.5px] text-muted">{say("Paid", "জমা")}</div>
              <div className="text-lg font-bold">{taka(Number(b?.paid ?? 0) - Number(b?.refunded ?? 0))}</div>
            </div>
            <div className={`rounded-xl px-3 py-2 ${total > 0 ? "bg-warn-soft text-warn" : "bg-ok-soft text-ok"}`}>
              <div className="text-[12.5px]">{say("Due", "বাকি")}</div>
              <div className="text-lg font-bold">{taka(total)}</div>
            </div>
          </div>
        )}
        {(receipts.data ?? []).length > 0 ? (
          <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[12.5px]">
            <span className="text-muted">{say("Last receipt:", "শেষ রসিদ:")}</span>
            {(receipts.data ?? []).map((r) => (
              <Link key={r.id} href={`/receipts/${r.id}`} className={`rounded-lg bg-page px-2 py-0.5 hover:text-accent ${r.cancelled_at ? "line-through opacity-60" : ""}`}>
                {r.receipt_no} · {taka(r.amount)} · {r.kind === "refund" ? say("Refund", "রিফান্ড") : METHOD_NAMES[r.method]}
                {r.purpose === "fee" ? "" : ` · ${purposeName(r.purpose)}`}
              </Link>
            ))}
          </div>
        ) : null}
        {archived ? null : (
          <nav aria-label={say("What the money is for", "কিসের টাকা")} className="mt-3.5 flex w-fit max-w-full gap-1 overflow-x-auto rounded-2xl border border-line bg-page p-1">
            <Link href={`/counter?id=${s.id}${s.former ? "&for=due" : ""}`} aria-current={other ? undefined : "page"} className={tab}>
              {s.former ? say("Earlier dues", "পূর্বের বকেয়া") : say("Course fee", "কোর্স ফি")}
            </Link>
            <Link href={`/counter?id=${s.id}&for=service`} aria-current={other ? "page" : undefined} className={tab}>
              {say("Other payment", "অন্যান্য পেমেন্ট")}
            </Link>
          </nav>
        )}
        {s.former && canDiscount ? (
          <details className="mt-3 rounded-2xl border border-line px-3.5 py-2.5 text-sm">
            <summary className="cursor-pointer">{say("Correct the name, number or details", "নাম, নম্বর বা তথ্য ঠিক করুন")}</summary>
            <div className="mt-3">
              <FormerDetailsForm id={s.id} start={{ name: s.full_name, phone: s.phone ?? "", course: f?.course, session: f?.session, roll: f?.roll }} />
            </div>
          </details>
        ) : null}
        {other && !s.former && total > 0 ? (
          <p className="mt-3 rounded-xl bg-warn-soft px-3 py-2 text-[13.5px] text-warn">
            {overdue > 0 ? say(`Course fees of ${taka(overdue)} are overdue. `, `কোর্স ফি-র ${taka(overdue)} মেয়াদ পেরিয়েছে। `) : say(`Course fees of ${taka(total)} are due. `, `কোর্স ফি-র ${taka(total)} বাকি আছে। `)}
            {say("What you take here does not go to that. ", "এখানে নেওয়া টাকা সেখানে যাবে না। ")}
            <Link href={`/counter?id=${s.id}`} className="font-semibold underline">
              {say("Take the course fee →", "কোর্স ফি নিন →")}
            </Link>
          </p>
        ) : null}
      </section>

      {archived ? (
        <div className="xl:[grid-area:inst]">
          <Notice tone="warn">{say("Money cannot be taken from an archived student.", "আর্কাইভ করা স্টুডেন্টের টাকা নেওয়া যায় না।")}</Notice>
        </div>
      ) : other ? (
        <ServiceDesk
          action={takeServices.bind(null, s.id)}
          services={(services.data ?? []).map((x) => ({ id: x.id, name: say(x.name_en, x.name_bn), price: Number(x.price) }))}
          approvals={prices.data as unknown as PriceApproval[]}
          requestId={crypto.randomUUID()}
          superAdmin={superAdmin}
          canSetServices={canSetServices}
        />
      ) : s.former ? (
        <>
          <section className={`${card} p-4.5 xl:[grid-area:inst]`}>
            <h2 className="text-[15.5px] font-semibold">{say("Dues from before MY ITTC", "MY ITTC-র আগের বকেয়া")}</h2>
            {f?.due_total == null ? (
              <>
                <p className="mb-3 text-[13px] text-muted">
                  {say("Write how much was still due in all, and where you found it. Your name is kept with it, and only accounts can change it later. If nothing was due, use “Other payment”.", "মোট কত বাকি ছিল আর কোথায় পেলেন, লিখুন। আপনার নাম সাথে থাকবে, পরে শুধু হিসাব বদলাতে পারবেন। বকেয়া না থাকলে “অন্যান্য পেমেন্ট” চাপুন।")}
                </p>
                <OldDueForm action={saveOldDue.bind(null, s.id)} />
              </>
            ) : (
              <>
                <p className="mt-1 text-[14px]">
                  {say("Found in: ", "পাওয়া গেছে: ")}
                  <b>{f.due_source}</b>
                  <span className="block text-[13px] text-muted">
                    {say(`Written by ${writer ?? "—"}${f.due_at ? `, ${bnDate(f.due_at)}` : ""}`, `লিখেছেন ${writer ?? "—"}${f.due_at ? `, ${bnDate(f.due_at)}` : ""}`)}
                  </span>
                </p>
                {canDiscount ? (
                  <details className="mt-3 rounded-2xl border border-line px-3.5 py-2.5 text-sm">
                    <summary className="cursor-pointer">{say("Correct the amount", "অঙ্ক ঠিক করুন")}</summary>
                    <div className="mt-3">
                      <OldDueForm action={saveOldDue.bind(null, s.id)} total={String(Number(f.due_total))} source={f.due_source ?? ""} />
                      {Number(f.due_total) - left > 0 ? null : <RemoveDueForm action={removeOldDue.bind(null, s.id)} />}
                    </div>
                  </details>
                ) : null}
              </>
            )}
          </section>
          {left > 0 ? <OldDueDesk key={left} action={takeOldDue.bind(null, s.id)} left={left} requestId={crypto.randomUUID()} /> : null}
        </>
      ) : total <= 0 ? (
        <div className="xl:[grid-area:inst]">
          <Notice tone="ok">{say("Nothing is due. ", "কোনো বাকি নেই। ")}</Notice>
          <Link href="/counter" className={`${btn.secondary} mt-3`}>
            {say("Next student", "পরের স্টুডেন্ট")}
          </Link>
        </div>
      ) : (
        <CounterDesk
          action={takePayment.bind(null, s.id)}
          studentId={s.id}
          due={total}
          firstId={firstDue?.installment_id ?? undefined}
          installments={shown.map((i) => ({
            id: i.installment_id!,
            label: i.label ?? say(`Instalment ${bnNumber(i.seq)}`, `কিস্তি ${bnNumber(i.seq)}`),
            dueOn: bnDate(i.due_on),
            balance: Number(i.balance),
            overdue: i.status === "overdue",
          }))}
          moreInstallments={Math.max(due.length - SHOWN, 0)}
          requestId={crypto.randomUUID()}
          canDiscount={canDiscount}
          onlineEnabled={settings.data?.online_payment_enabled ?? false}
        />
      )}
    </>
  );
}
