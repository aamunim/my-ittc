import type { Metadata } from "next";
import { HallSheet } from "@/components/admit-card";
import { FormAutoSubmit } from "@/components/form-autosubmit";
import { EmptyState, PageHeader, inputClass } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { HALL_ROWS, canManage, pages } from "@/lib/exams";
import { getInstitution } from "@/lib/institution-load";
import { photoLinks } from "@/lib/photo";
import { createClient } from "@/lib/supabase/server";
import { say } from "@/lib/say";
import { PrintButton } from "../../../id-cards/print-button";
import { loadExam } from "../../load";
import { ExamTabs } from "../tabs";

export function generateMetadata(): Metadata {
  return { title: say("Hall sheet", "হলের হাজিরা") };
}

export default async function HallPage({ params, searchParams }: PageProps<"/exams/[id]/hall">) {
  const staff = await requireStaff();
  const { id } = await params;
  const sp = await searchParams;
  const sheet = await loadExam(id);
  const subject = sheet.exam.subjects.find((s) => s === sp.subject) ?? "";
  const who = sp.who === "all" ? "all" : "ready";
  const seats = sheet.students.filter((s) => s.may_sit && s.card_no !== null && s.state !== "inactive" && (who === "all" || sheet.exam.status === "closed" || s.state === "open" || s.state === "waiting")).sort((a, b) => a.card_no! - b.card_no!);
  const [institution, links] = await Promise.all([getInstitution(), photoLinks(await createClient(), seats.map((s) => s.photo_path))]);
  const parts = pages(seats, HALL_ROWS);
  return (
    <>
      <style>{"@media print { @page { size: A4; margin: 12mm; } }"}</style>
      <div className="flex flex-col gap-5 print:hidden">
        <PageHeader title={say("Hall sheet", "হলের হাজিরা")} subtitle={`${sheet.exam.name} · ${sheet.course} · ${sheet.batch}`} actions={seats.length ? <PrintButton label={say("Print", "প্রিন্ট করুন")} /> : null} />
        <ExamTabs id={id} on="hall" manage={canManage(staff.role)} />
        {sheet.exam.status === "draft" ? null : (
          <form id="hall-form" className="grid gap-3 sm:grid-cols-2">
            <FormAutoSubmit formId="hall-form" />
            <select name="subject" defaultValue={subject} aria-label={say("Subject", "বিষয়")} className={inputClass}>
              <option value="">{say("Subject: leave a line to write on", "বিষয়: হাতে লেখার জায়গা")}</option>
              {sheet.exam.subjects.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
            <select name="who" defaultValue={who} aria-label={say("Who is on it", "কারা থাকবে")} className={inputClass}>
              <option value="ready">{say("Those whose admit card is open or ready", "যাদের প্রবেশপত্র খোলা বা তৈরি")}</option>
              <option value="all">{say("Everyone who may sit, also with money due", "যারা বসতে পারবে সবাই, টাকা বাকি থাকলেও")}</option>
            </select>
          </form>
        )}
        {seats.length === 0 ? <EmptyState art="people" title={say("Nobody is on the sheet yet", "শিটে এখনো কেউ নেই")}>{sheet.exam.status === "draft" ? say("Finish the list of who may sit first.", "আগে কে বসতে পারবে সেই তালিকা শেষ করুন।") : say("Nobody's admit card is ready yet.", "এখনো কারো প্রবেশপত্র তৈরি হয়নি।")}</EmptyState> : null}
      </div>
      <div className="flex flex-col gap-5 overflow-x-auto print:block print:overflow-visible">
        {parts.map((rows, i) => (
          <div key={i} className={`mx-auto w-fit bg-white p-[10mm] shadow-sm print:mx-0 print:p-0 print:pt-[2mm] print:shadow-none ${i ? "break-before-page" : ""}`}>
            <HallSheet
              rows={rows.map((s) => ({ id: s.id, no: s.card_no, name: s.name, code: s.code, photo: s.photo_path ? (links.get(s.photo_path) ?? null) : null }))}
              page={i + 1}
              of={parts.length}
              last={i === parts.length - 1}
              exam={sheet.exam.name}
              course={sheet.course}
              batch={sheet.batch}
              subject={subject}
              institution={institution}
            />
          </div>
        ))}
      </div>
    </>
  );
}
