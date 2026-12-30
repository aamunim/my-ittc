import type { Institution } from "@/lib/institution";
import { contactLine } from "@/lib/institution";
import { cardNo } from "@/lib/exams";

// Exam papers, A4, in English like the receipts: the admit card and the hall's attendance sheet.
// Plain markup, sized in millimetres. The app draws the same card on the phone (AdmitPdf.kt):
// change both together.

export type AdmitCardData = {
  name: string;
  code: string;
  no: number | null;
  photo: string | null;
  /** The card's QR (an SVG). */
  qr: string;
};

export const CARD_RULES = ["Bring this card on every exam day.", "Exam dates and times are in the routine, in the notice.", "Come to the hall 15 minutes before the exam starts.", "Phones are not allowed in the hall."];

export function PaperHead({ institution: i, title, sub }: { institution: Institution; title: string; sub: string }) {
  const contact = contactLine(i);
  return (
    <div className="flex items-center gap-[4mm] border-b-[0.6mm] border-[#0b6fae] pb-[4mm]">
      {i.logo ? (
        // eslint-disable-next-line @next/next/no-img-element -- a data: URL
        <img src={i.logo} alt="" className="size-[17mm] shrink-0 object-contain" />
      ) : null}
      <div className="min-w-0 flex-1">
        <div className="text-[16pt] leading-tight font-bold text-[#0a3d62]">{i.name_en || i.name_bn}</div>
        {contact ? <div className="text-[8.5pt] text-neutral-700">{contact}</div> : null}
      </div>
      <div className="shrink-0 text-right">
        <div className="text-[14pt] font-bold text-[#0a3d62]">{title}</div>
        <div className="text-[9.5pt]">{sub}</div>
      </div>
    </div>
  );
}

const cell = "border border-neutral-400 px-[2.5mm] text-left";

export function AdmitCard({ card: c, exam, subjects, course, batch, session, institution, signature }: { card: AdmitCardData; exam: string; subjects: string[]; course: string; batch: string; session: string | null; institution: Institution; signature: string | null }) {
  // Many subjects: closer rows, so the card stays on one page.
  const row = Math.min(9, 102 / (subjects.length + 1));
  return (
    <article className="flex min-h-[270mm] w-[186mm] flex-col bg-white text-[10.5pt] text-black">
      <PaperHead institution={institution} title="Admit card" sub={`No. ${cardNo(c.no)}`} />
      <h2 className="mt-[6mm] text-[15pt] font-bold">{exam}</h2>
      <div className="mt-[4mm] flex items-start gap-[8mm]">
        <dl className="grid min-w-0 flex-1 grid-cols-[34mm_minmax(0,1fr)] border-t border-neutral-300 [&>*]:border-b [&>*]:border-neutral-300 [&>*]:py-[1.7mm]">
          <dt className="text-neutral-600">Name</dt>
          <dd className="font-bold">{c.name}</dd>
          <dt className="text-neutral-600">Student ID</dt>
          <dd className="font-bold">{c.code}</dd>
          <dt className="text-neutral-600">Course</dt>
          <dd className="font-bold">{course}</dd>
          <dt className="text-neutral-600">Batch</dt>
          <dd className="font-bold">{batch}</dd>
          {session ? (
            <>
              <dt className="text-neutral-600">Session</dt>
              <dd className="font-bold">{session}</dd>
            </>
          ) : null}
        </dl>
        {c.photo ? (
          // eslint-disable-next-line @next/next/no-img-element -- a short-lived signed link
          <img src={c.photo} alt="" className="h-[42mm] w-[35mm] shrink-0 border border-neutral-400 object-cover" />
        ) : (
          <div className="grid h-[42mm] w-[35mm] shrink-0 place-items-center border border-dashed border-neutral-500 px-[2mm] text-center text-[8.5pt] text-neutral-500">Paste a passport size photo</div>
        )}
      </div>
      <h3 className="mt-[6mm] mb-[2mm] text-[11.5pt] font-bold">Subjects of the exam</h3>
      <table className={`w-full border-collapse ${row < 5.2 ? "text-[7.5pt] leading-[1.1]" : row < 7 ? "text-[9pt] leading-[1.2]" : ""}`}>
        <thead>
          <tr className="bg-[#eaf2f8]" style={{ height: `${row}mm` }}>
            <th className={`${cell} w-[14mm]`}>No.</th>
            <th className={cell}>Subject</th>
            <th className={`${cell} w-[58mm]`}>Invigilator&apos;s signature</th>
          </tr>
        </thead>
        <tbody>
          {subjects.map((s, i) => (
            <tr key={s} style={{ height: `${row}mm` }}>
              <td className={cell}>{i + 1}</td>
              <td className={`${cell} font-semibold`}>{s}</td>
              <td className={cell} />
            </tr>
          ))}
        </tbody>
      </table>
      <h3 className="mt-[5mm] text-[11pt] font-bold">Please remember</h3>
      <ol className="mt-[1mm] list-decimal pl-[6mm] text-[9.5pt] leading-[1.5]">
        {CARD_RULES.map((r) => (
          <li key={r}>{r}</li>
        ))}
      </ol>
      <div className="mt-auto flex items-end justify-between gap-[8mm] pt-[5mm]">
        <div className="flex items-end gap-[3mm]">
          <div className="size-[28mm] [&>svg]:block [&>svg]:size-full" role="img" aria-label="QR to check the card" dangerouslySetInnerHTML={{ __html: c.qr }} />
          <div className="text-[9pt] text-neutral-700">
            Scan to see that this
            <br />
            card is real
          </div>
        </div>
        <div className="w-[62mm] text-center text-[9.5pt]">
          {/* eslint-disable-next-line @next/next/no-img-element -- a data: URL */}
          {signature ? <img src={signature} alt="" className="mx-auto h-[13mm] object-contain" /> : <div className="h-[13mm]" />}
          <div className="border-t border-black pt-[1mm] font-bold">Principal</div>
          <div>{institution.name_en || institution.name_bn}</div>
        </div>
      </div>
    </article>
  );
}

export type HallRow = { id: string; no: number | null; name: string; code: string; photo: string | null };

export function HallSheet({ rows, page, of, exam, course, batch, subject, institution, last }: { rows: HallRow[]; page: number; of: number; exam: string; course: string; batch: string; subject: string; institution: Institution; last: boolean }) {
  const line = "inline-block min-w-[58mm] border-b border-black";
  return (
    <article className="flex min-h-[270mm] w-[186mm] flex-col bg-white text-[10pt] text-black">
      <PaperHead institution={institution} title="Attendance" sub={`Page ${page} of ${of}`} />
      <div className="mt-[4mm] mb-[3mm] flex items-end justify-between gap-[6mm]">
        <div className="min-w-0">
          <h2 className="text-[13pt] leading-tight font-bold">{exam}</h2>
          <div>
            {course} · {batch}
          </div>
        </div>
        <div className="shrink-0 text-right leading-[1.9]">
          <div>
            Subject <span className={`${line} text-left font-semibold`}>{subject || "\u00a0"}</span>
          </div>
          <div>
            Date and room <span className={line}>&nbsp;</span>
          </div>
        </div>
      </div>
      <table className="w-full border-collapse">
        <thead>
          <tr className="h-[7mm] bg-[#eaf2f8]">
            <th className={`${cell} w-[15mm]`}>Seat</th>
            <th className={`${cell} w-[14mm]`}>Photo</th>
            <th className={cell}>Student</th>
            <th className={`${cell} w-[34mm]`}>Student ID</th>
            <th className={`${cell} w-[52mm]`}>Signature</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className="h-[10.6mm]">
              <td className={`${cell} font-bold`}>{r.no}</td>
              <td className={`${cell} py-0`}>
                {/* eslint-disable-next-line @next/next/no-img-element -- a short-lived signed link */}
                {r.photo ? <img src={r.photo} alt="" className="mx-auto h-[9.6mm] w-[8mm] object-cover" /> : null}
              </td>
              <td className={`${cell} font-semibold`}>{r.name}</td>
              <td className={cell}>{r.code}</td>
              <td className={cell} />
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-auto flex items-end justify-between pt-[6mm]">
        <div>{last ? "Present ________   Absent ________" : ""}</div>
        <div className="w-[58mm] border-t border-black pt-[1mm] text-center">Invigilator</div>
      </div>
    </article>
  );
}
