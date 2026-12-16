import Link from "next/link";
import { Icon } from "@/components/icons";
import { bnDate, taka } from "@/lib/format";
import { STUDENT_STATUS_NAMES } from "@/lib/labels";
import { photoLinks } from "@/lib/photo";
import { whatsappLink } from "@/lib/student-list";
import { createClient } from "@/lib/supabase/server";

// The quick look beside the list: the student, their money and installments, and the next
// thing to do, without leaving the list.
export async function StudentPeek({ id, closeHref, canTake }: { id: string; closeHref: string; canTake: boolean }) {
  const supabase = await createClient();
  const [student, money, installments, last] = await Promise.all([
    supabase
      .from("students")
      .select("id, student_code, full_name, phone, guardian_name, guardian_phone, admitted_on, status, photo_path, blood_group, courses(name), batches(name)")
      .eq("id", id)
      .maybeSingle(),
    supabase.from("student_list").select("balance, fee, paid, overdue").eq("id", id).maybeSingle(),
    supabase.from("installment_balances").select("installment_id, label, seq, balance, status").eq("student_id", id).neq("status", "cancelled").order("due_on").order("seq").limit(8),
    supabase
      .from("receipts")
      .select("received_at")
      .eq("student_id", id)
      .eq("kind", "payment")
      .is("cancelled_at", null)
      .order("received_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);
  const s = student.data;
  // On a phone it comes first, above the list it was opened from.
  const box = "order-first rounded-[18px] border border-line bg-card p-4 lg:sticky lg:top-5 lg:order-none";
  if (!s)
    return (
      <aside className={box}>
        <p className="text-sm text-muted">স্টুডেন্টকে পাওয়া যায়নি।</p>
        <Link href={closeHref} scroll={false} className="text-sm text-accent">
          বন্ধ করুন
        </Link>
      </aside>
    );
  const photo = s.photo_path ? ((await photoLinks(supabase, [s.photo_path])).get(s.photo_path) ?? null) : null;
  const m = money.data;
  const balance = Number(m?.balance ?? 0);
  const wa = whatsappLink(s.phone);

  return (
    <aside aria-label="দ্রুত দেখা" className={box}>
      <div className="flex items-center justify-between text-[12.5px] text-muted">
        <span>দ্রুত দেখা</span>
        <Link href={closeHref} scroll={false} aria-label="বন্ধ করুন" className="grid size-7 place-items-center rounded-full hover:bg-page">
          <Icon name="x" className="size-4" />
        </Link>
      </div>
      <div className="mt-2 flex items-center gap-3">
        {photo ? (
          // eslint-disable-next-line @next/next/no-img-element -- a short-lived signed link
          <img src={photo} alt="" className="h-19 w-16 shrink-0 rounded-xl object-cover" />
        ) : (
          <span className="grid h-19 w-16 shrink-0 place-items-center rounded-xl bg-linear-160 from-[#cfe3ec] to-[#9cc3d4] text-2xl font-bold text-white">{[...s.full_name.trim()][0]}</span>
        )}
        <div className="min-w-0 leading-snug">
          <b className="block text-[17px]">{s.full_name}</b>
          <span className="font-mono text-[12px] text-muted">{s.student_code}</span>
          <span className="block text-[12.5px] text-muted">
            {s.courses?.name ?? "কোর্স নেই"}
            {s.batches?.name ? ` › ${s.batches.name}` : ""}
          </span>
          <span className="block text-[12.5px] text-muted">
            {s.status !== "active" ? `${STUDENT_STATUS_NAMES[s.status]} · ` : ""}
            {s.admitted_on ? `ভর্তি ${bnDate(s.admitted_on)}` : ""}
            {s.blood_group ? ` · রক্ত ${s.blood_group}` : ""}
          </span>
        </div>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2 text-[12.5px]">
        <div className="rounded-xl bg-page px-2.5 py-1.5">
          <span className="text-muted">মোট ফি</span>
          <b className="block text-[15px]">{taka(m?.fee ?? 0)}</b>
        </div>
        <div className="rounded-xl bg-page px-2.5 py-1.5">
          <span className="text-muted">জমা</span>
          <b className="block text-[15px]">{taka(m?.paid ?? 0)}</b>
        </div>
        <div className={`rounded-xl px-2.5 py-1.5 ${balance > 0 ? "bg-warn-soft text-warn" : "bg-ok-soft text-ok"}`}>
          <span>বাকি</span>
          <b className="block text-[15px]">{taka(balance)}</b>
        </div>
        <div className="rounded-xl bg-page px-2.5 py-1.5">
          <span className="text-muted">শেষ জমা</span>
          <b className="block text-[15px]">{last.data ? bnDate(last.data.received_at) : "—"}</b>
        </div>
      </div>

      {(installments.data ?? []).length > 0 ? (
        <>
          <div className="mt-3 text-[12.5px] text-muted">কিস্তি</div>
          <ul className="mt-1 flex flex-wrap gap-1.5 text-[12px]">
            {(installments.data ?? []).map((i) => (
              <li
                key={i.installment_id}
                title={`${i.label} · বাকি ${taka(i.balance)}`}
                className={`rounded-lg px-2 py-0.5 ${
                  i.status === "paid" ? "bg-ok-soft text-ok" : i.status === "overdue" ? "bg-warn-soft text-warn" : i.status === "partly_paid" ? "bg-accent-soft text-accent" : "bg-page text-muted"
                }`}
              >
                {i.label}
                {i.status === "paid" ? " ✓" : i.status === "overdue" ? " · পার" : ""}
              </li>
            ))}
          </ul>
        </>
      ) : null}

      {s.guardian_name || s.guardian_phone ? (
        <p className="mt-3 text-[12.5px] text-muted">
          অভিভাবক: {s.guardian_name ?? "—"}
          {s.guardian_phone ? ` · ${s.guardian_phone}` : ""}
        </p>
      ) : null}

      <div className="mt-3 grid grid-cols-2 gap-2 text-[13px]">
        {canTake && s.status !== "archived" && balance > 0 ? (
          <Link href={`/counter?id=${s.id}`} className="flex items-center justify-center gap-1.5 rounded-xl bg-[#f47230] py-2 font-semibold text-white hover:bg-[#e2601f]">
            <Icon name="money" className="size-4" /> টাকা নিন
          </Link>
        ) : null}
        <Link href={`/students/${s.id}`} className="flex items-center justify-center rounded-xl border border-line py-2 hover:border-accent">
          পুরো পাতা →
        </Link>
        {s.phone ? (
          <a href={`tel:${s.phone}`} className="flex items-center justify-center rounded-xl border border-line py-2 hover:border-accent">
            ফোন করুন
          </a>
        ) : null}
        {wa ? (
          <a href={wa} target="_blank" rel="noopener noreferrer" className="flex items-center justify-center rounded-xl border border-line py-2 hover:border-accent">
            WhatsApp
          </a>
        ) : null}
      </div>
    </aside>
  );
}
