import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import QRCode from "qrcode";
import { EmptyState, Notice, PageHeader, btn, inputClass } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { type QrShape, qrShape } from "@/lib/card-scene";
import { loadCourseOptions } from "@/lib/courses";
import { publicSiteUrl } from "@/lib/env";
import { bnNumber } from "@/lib/format";
import { courseLine, toDesign } from "@/lib/id-card";
import { getInstitution } from "@/lib/institution-load";
import { photoLinks } from "@/lib/photo";
import { CAN } from "@/lib/roles";
import { cardPath } from "@/lib/scan";
import { createClient } from "@/lib/supabase/server";
import { say } from "@/lib/say";
import { CardDesk, type DeskCard } from "./card-desk";

export function generateMetadata(): Metadata {
  return { title: say("ID cards", "আইডি কার্ড") };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** At most this many cards in one print (about 30 pages). */
const MAX_CARDS = 270;

function one(v: string | string[] | undefined): string {
  return (Array.isArray(v) ? v[0] : v) ?? "";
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
  const college = design.style === "college";

  let cards: DeskCard[] = [];
  let tooMany = false;
  if (course || batch || student || ids.length) {
    let q = supabase
      .from("students")
      .select("id, student_code, full_name, phone, guardian_phone, blood_group, photo_path, course_id, courses(name), batches(name, academic_sessions(name))")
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
    const qrs = new Map<string, string>();
    const shapes = new Map<string, QrShape>();
    await Promise.all(
      [...live].map(async ([id, c]) => {
        const url = `${site}${cardPath(c.token)}`;
        if (college) shapes.set(id, qrShape(QRCode.create(url, { errorCorrectionLevel: "M" }).modules));
        else qrs.set(id, await QRCode.toString(url, { type: "svg", margin: 0, errorCorrectionLevel: "M" }));
      }),
    );
    cards = shown.map((s) => ({
      id: s.id,
      code: s.student_code,
      name: s.full_name,
      course: s.courses?.name ?? null,
      course_line: courseLine(design.college, s.course_id, s.courses?.name ?? null),
      batch: s.batches?.name ?? null,
      session: s.batches?.academic_sessions?.name ?? null,
      phone: s.phone,
      blood: s.blood_group,
      guardian_phone: s.guardian_phone,
      photo: s.photo_path ? (links.get(s.photo_path) ?? null) : null,
      qr: qrs.get(s.id) ?? null,
      qr_shape: shapes.get(s.id) ?? null,
      serial: live.get(s.id)?.serial ?? null,
    }));
  }
  const courseName = new Map(allCourses.map((c) => [c.id, c.name]));

  return (
    <>
      <style>{"@media print { @page { size: A4; margin: 10mm; } }"}</style>
      <div className="flex flex-col gap-4 print:hidden">
        <PageHeader
          title={say("ID cards", "আইডি কার্ড")}
          subtitle={say("Choose a course or batch, then print on A4 or download for Illustrator.", "কোর্স বা ব্যাচ বেছে নিন, তারপর A4-এ প্রিন্ট করুন বা Illustrator-এর জন্য নামান।")}
          actions={
            <Link href="/id-cards/design" className={btn.secondary}>
              {say("Change the design", "নকশা বদলান")}
            </Link>
          }
        />
        <form className="grid gap-3 sm:grid-cols-[1fr_1fr_auto]">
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
              {tooMany ? <Notice tone="warn">{say(`Up to ${bnNumber(MAX_CARDS)} at a time. Print batch by batch.`, `একবারে ${bnNumber(MAX_CARDS)}টা পর্যন্ত। ব্যাচ ধরে ভাগ করে প্রিন্ট করুন।`)}</Notice> : null}
              {design.show.qr ? (
                <p className="text-[13px] text-muted">
                  {say("Each card has its own QR. Printing the same card again keeps its QR. If a card is lost, cancel it on the student's page and print a new one; scanning the old one then shows “Cancelled card”.", "প্রতিটা কার্ডে নিজস্ব QR আছে। একই কার্ড আবার প্রিন্ট করলে QR একই থাকে; কার্ড হারালে স্টুডেন্টের পাতা থেকে বাতিল করে নতুন কার্ড প্রিন্ট করুন, তখন পুরনোটা স্ক্যান করলে “বাতিল কার্ড” দেখাবে।")}
                </p>
              ) : null}
            </>
          )
        ) : null}
      </div>

      {cards.length > 0 ? (
        // A key of its own for each list: who was unticked in the last one is not kept.
        <CardDesk key={`${course}|${batch}|${student}|${ids.join()}`} cards={cards} design={design} institution={institution} signature={signature} back={one(params.sides) ? one(params.sides) !== "front" : design.show.back} />
      ) : null}
    </>
  );
}
