import type { Metadata } from "next";
import { PlainShell } from "@/components/auth-shell";
import { InstitutionHeader } from "@/components/institution-header";
import { Notice } from "@/components/ui";
import { cardNo } from "@/lib/exams";
import { getInstitution } from "@/lib/institution-load";
import { photoLinks } from "@/lib/photo";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { say } from "@/lib/say";

export function generateMetadata(): Metadata {
  return { title: say("Admit card check", "প্রবেশপত্র যাচাই"), robots: { index: false } };
}

type Card = { state: "valid" | "not_open" | "over"; exam: string; subjects: string[]; card_no: number; name: string; student_code: string; course: string; batch: string };

/** The photo printed on this very card, so the one at the door can compare faces. */
async function photoOf(token: string): Promise<string | null> {
  const admin = createAdminClient();
  if (!admin) return null;
  const { data } = await admin.from("exam_students").select("student_id").eq("token", token).maybeSingle();
  if (!data) return null;
  const { data: student } = await admin.from("students").select("photo_path").eq("id", data.student_id).maybeSingle();
  return student?.photo_path ? ((await photoLinks(admin, [student.photo_path])).get(student.photo_path) ?? null) : null;
}

// Public: the QR on an admit card opens this, on the phone of whoever stands at the hall's door.
export default async function AdmitCheckPage({ params }: PageProps<"/e/[token]">) {
  const { token } = await params;
  const supabase = await createClient();
  const { data, error } = /^[0-9a-f]{24}$/.test(token) ? await supabase.rpc("verify_exam_card", { p_token: token }) : { data: null, error: null };
  if (error) throw new Error(error.message);
  const c = data as unknown as Card | null;
  const [institution, photo] = await Promise.all([getInstitution(), c ? photoOf(token) : null]);

  return (
    <PlainShell title={say("Admit card check", "প্রবেশপত্র যাচাই")}>
      <div className="mb-4 rounded-lg border border-line p-3">
        <InstitutionHeader institution={institution} compact />
      </div>
      {!c ? (
        <Notice tone="bad">{say("This admit card is not in our records. It is not real.", "এই প্রবেশপত্র আমাদের হিসাবে নেই। এটা আসল নয়।")}</Notice>
      ) : (
        <div className="flex flex-col gap-4">
          {c.state === "valid" ? (
            <Notice tone="ok">
              <b className="block text-lg">{say("Real card", "আসল কার্ড")}</b>
              {say("May sit in this exam.", "এই পরীক্ষায় বসতে পারবে।")}
            </Notice>
          ) : c.state === "over" ? (
            <Notice>{say("The card is real, but this exam is over.", "কার্ডটি আসল, তবে এই পরীক্ষা শেষ।")}</Notice>
          ) : (
            <Notice tone="bad">
              <b className="block text-lg">{say("This card is not open now", "এই কার্ড এখন খোলা নেই")}</b>
              {say("Do not let them sit yet: send them to the office.", "এখন বসতে দেবেন না: অফিসে পাঠান।")}
            </Notice>
          )}
          <div className="flex items-start gap-4">
            {photo ? (
              // eslint-disable-next-line @next/next/no-img-element -- a short-lived signed link
              <img src={photo} alt={say("Photo of the student", "স্টুডেন্টের ছবি")} className="h-36 w-30 shrink-0 rounded-lg border border-line object-cover" />
            ) : null}
            <dl className="min-w-0 text-[15px]">
              <dt className="sr-only">{say("Name", "নাম")}</dt>
              <dd className="text-xl leading-tight font-bold break-words">{c.name}</dd>
              <dt className="sr-only">Student ID</dt>
              <dd className="text-muted">{c.student_code}</dd>
              <dt className="sr-only">{say("Batch", "ব্যাচ")}</dt>
              <dd className="mt-1">
                {c.course} · {c.batch}
              </dd>
              <dt className="sr-only">{say("Seat", "আসন")}</dt>
              <dd>{say(`Card and seat no. ${cardNo(c.card_no)}`, `কার্ড ও আসন নং ${cardNo(c.card_no)}`)}</dd>
            </dl>
          </div>
          <div>
            <h2 className="font-semibold">{c.exam}</h2>
            <ul className="mt-1 list-disc pl-5 text-[15px]">
              {c.subjects.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ul>
          </div>
          {photo ? null : <p className="text-[13px] text-muted">{say("No photo is kept for this student: check another ID.", "এই স্টুডেন্টের ছবি রাখা নেই: অন্য পরিচয়পত্র দেখে নিন।")}</p>}
        </div>
      )}
    </PlainShell>
  );
}
