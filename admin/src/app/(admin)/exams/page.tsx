import type { Metadata } from "next";
import Link from "next/link";
import { Badge, EmptyState, PageHeader, Table, btn } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { EXAM_STATUS, type ExamRow, canManage } from "@/lib/exams";
import { bnDate, bnNumber, taka } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { say } from "@/lib/say";

export function generateMetadata(): Metadata {
  return { title: say("Exams and admit cards", "পরীক্ষা ও প্রবেশপত্র") };
}

export default async function ExamsPage() {
  const staff = await requireStaff();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("exam_list");
  if (error) throw new Error(error.message);
  const exams = data as unknown as ExamRow[];
  const add = canManage(staff.role) ? (
    <Link href="/exams/new" className={btn.primary}>
      {say("New exam", "নতুন পরীক্ষা")}
    </Link>
  ) : null;
  return (
    <>
      <PageHeader title={say("Exams and admit cards", "পরীক্ষা ও প্রবেশপত্র")} subtitle={say("Who may sit, the exam fee and the admit card, batch by batch.", "কে বসতে পারবে, পরীক্ষার ফি আর প্রবেশপত্র, ব্যাচ ধরে।")} actions={add} />
      {exams.length === 0 ? (
        <EmptyState title={say("No exam yet", "এখনো কোনো পরীক্ষা নেই")} action={add}>
          {say("Make an exam for a batch. Only those who may sit are asked for the fee.", "একটা ব্যাচের জন্য পরীক্ষা তৈরি করুন। যারা বসতে পারবে শুধু তাদের কাছেই ফি চাওয়া হবে।")}
        </EmptyState>
      ) : (
        <Table>
          <thead>
            <tr>
              <th>{say("Exam", "পরীক্ষা")}</th>
              <th>{say("Starts", "শুরু")}</th>
              <th>{say("Exam fee", "পরীক্ষার ফি")}</th>
              <th>{say("May sit", "বসতে পারবে")}</th>
              <th>{say("Admit cards open", "প্রবেশপত্র খোলা")}</th>
              <th>{say("Status", "অবস্থা")}</th>
            </tr>
          </thead>
          <tbody>
            {exams.map((e) => (
              <tr key={e.id}>
                <td>
                  <Link href={`/exams/${e.id}`} className={`${btn.link} font-semibold`}>
                    {e.name}
                  </Link>
                  <div className="text-[13px] text-muted">
                    {e.course} · {e.batch}
                  </div>
                </td>
                <td className="whitespace-nowrap">{bnDate(e.starts_on)}</td>
                <td>{Number(e.fee) ? taka(e.fee) : say("None", "নেই")}</td>
                <td>
                  {bnNumber(e.may_sit)} / {bnNumber(e.students)}
                  {e.undecided ? <div className="text-[13px] text-warn">{say(`${bnNumber(e.undecided)} not decided`, `${bnNumber(e.undecided)} জনের সিদ্ধান্ত বাকি`)}</div> : null}
                </td>
                <td>{e.status === "open" ? bnNumber(e.open) : "—"}</td>
                <td>
                  <Badge tone={EXAM_STATUS[e.status].tone}>{EXAM_STATUS[e.status].label}</Badge>
                </td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </>
  );
}
