import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import QRCode from "qrcode";
import { type CardStudent, IdCardBack, IdCardFront } from "@/components/id-card-view";
import { EmptyState, Notice, PageHeader, btn, inputClass } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { loadCourseOptions } from "@/lib/courses";
import { publicSiteUrl } from "@/lib/env";
import { bnNumber } from "@/lib/format";
import { type IdCardDesign, cardSize, paginate, sheetGrid, toDesign } from "@/lib/id-card";
import type { Institution } from "@/lib/institution";
import { getInstitution } from "@/lib/institution-load";
import { photoLinks } from "@/lib/photo";
import { CAN } from "@/lib/roles";
import { cardPath } from "@/lib/scan";
import { createClient } from "@/lib/supabase/server";
import { plural, say } from "@/lib/say";
import { PrintButton } from "./print-button";

export function generateMetadata(): Metadata {
  return { title: say("ID cards", "আইডি কার্ড") };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** At most this many cards in one print (about 30 pages). */
const MAX_CARDS = 270;

function one(v: string | string[] | undefined): string {
  return (Array.isArray(v) ? v[0] : v) ?? "";
}

function Sheet({ cards, design, back, institution, signature, first }: {
  first: boolean;
  cards: (CardStudent | null)[];
  design: IdCardDesign;
  back: boolean;
  institution: Institution;
  signature: string | null;
}) {
  const { w, h } = cardSize(design.orientation);
  const { cols } = sheetGrid(design.orientation);
  return (
    <div
      className={`mx-auto grid w-fit content-start justify-center gap-[3mm] bg-white p-[4mm] shadow-sm print:p-0 ${first ? "" : "break-before-page"} print:shadow-none`}
      style={{ gridTemplateColumns: `repeat(${cols}, ${w}mm)`, gridAutoRows: `${h}mm` }}
    >
      {cards.map((s, i) =>
        s ? (
          // The dashed outline is the cutting line.
          <div key={i} className="outline outline-dashed outline-neutral-400">
            {back ? (
              <IdCardBack design={design} student={s} institution={institution} signature={signature} />
            ) : (
              <IdCardFront design={design} student={s} institution={institution} />
            )}
          </div>
        ) : (
          <div key={i} />
        ),
      )}
    </div>
  );
}

export default async function IdCardsPage({ searchParams }: PageProps<"/id-cards">) {
  await requireRole(CAN.idCards);
  const params = await searchParams;
  const course = UUID.test(one(params.course)) ? one(params.course) : "";
  const batch = UUID.test(one(params.batch)) ? one(params.batch) : "";
  const student = UUID.test(one(params.student)) ? one(params.student) : "";
  // Students ticked on the students page.
  const ids = one(params.ids).split(",").filter((x) => UUID.test(x)).slice(0, MAX_CARDS);

  const supabase = await createClient();
  const [{ allCourses, allBatches }, institution, designRow] = await Promise.all([
    loadCourseOptions(),
    getInstitution(),
    supabase.from("id_card_design").select("config, signature").maybeSingle(),
  ]);
  if (designRow.error) throw new Error(designRow.error.message);
  const design = toDesign(designRow.data?.config);
  const signature = designRow.data?.signature ?? null;
  const sides = one(params.sides) === "front" ? "front" : one(params.sides) === "both" ? "both" : design.show.back ? "both" : "front";

  let cards: CardStudent[] = [];
  let tooMany = false;
  if (course || batch || student || ids.length) {
    let q = supabase
      .from("students")
      .select("id, student_code, full_name, phone, guardian_phone, blood_group, photo_path, courses(name), batches(name)")
      .order("student_code")
      .limit(MAX_CARDS + 1);
    if (student) q = q.eq("id", student);
    else if (ids.length) q = q.in("id", ids);
    else {
      q = q.eq("status", "active");
      if (course) q = q.eq("course_id", course);
      if (batch) q = q.eq("batch_id", batch);
    }
    const { data, error } = await q;
    if (error) throw new Error(error.message);
    const rows = data ?? [];
    tooMany = rows.length > MAX_CARDS;
    const shown = rows.slice(0, MAX_CARDS);
    const links = await photoLinks(supabase, shown.map((s) => s.photo_path));
    // Each student's live card (made now where there is none): its QR and serial.
    const live = new Map<string, { token: string; serial: number }>();
    if (design.show.qr && shown.length) {
      const { data: issued, error: issueError } = await supabase.rpc("ensure_student_cards", { p_ids: shown.map((s) => s.id) });
      if (issueError) throw new Error(issueError.message);
      for (const c of issued ?? []) live.set(c.student_id, { token: c.token, serial: c.serial });
    }
    const h = await headers();
    const site = publicSiteUrl(h.get("x-forwarded-host") ?? h.get("host"));
    const qrs = new Map(
      await Promise.all(
        [...live].map(
          async ([id, c]) => [id, await QRCode.toString(`${site}${cardPath(c.token)}`, { type: "svg", margin: 0, errorCorrectionLevel: "M" })] as const,
        ),
      ),
    );
    cards = shown.map((s) => ({
      code: s.student_code,
      name: s.full_name,
      course: s.courses?.name ?? null,
      batch: s.batches?.name ?? null,
      phone: s.phone,
      blood: s.blood_group,
      guardian_phone: s.guardian_phone,
      photo: s.photo_path ? (links.get(s.photo_path) ?? null) : null,
      qr: qrs.get(s.id) ?? null,
      serial: live.get(s.id)?.serial ?? null,
    }));
  }
  const noPhoto = design.show.photo ? cards.filter((c) => !c.photo).length : 0;
  const { fronts, backs } = paginate(cards, design.orientation);
  const courseName = new Map(allCourses.map((c) => [c.id, c.name]));

  return (
    <>
      <style>{"@media print { @page { size: A4; margin: 10mm; } }"}</style>
      <div className="flex flex-col gap-4 print:hidden">
        <PageHeader
          title={say("ID cards", "আইডি কার্ড")}
          subtitle={say("Choose a course or batch, then print. It comes on A4 pages with cutting lines.", "কোর্স বা ব্যাচ বেছে নিন, তারপর প্রিন্ট করুন। A4 পাতায় কাটার দাগসহ আসবে।")}
          actions={
            <Link href="/id-cards/design" className={btn.secondary}>
              {say("Change the design", "নকশা বদলান")}
            </Link>
          }
        />
        <form className="grid gap-3 sm:grid-cols-[1fr_1fr_1fr_auto]">
          {ids.length ? <input type="hidden" name="ids" value={ids.join(",")} /> : null}
          <select name="course" defaultValue={course} aria-label={say("Course", "কোর্স")} className={inputClass}>
            <option value="">{say("Choose a course", "কোর্স বেছে নিন")}</option>
            {allCourses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <select name="batch" defaultValue={batch} aria-label={say("Batch", "ব্যাচ")} className={inputClass}>
            <option value="">{say("All batches", "সব ব্যাচ")}</option>
            {allBatches.map((b) => (
              <option key={b.id} value={b.id}>
                {courseName.get(b.course_id)} · {b.name}
              </option>
            ))}
          </select>
          <select name="sides" defaultValue={sides} aria-label={say("Which side", "কোন দিক")} className={inputClass}>
            <option value="both">{say("Front and back", "সামনে ও পেছনে")}</option>
            <option value="front">{say("Front only", "শুধু সামনে")}</option>
          </select>
          <button type="submit" className={btn.secondary}>
            {say("Show", "দেখুন")}
          </button>
        </form>

        {course || batch || student || ids.length ? (
          cards.length === 0 ? (
            <EmptyState art="people" title={say("There are no active students here", "এখানে কোনো চালু স্টুডেন্ট নেই")}>
              {say("Choose another course or batch.", "অন্য কোর্স বা ব্যাচ বাছুন।")}
            </EmptyState>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-3">
                <PrintButton label={say(`Print ${bnNumber(cards.length)} ${plural(bnNumber(cards.length), "card", "cards")}`, `${bnNumber(cards.length)}টা কার্ড প্রিন্ট করুন`)} />
                <span className="text-[14px] text-muted">
                  {say(`${bnNumber(fronts.length)} ${plural(bnNumber(fronts.length), "page", "pages")}${sides === "both" ? ` of fronts + ${bnNumber(backs.length)} ${plural(bnNumber(backs.length), "page", "pages")} of backs` : ""}`, `${bnNumber(fronts.length)} পাতা${sides === "both" ? ` সামনে + ${bnNumber(backs.length)} পাতা পেছনে` : ""}`)}
                </span>
              </div>
              {tooMany ? <Notice tone="warn">{say(`Up to ${bnNumber(MAX_CARDS)} at a time. Print batch by batch.`, `একবারে ${bnNumber(MAX_CARDS)}টা পর্যন্ত। ব্যাচ ধরে ভাগ করে প্রিন্ট করুন।`)}</Notice> : null}
              {noPhoto ? (
                <Notice tone="warn">
                  {say(`${bnNumber(noPhoto)} ${plural(bnNumber(noPhoto), "student has", "students have")} no photo. The place for the photo stays empty on their cards. `, `${bnNumber(noPhoto)} জনের ছবি নেই। তাদের কার্ডে ছবির জায়গা ফাঁকা থাকবে। `)}
                  <Link href="/students/photos" className={btn.link}>
                    {say("Upload photos", "ছবি আপলোড")}
                  </Link>
                </Notice>
              ) : null}
              {design.show.qr ? (
                <p className="text-[13px] text-muted">
                  {say("Each card has its own QR. Printing the same card again keeps its QR. If a card is lost, cancel it on the student's page and print a new one; scanning the old one then shows “Cancelled card”.", "প্রতিটা কার্ডে নিজস্ব QR আছে। একই কার্ড আবার প্রিন্ট করলে QR একই থাকে; কার্ড হারালে স্টুডেন্টের পাতা থেকে বাতিল করে নতুন কার্ড প্রিন্ট করুন, তখন পুরনোটা স্ক্যান করলে “বাতিল কার্ড” দেখাবে।")}
                </p>
              ) : null}
              {sides === "both" ? (
                <p className="text-[13px] text-muted">
                  {say("Printing on both sides: choose “Both sides, flip on long edge” in the printer. The backs are in reverse order so that each falls exactly behind its front. Keep the scale at “100%” (Actual size).", "দুই পাশে প্রিন্ট: প্রিন্টারে “দুই পাশে, লম্বা দিকে উল্টানো” বেছে নিন। পেছনের পাতায় কার্ডগুলো উল্টো ক্রমে থাকে, যাতে প্রতিটা পেছন তার সামনের ঠিক পেছনে পড়ে। প্রিন্টারের মাপ “১০০%” (Actual size) রাখুন।")}
                </p>
              ) : (
                <p className="text-[13px] text-muted">{say("Keep the printer's scale at “100%” (Actual size), or the cards will come out too large or small.", "প্রিন্টারের মাপ “১০০%” (Actual size) রাখুন, নইলে কার্ড ছোট-বড় হবে।")}</p>
              )}
            </>
          )
        ) : null}
      </div>

      {cards.length > 0 ? (
        <div className="mt-4 flex flex-col gap-4 overflow-x-auto print:mt-0 print:block print:overflow-visible">
          {fronts.map((page, i) => (
            <div key={i} className="contents">
              <Sheet first={i === 0} cards={page} design={design} back={false} institution={institution} signature={signature} />
              {sides === "both" ? <Sheet first={false} cards={backs[i]} design={design} back institution={institution} signature={signature} /> : null}
            </div>
          ))}
        </div>
      ) : null}
    </>
  );
}
