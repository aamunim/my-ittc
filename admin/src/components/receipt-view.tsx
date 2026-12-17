import { takaInWords } from "@/lib/bangla-words";
import { bnDateTime, taka } from "@/lib/format";
import { type Institution, contactLine } from "@/lib/institution";
import type { ReceiptTemplate } from "@/lib/receipt-template";

export type ReceiptData = {
  kind: "payment" | "refund";
  receipt_no: string;
  received_at: string;
  student_name: string;
  student_code: string;
  course: string | null;
  batch: string | null;
  rows: { text: string; amount: number }[];
  amount: number;
  method: string;
  reference: string | null;
  note: string | null;
  balance: number;
  receiver: string;
  external_receipt_no: string | null;
  cancelled: boolean;
  cancel_reason: string | null;
  /** The cancelled receipt this one corrects. */
  replaces_no?: string | null;
  /** The receipt that corrects this (cancelled) one. */
  replaced_by_no?: string | null;
};

const SIZE = {
  sm: { base: "text-[12px]", title: "text-[15px]", small: "text-[10px]" },
  md: { base: "text-[14px]", title: "text-lg", small: "text-[12px]" },
  lg: { base: "text-[16px]", title: "text-xl", small: "text-[13px]" },
} as const;

// One copy of a receipt drawn with a design. Plain markup (no hooks), so the receipt page and
// the designer's live preview draw exactly the same thing.
function Copy({ t, d, inst, qr, label }: { t: ReceiptTemplate; d: ReceiptData; inst: Institution; qr: string | null; label?: string }) {
  const thermal = t.paper === "thermal80";
  const sz = thermal ? SIZE.sm : SIZE[t.size];
  const contact = t.show.contact ? contactLine(inst) : "";
  return (
    <div className={`relative ${sz.base}`} style={{ ["--rc" as string]: t.color }}>
      {d.cancelled ? (
        <div className="pointer-events-none absolute top-1/3 left-1/2 z-10 -translate-x-1/2 -rotate-12 rounded-lg border-[6px] border-double border-bad px-8 py-2 text-6xl font-bold tracking-wide text-bad opacity-75">
          বাতিল
        </div>
      ) : null}
      <header className={`flex items-center gap-3 border-b-2 border-(--rc) pb-2 ${thermal ? "flex-col gap-1 text-center" : ""}`}>
        {t.show.logo && inst.logo ? (
          // eslint-disable-next-line @next/next/no-img-element -- a data: URL; next/image adds nothing here
          <img src={inst.logo} alt="" className={thermal ? "size-10 object-contain" : "size-14 object-contain"} />
        ) : null}
        <div className="min-w-0">
          <div className={`${sz.title} leading-tight font-bold`}>{inst.name_bn}</div>
          {t.show.name_en && inst.name_en ? <div className={sz.small}>{inst.name_en}</div> : null}
          {contact ? <div className={`${sz.small} text-neutral-600`}>{contact}</div> : null}
        </div>
        {label ? <span className={`ml-auto self-start rounded border border-neutral-400 px-1.5 ${sz.small}`}>{label}</span> : null}
      </header>
      <div className="mt-2 text-center font-semibold text-(--rc)">{d.kind === "refund" ? t.refund_title : t.title}</div>
      <div className={`mt-3 flex flex-wrap justify-between gap-x-2 ${thermal ? "flex-col" : ""}`}>
        <span>
          রসিদ নং <b className="font-mono">{d.receipt_no}</b>
        </span>
        <span>{bnDateTime(d.received_at)}</span>
      </div>
      <div className="mt-2">
        <b>{d.student_name}</b> · <span className="font-mono">{d.student_code}</span>
        {t.show.course && (d.course || d.batch) ? (
          <>
            <br />
            {d.course ?? ""}
            {d.batch ? ` › ${d.batch}` : ""}
          </>
        ) : null}
      </div>
      <table className="mt-3 w-full border-collapse">
        <thead>
          <tr className={`border-b border-neutral-300 text-left ${sz.small} text-neutral-600`}>
            <th className="py-1 font-medium">বিবরণ</th>
            <th className="py-1 text-right font-medium">টাকা</th>
          </tr>
        </thead>
        <tbody>
          {t.show.split
            ? d.rows.map((l, i) => (
                <tr key={i} className="border-b border-neutral-200">
                  <td className="py-1">{l.text}</td>
                  <td className="py-1 text-right whitespace-nowrap">{taka(l.amount)}</td>
                </tr>
              ))
            : null}
          <tr>
            <td className="py-1 font-bold">
              মোট ({d.method}
              {d.reference ? ` · ${d.reference}` : ""})
            </td>
            <td className="py-1 text-right font-bold whitespace-nowrap">{taka(d.amount)}</td>
          </tr>
        </tbody>
      </table>
      {t.show.words ? <p className={`mt-1 ${sz.small}`}>কথায়: {takaInWords(d.amount)}</p> : null}
      {d.note ? <p className={`mt-2 ${sz.small}`}>নোট: {d.note}</p> : null}
      {d.cancelled && d.cancel_reason ? <p className={`mt-2 ${sz.small} text-bad`}>বাতিলের কারণ: {d.cancel_reason}</p> : null}
      {d.replaced_by_no ? <p className={`mt-1 ${sz.small} text-bad`}>সংশোধিত: <span className="font-mono">{d.replaced_by_no}</span></p> : null}
      {d.replaces_no ? <p className={`mt-1 ${sz.small}`}>রসিদ নং <span className="font-mono">{d.replaces_no}</span>-এর বদলে</p> : null}
      <footer className={`mt-4 flex items-end justify-between gap-4 ${thermal ? "flex-col items-center text-center" : ""}`}>
        <div className={sz.small}>
          {t.show.balance ? (
            <>
              এখন মোট বাকি: {taka(d.balance)}
              <br />
            </>
          ) : null}
          {t.show.receiver ? (
            <>
              গ্রহণকারী: {d.receiver}
              <br />
            </>
          ) : null}
          {d.external_receipt_no ? <>আগের রসিদ নং: {d.external_receipt_no}</> : null}
          {t.show.signature ? (
            <div className="mt-7 w-36 border-t border-neutral-700 pt-0.5 text-center">{t.signature_label}</div>
          ) : null}
        </div>
        {t.show.qr && qr ? (
          <div className="flex flex-col items-center gap-1">
            <div className={thermal ? "size-20" : "size-24"} aria-label="রসিদ যাচাইয়ের QR" dangerouslySetInnerHTML={{ __html: qr }} />
            <span className="text-[11px] text-neutral-600">স্ক্যান করে যাচাই করুন</span>
          </div>
        ) : null}
      </footer>
      {t.show.footer && inst.receipt_footer ? (
        <p className="mt-3 border-t border-neutral-300 pt-1 text-center text-[11px] text-neutral-600">{inst.receipt_footer}</p>
      ) : null}
    </div>
  );
}

const WIDTH = { a5: "max-w-[148mm]", a4: "max-w-[190mm]", thermal80: "max-w-[74mm]" } as const;

export function ReceiptView({ template, data, institution, qr }: { template: ReceiptTemplate; data: ReceiptData; institution: Institution; qr: string | null }) {
  return (
    <article
      className={`relative mx-auto w-full ${WIDTH[template.paper]} rounded-md border border-dashed border-line bg-white ${template.paper === "thermal80" ? "p-3" : "p-6"} text-black print:max-w-none print:border-0 print:p-0`}
    >
      {template.paper === "a4" ? (
        <div className="flex flex-col gap-6">
          <Copy t={template} d={data} inst={institution} qr={qr} label="ছাত্র কপি" />
          <div className="border-t-2 border-dashed border-neutral-400 text-center text-[10px] text-neutral-500">✂ এখানে কাটুন</div>
          <Copy t={template} d={data} inst={institution} qr={qr} label="অফিস কপি" />
        </div>
      ) : (
        <Copy t={template} d={data} inst={institution} qr={qr} />
      )}
    </article>
  );
}
