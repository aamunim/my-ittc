import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import QRCode from "qrcode";
import { AdmitCard, type AdmitCardData } from "@/components/admit-card";
import { EmptyState, Notice, PageHeader, btn } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { publicSiteUrl } from "@/lib/env";
import { canManage, examCardPath, printable } from "@/lib/exams";
import { bnDate, bnNumber } from "@/lib/format";
import { getInstitution } from "@/lib/institution-load";
import { photoLinks } from "@/lib/photo";
import { createClient } from "@/lib/supabase/server";
import { plural, say } from "@/lib/say";
import { PrintButton } from "../../../id-cards/print-button";
import { loadExam } from "../../load";
import { ExamTabs } from "../tabs";

export function generateMetadata(): Metadata {
  return { title: say("Admit cards", "প্রবেশপত্র") };
}

/** At most this many cards in one print. */
const MAX = 150;

export default async function AdmitCardsPage({ params, searchParams }: PageProps<"/exams/[id]/cards">) {
  const staff = await requireStaff();
  const { id } = await params;
  const sp = await searchParams;
  const only = typeof sp.student === "string" ? sp.student : null;
  const sheet = await loadExam(id);
  const waiting = sheet.students.filter((s) => s.state === "waiting").length;
  // One student's card, or before the day all that are ready.
  const all = printable(sheet.students, true).filter((s) => !only || s.id === only);
  const from = Math.max(0, Math.floor(Number(typeof sp.from === "string" ? sp.from : 0) || 0));
  const shown = all.slice(from, from + MAX);
  const locked = sheet.students.filter((s) => s.state === "fee" || s.state === "dues" || s.state === "photo").length;

  const supabase = await createClient();
  const h = await headers();
  const site = publicSiteUrl(h.get("x-forwarded-host") ?? h.get("host"));
  const [institution, design, links, qrs] = await Promise.all([
    getInstitution(),
    supabase.from("id_card_design").select("signature").maybeSingle(),
    photoLinks(supabase, shown.map((s) => s.photo_path)),
    Promise.all(shown.map((s) => QRCode.toString(`${site}${examCardPath(s.token)}`, { type: "svg", margin: 0, errorCorrectionLevel: "M" }))),
  ]);
  if (design.error) throw new Error(design.error.message);
  const cards: AdmitCardData[] = shown.map((s, i) => ({ name: s.name, code: s.code, no: s.card_no, photo: s.photo_path ? (links.get(s.photo_path) ?? null) : null, qr: qrs[i] }));
  const noPhoto = cards.filter((c) => !c.photo).length;

  return (
    <>
      <style>{"@media print { @page { size: A4; margin: 12mm; } }"}</style>
      <div className="flex flex-col gap-5 print:hidden">
        <PageHeader
          title={say("Admit cards", "প্রবেশপত্র")}
          subtitle={`${sheet.exam.name} · ${sheet.course} · ${sheet.batch}`}
          actions={cards.length ? <PrintButton label={say(`Print ${bnNumber(cards.length)} ${plural(bnNumber(cards.length), "card", "cards")}`, `${bnNumber(cards.length)}টা কার্ড প্রিন্ট করুন`)} /> : null}
        />
        <ExamTabs id={id} on="cards" manage={canManage(staff.role)} />
        {only ? (
          <Link href={`/exams/${id}/cards`} className={`${btn.link} self-start text-sm`}>
            {say("All the cards", "সব কার্ড")}
          </Link>
        ) : null}
        {cards.length === 0 ? (
          <EmptyState title={say("No card is ready", "কোনো কার্ড তৈরি নেই")}>
            {sheet.exam.status === "draft"
              ? say("Finish the list of who may sit first.", "আগে কে বসতে পারবে সেই তালিকা শেষ করুন।")
              : sheet.exam.status === "closed"
                ? say("The exam is over; its cards are shut.", "পরীক্ষা শেষ; এর কার্ড বন্ধ।")
                : say("A card gets ready when the exam fee and the older dues are paid.", "পরীক্ষার ফি ও আগের বকেয়া দিলে কার্ড তৈরি হয়।")}
          </EmptyState>
        ) : (
          <>
            {waiting ? <Notice>{say(`Students can take their cards in the app from ${bnDate(sheet.exam.opens_on)}. You can print them now; the QR says “not open yet” until that day.`, `স্টুডেন্টরা অ্যাপে কার্ড পাবে ${bnDate(sheet.exam.opens_on)} থেকে। আপনি এখনই প্রিন্ট করতে পারেন; ওই দিন পর্যন্ত QR-এ “এখনো খোলেনি” দেখাবে।`)}</Notice> : null}
            {locked && !only ? <Notice tone="warn">{say(`${bnNumber(locked)} more may sit but still owe money or a photo. Their cards are not here.`, `আরও ${bnNumber(locked)} জন বসতে পারবে, কিন্তু টাকা বা ছবি বাকি। তাদের কার্ড এখানে নেই।`)}</Notice> : null}
            {noPhoto ? <Notice tone="warn">{say(`${bnNumber(noPhoto)} ${plural(bnNumber(noPhoto), "card has", "cards have")} no photo: there is a space to paste one.`, `${bnNumber(noPhoto)}টা কার্ডে ছবি নেই: লাগানোর জায়গা রাখা আছে।`)}</Notice> : null}
            {all.length > MAX ? (
              <nav aria-label={say("Parts", "ভাগ")} className="flex flex-wrap items-center gap-2 text-sm">
                {Array.from({ length: Math.ceil(all.length / MAX) }, (_, i) => (
                  <Link key={i} href={`/exams/${id}/cards?from=${i * MAX}`} aria-current={i * MAX === from ? "page" : undefined} className={btn.secondary}>
                    {bnNumber(i * MAX + 1)}–{bnNumber(Math.min(all.length, (i + 1) * MAX))}
                  </Link>
                ))}
              </nav>
            ) : null}
          </>
        )}
      </div>
      <div className="flex flex-col gap-5 overflow-x-auto print:block print:overflow-visible">
        {cards.map((c, i) => (
          <div key={c.code} className={`mx-auto w-fit bg-white p-[10mm] shadow-sm print:mx-0 print:p-0 print:pt-[2mm] print:shadow-none ${i ? "break-before-page" : ""}`}>
            <AdmitCard card={c} exam={sheet.exam.name} subjects={sheet.exam.subjects} course={sheet.course} batch={sheet.batch} session={sheet.session} institution={institution} signature={design.data?.signature ?? null} />
          </div>
        ))}
      </div>
    </>
  );
}
