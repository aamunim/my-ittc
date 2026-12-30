import type { Metadata } from "next";
import Link from "next/link";
import { btn, inputClass } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { bnDate, todayDhaka } from "@/lib/format";
import { parseDate } from "@/lib/money";
import type { PaperRow } from "@/lib/paper-check";
import { CAN, can } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";
import { say } from "@/lib/say";
import { PaperCheck } from "./paper-check";

export function generateMetadata(): Metadata {
  return { title: say("Match receipt papers", "রসিদের কাগজ মেলানো") };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function PapersPage({ searchParams }: PageProps<"/counter/papers">) {
  const staff = await requireRole(CAN.takePayment);
  const everyone = can(staff.role, "approve");
  const sp = await searchParams;
  const today = todayDhaka();
  const day = typeof sp.day === "string" && parseDate(sp.day) && sp.day <= today ? sp.day : today;
  // Accounts and super admin can check anyone's papers; others their own.
  const who = everyone && typeof sp.staff === "string" && UUID.test(sp.staff) ? sp.staff : staff.id;
  const from = `${day}T00:00:00+06:00`;
  const next = new Date(new Date(from).getTime() + 86400000).toISOString();

  const supabase = await createClient();
  const [receipts, people] = await Promise.all([
    supabase
      .from("receipts")
      .select(
        "id, receipt_no, kind, amount, method, received_at, cancelled_at, students(full_name, student_code), receipt_paper_checks(checked_at, how)",
      )
      .eq("received_by", who)
      .is("import_batch_id", null)
      .gte("received_at", from)
      .lt("received_at", next)
      .order("received_at")
      .limit(1000),
    everyone
      ? supabase.from("staff").select("user_id, full_name, role").in("role", ["super_admin", "accounts", "cashier"]).order("full_name")
      : Promise.resolve({ data: null, error: null }),
  ]);
  if (receipts.error) throw new Error(receipts.error.message);
  if (people.error) throw new Error(people.error.message);

  const rows: PaperRow[] = (receipts.data ?? []).map((r) => ({
    id: r.id,
    no: r.receipt_no,
    kind: r.kind,
    amount: Number(r.amount),
    method: r.method,
    at: r.received_at,
    cancelled: Boolean(r.cancelled_at),
    student: r.students?.full_name ?? "",
    code: r.students?.student_code ?? "",
    checkedAt: r.receipt_paper_checks?.checked_at ?? null,
    how: r.receipt_paper_checks?.how === "manual" ? "manual" : r.receipt_paper_checks ? "scan" : null,
  }));
  const whoName = who === staff.id ? staff.fullName : ((people.data ?? []).find((p) => p.user_id === who)?.full_name ?? "—");

  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[24px] font-bold">{say("Match receipt papers", "রসিদের কাগজ মেলানো")}</h1>
          <p className="text-muted">
            {say(`${bnDate(day)} · ${whoName} · scan the office copies one by one`, `${bnDate(day)} · ${whoName} · অফিস কপিগুলো একে একে স্ক্যান করুন`)}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <form className="flex flex-wrap items-center gap-2">
            <input type="date" name="day" defaultValue={day} max={today} aria-label={say("Day", "দিন")} className={`${inputClass} h-10 w-auto!`} />
            {everyone ? (
              <select name="staff" defaultValue={who} aria-label={say("Whose receipts", "কার রসিদ")} className={`${inputClass} h-10 w-auto!`}>
                {(people.data ?? []).map((p) => (
                  <option key={p.user_id} value={p.user_id}>
                    {p.full_name}
                  </option>
                ))}
              </select>
            ) : null}
            <button type="submit" className={`${btn.secondary} h-10`}>
              {say("Show", "দেখুন")}
            </button>
          </form>
          <Link href="/counter/close" className={`${btn.secondary} h-10`}>
            {say("Cash closing →", "ক্যাশ মেলানো →")}
          </Link>
        </div>
      </header>
      <PaperCheck key={`${who}${day}`} rows={rows} staffId={who} day={day} isToday={day === today} />
    </>
  );
}
