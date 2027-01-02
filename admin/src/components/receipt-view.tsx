import { takaInWords } from "@/lib/bangla-words";
import { printed } from "@/lib/format";
import type { Purpose } from "@/lib/labels";
import { type Institution, contactLine } from "@/lib/institution";
import { PRINTED_COPY_NAMES, type CopyKind, type ReceiptTemplate, type ShowKey, copiesOf, printOrdinal, showsOn } from "@/lib/receipt-template";

const PURPOSE_ON_PAPER: Record<Purpose, string> = { fee: "কোর্স ফি", service: "সেবা ও অন্যান্য", old_due: "পূর্বের বকেয়া" };

export type ReceiptData = {
  kind: "payment" | "refund";
  /** What the money is for; printed large. */
  purpose?: Purpose;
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
  /** Course fees still due; null on a receipt for something else. */
  balance: number | null;
  /** What is left of a former student's earlier dues. */
  old_due_left?: number | null;
  receiver: string;
  external_receipt_no: string | null;
  cancelled: boolean;
  cancel_reason: string | null;
  /** The cancelled receipt this one corrects. */
  replaces_no?: string | null;
  /** The receipt that corrects this (cancelled) one. */
  replaced_by_no?: string | null;
  /** Which print of the receipt this will be: from the 2nd on it is stamped a duplicate. */
  print_no?: number | null;
};

const SIZE = {
  sm: { base: "text-[12px]", title: "text-[15px]", small: "text-[10px]" },
  md: { base: "text-[14px]", title: "text-lg", small: "text-[12px]" },
  lg: { base: "text-[16px]", title: "text-xl", small: "text-[13px]" },
} as const;

// One copy of a receipt drawn with a design. Plain markup (no hooks), so the receipt page and
// the designer's live preview draw exactly the same thing. Thermal paper prints black only, so
// there the colour is black, the total sits in a black box, and stamps are boxed words rather
// than faint watermarks.
function Copy({
  t,
  d,
  inst,
  qr,
  copy,
  label,
}: {
  t: ReceiptTemplate;
  d: ReceiptData;
  inst: Institution;
  qr: string | null;
  /** Which copy this is; null when the paper prints only one. */
  copy: CopyKind | null;
  label: string | null;
}) {
  const thermal = t.paper === "thermal80";
  const sz = thermal ? SIZE.sm : SIZE[t.size];
  const on = (k: ShowKey) => showsOn(t, k, copy);
  const contact = on("contact") ? contactLine(inst) : "";
  const duplicate = d.print_no && d.print_no > 1 ? `প্রতিলিপি · ${printOrdinal(d.print_no)} প্রিন্ট` : null;
  return (
    <div className={`relative ${sz.base}`} style={{ ["--rc" as string]: thermal ? "#000000" : t.color }}>
      {d.cancelled && !thermal ? (
        <div className="pointer-events-none absolute top-1/3 left-1/2 z-10 -translate-x-1/2 -rotate-12 rounded-lg border-[6px] border-double border-bad px-8 py-2 text-6xl font-bold tracking-wide text-bad opacity-75">
          বাতিল
        </div>
      ) : null}
      {duplicate && thermal ? (
        <div className="mb-1 border-b border-dashed border-black pb-1 text-center font-bold">*** {duplicate} ***</div>
      ) : null}
      <header className={`flex items-center gap-3 border-b-2 border-(--rc) pb-2 ${thermal ? "flex-col gap-1 text-center" : ""}`}>
        {on("logo") && inst.logo ? (
          // eslint-disable-next-line @next/next/no-img-element -- a data: URL; next/image adds nothing here
          <img src={inst.logo} alt="" className={thermal ? "size-10 object-contain grayscale" : "size-14 object-contain"} />
        ) : null}
        <div className="min-w-0">
          <div className={`${sz.title} leading-tight font-bold`}>{inst.name_bn}</div>
          {on("name_en") && inst.name_en ? <div className={sz.small}>{inst.name_en}</div> : null}
          {contact ? <div className={`${sz.small} ${thermal ? "" : "text-neutral-600"}`}>{contact}</div> : null}
        </div>
        {!thermal && (label || duplicate) ? (
          <div className="ml-auto flex shrink-0 flex-col items-end gap-1 self-start">
            {label ? <span className={`rounded border border-neutral-400 px-1.5 ${sz.small}`}>{label}</span> : null}
            {duplicate ? (
              <span className="rounded border border-amber-700 bg-amber-50 px-1.5 text-[11px] font-semibold text-amber-800 print:bg-white">
                {duplicate}
              </span>
            ) : null}
          </div>
        ) : null}
      </header>
      <div className="mt-2 text-center font-semibold text-(--rc)">{d.kind === "refund" ? t.refund_title : t.title}</div>
      {d.purpose ? (
        <div className={`mx-auto mt-1 w-fit rounded-md border-2 px-3 text-center font-bold ${sz.title} ${thermal ? "border-black" : "border-(--rc) text-(--rc)"}`}>{PURPOSE_ON_PAPER[d.purpose]}</div>
      ) : null}
      {label && thermal ? <div className="text-center">[ {label} ]</div> : null}
      {d.cancelled && thermal ? <div className="my-1 border-[3px] border-black text-center text-xl font-bold">বাতিল</div> : null}
      <div className={`mt-3 flex flex-wrap justify-between gap-x-2 ${thermal ? "flex-col" : ""}`}>
        <span>
          রসিদ নং <b className="font-mono">{d.receipt_no}</b>
        </span>
        <span>{printed.dateTime(d.received_at)}</span>
      </div>
      <div className="mt-2">
        <b>{d.student_name}</b> · <span className="font-mono">{d.student_code}</span>
        {on("course") && (d.course || d.batch) ? (
          <>
            <br />
            {d.course ?? ""}
            {d.batch ? ` › ${d.batch}` : ""}
          </>
        ) : null}
      </div>
      <table className="mt-3 w-full border-collapse">
        <thead>
          <tr className={`border-b text-left ${sz.small} ${thermal ? "border-black" : "border-neutral-300 text-neutral-600"}`}>
            <th className="py-1 font-medium">বিবরণ</th>
            <th className="py-1 text-right font-medium">টাকা</th>
          </tr>
        </thead>
        <tbody>
          {on("split")
            ? d.rows.map((l, i) => (
                <tr key={i} className={`border-b ${thermal ? "border-dashed border-black" : "border-neutral-200"}`}>
                  <td className="py-1">{l.text}</td>
                  <td className="py-1 text-right whitespace-nowrap">{printed.taka(l.amount)}</td>
                </tr>
              ))
            : null}
          <tr className={thermal ? "bg-black text-white [print-color-adjust:exact]" : ""}>
            <td className={`py-1 font-bold ${thermal ? "px-1" : ""}`}>
              মোট ({d.method}
              {d.reference ? ` · ${d.reference}` : ""})
            </td>
            <td className={`py-1 text-right font-bold whitespace-nowrap ${thermal ? "px-1" : ""}`}>{printed.taka(d.amount)}</td>
          </tr>
        </tbody>
      </table>
      {on("words") ? <p className={`mt-1 ${sz.small}`}>কথায়: {takaInWords(d.amount)}</p> : null}
      {d.note ? <p className={`mt-2 ${sz.small}`}>নোট: {d.note}</p> : null}
      {d.cancelled && d.cancel_reason ? <p className={`mt-2 ${sz.small} ${thermal ? "" : "text-bad"}`}>বাতিলের কারণ: {d.cancel_reason}</p> : null}
      {d.replaced_by_no ? (
        <p className={`mt-1 ${sz.small} ${thermal ? "" : "text-bad"}`}>
          সংশোধিত: <span className="font-mono">{d.replaced_by_no}</span>
        </p>
      ) : null}
      {d.replaces_no ? (
        <p className={`mt-1 ${sz.small}`}>
          রসিদ নং <span className="font-mono">{d.replaces_no}</span>-এর বদলে
        </p>
      ) : null}
      <footer className={`mt-4 flex items-end justify-between gap-4 ${thermal ? "flex-col items-center text-center" : ""}`}>
        <div className={sz.small}>
          {d.old_due_left != null ? (
            <>
              পূর্বের বকেয়ার এখনো বাকি: {printed.taka(d.old_due_left)}
              <br />
            </>
          ) : null}
          {on("balance") && d.balance !== null ? (
            <>
              এখন মোট বাকি: {printed.taka(d.balance)}
              <br />
            </>
          ) : null}
          {on("receiver") ? (
            <>
              গ্রহণকারী: {d.receiver}
              <br />
            </>
          ) : null}
          {d.external_receipt_no ? <>আগের রসিদ নং: {d.external_receipt_no}</> : null}
          {on("payer_signature") || on("signature") ? (
            <div className={`mt-7 flex gap-6 ${thermal ? "flex-col items-center gap-7" : ""}`}>
              {on("payer_signature") ? <div className="w-36 border-t border-neutral-700 pt-0.5 text-center">জমাদাতার স্বাক্ষর</div> : null}
              {on("signature") ? <div className="w-36 border-t border-neutral-700 pt-0.5 text-center">{t.signature_label}</div> : null}
            </div>
          ) : null}
        </div>
        {on("qr") && qr ? (
          <div className="flex flex-col items-center gap-1">
            <div className={thermal ? "size-20" : "size-24"} aria-label="রসিদ যাচাইয়ের QR" dangerouslySetInnerHTML={{ __html: qr }} />
            <span className={`text-[11px] ${thermal ? "" : "text-neutral-600"}`}>স্ক্যান করে যাচাই করুন</span>
          </div>
        ) : null}
      </footer>
      {on("footer") && inst.receipt_footer ? (
        <p className={`mt-3 border-t pt-1 text-center text-[11px] ${thermal ? "border-black" : "border-neutral-300 text-neutral-600"}`}>
          {inst.receipt_footer}
        </p>
      ) : null}
    </div>
  );
}

const WIDTH = { a5: "max-w-[148mm]", a4: "max-w-[190mm]", a4l: "max-w-[281mm]", thermal80: "max-w-[74mm]" } as const;

export function ReceiptView({ template, data, institution, qr }: { template: ReceiptTemplate; data: ReceiptData; institution: Institution; qr: string | null }) {
  const t = template;
  const copies = copiesOf(t);
  const two = copies.length === 2;
  const draw = (copy: CopyKind) => (
    <Copy key={copy} t={t} d={data} inst={institution} qr={qr} copy={two ? copy : null} label={two ? PRINTED_COPY_NAMES[copy] : null} />
  );
  return (
    <article
      className={`relative mx-auto w-full ${WIDTH[t.paper]} rounded-md border border-dashed border-line bg-white ${t.paper === "thermal80" ? "p-3" : "p-6"} text-black print:max-w-none print:border-0 print:p-0`}
    >
      {!two ? (
        draw(copies[0])
      ) : t.paper === "a4l" ? (
        <div className="grid grid-cols-2">
          <div className="pr-5">{draw(copies[0])}</div>
          <div className="relative border-l-2 border-dashed border-neutral-400 pl-5">
            <span aria-hidden className="absolute -top-2 -left-2 bg-white text-[12px] text-neutral-500">
              ✂
            </span>
            {draw(copies[1])}
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-6">
          {draw(copies[0])}
          {t.paper === "thermal80" && t.thermal_cut === "page" ? (
            // Each copy on its own page: a printer with an auto-cutter cuts between them.
            <div className="border-t-2 border-dashed border-neutral-400 text-center text-[10px] text-neutral-500 print:break-after-page print:border-0 print:text-transparent">
              ✂
            </div>
          ) : (
            <div className="border-t-2 border-dashed border-neutral-400 text-center text-[10px] text-neutral-500">✂ এখানে কাটুন</div>
          )}
          {draw(copies[1])}
        </div>
      )}
    </article>
  );
}
