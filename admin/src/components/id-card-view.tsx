import { code128Bars } from "@/lib/code128";
import { type QrShape, type SceneStudent, backScene, frontScene, sceneSvg } from "@/lib/card-scene";
import { type IdCardDesign, cardSize } from "@/lib/id-card";
import type { Institution } from "@/lib/institution";

export type CardStudent = {
  code: string;
  name: string;
  course: string | null;
  /** The course as the college's card writes it. */
  course_line?: string | null;
  session?: string | null;
  batch: string | null;
  phone: string | null;
  blood: string | null;
  guardian_phone: string | null;
  photo: string | null;
  /** The card's QR (an SVG), when the design shows it. */
  qr?: string | null;
  /** The same QR for the college's card. */
  qr_shape?: QrShape | null;
  /** The card's serial number, printed small under the QR. */
  serial?: number | null;
};

// Drawn in millimetres so the screen preview and the printed card are the same thing.
// Plain markup (no hooks): the print pages and the designer's live preview share it.

function Barcode({ text, width, height }: { text: string; width: number; height: number }) {
  const b = code128Bars(text);
  if (!b) return null;
  const quiet = 6;
  const total = b.width + quiet * 2;
  return (
    <svg
      viewBox={`0 0 ${total} 10`}
      preserveAspectRatio="none"
      style={{ width: `${width}mm`, height: `${height}mm` }}
      role="img"
      aria-label={`বারকোড ${text}`}
      shapeRendering="crispEdges"
    >
      <rect width={total} height={10} fill="#fff" />
      {b.bars.map(([x, w]) => (
        <rect key={x} x={x + quiet} width={w} height={10} fill="#000" />
      ))}
    </svg>
  );
}

// The card's own QR: opens /c/<token>, which says whether the card is still valid.
function Qr({ svg, size, serial }: { svg: string | null | undefined; size: number; serial?: number | null }) {
  return (
    <div className="flex shrink-0 flex-col items-center">
      {svg ? (
        <div
          style={{ width: `${size}mm`, height: `${size}mm` }}
          className="bg-white [&>svg]:block [&>svg]:size-full"
          role="img"
          aria-label="কার্ড যাচাইয়ের QR"
          dangerouslySetInnerHTML={{ __html: svg }}
        />
      ) : (
        <div style={{ width: `${size}mm`, height: `${size}mm` }} className="grid place-items-center border border-dashed border-neutral-400 text-[5pt] text-neutral-500">
          QR
        </div>
      )}
      {serial ? <div className="mt-[0.3mm] text-[4.5pt] leading-none text-neutral-500">কার্ড নং {serial.toLocaleString("bn-BD")}</div> : null}
    </div>
  );
}

function Photo({ src, w, h }: { src: string | null; w: number; h: number }) {
  const style = { width: `${w}mm`, height: `${h}mm` };
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element -- a signed link or data: URL
    <img src={src} alt="" style={style} className="shrink-0 rounded-[1mm] border-[0.6mm] border-white bg-neutral-200 object-cover" />
  ) : (
    <div style={style} className="flex shrink-0 items-center justify-center rounded-[1mm] border-[0.6mm] border-white bg-neutral-200 text-[6pt] text-neutral-500">
      ছবি
    </div>
  );
}

function Header({ d, inst, compact }: { d: IdCardDesign; inst: Institution; compact?: boolean }) {
  return (
    <div className={`flex items-center gap-[2mm] bg-(--cc) px-[2.5mm] text-white ${compact ? "py-[1.6mm]" : "flex-col py-[2mm] text-center"}`}>
      {d.show.logo && inst.logo ? (
        // eslint-disable-next-line @next/next/no-img-element -- a data: URL
        <img src={inst.logo} alt="" className="size-[8mm] shrink-0 rounded-full bg-white object-contain p-[0.5mm]" />
      ) : null}
      <div className="min-w-0 leading-tight">
        <div className="text-[8pt] font-bold">{inst.name_bn}</div>
        {d.show.name_en && inst.name_en ? <div className="text-[5.5pt] opacity-90">{inst.name_en}</div> : null}
        <div className="mt-[0.6mm] inline-block rounded-full bg-white/20 px-[1.6mm] text-[5.5pt]">{d.title}</div>
      </div>
    </div>
  );
}

function Rows({ d, s }: { d: IdCardDesign; s: CardStudent }) {
  const rows: [string, string][] = [];
  if (d.show.course && s.course) rows.push(["কোর্স", s.course]);
  if (d.show.batch && s.batch) rows.push(["ব্যাচ", s.batch]);
  if (d.show.blood && s.blood) rows.push(["রক্ত", s.blood]);
  if (d.show.phone && s.phone) rows.push(["ফোন", s.phone]);
  if (d.valid_until) rows.push(["মেয়াদ", d.valid_until]);
  return (
    <dl className="grid gap-[0.4mm] text-[6.5pt]">
      {rows.map(([k, v]) => (
        <div key={k} className="flex justify-between gap-[2mm] border-b border-dashed border-neutral-300">
          <dt className="text-neutral-500">{k}</dt>
          <dd className="truncate text-right">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

/** What the college's card needs of a student. */
export const sceneStudent = (s: CardStudent): SceneStudent => ({
  code: s.code,
  name: s.name,
  course: s.course_line ?? s.course,
  session: s.session ?? null,
  phone: s.phone,
  guardian_phone: s.guardian_phone,
  blood: s.blood,
  photo: s.photo,
  qr: s.qr_shape ?? null,
  serial: s.serial ?? null,
});

/** The college's own card. Its words are escaped in sceneSvg. */
function Scene({ svg, hole }: { svg: string; hole?: number | null }) {
  return (
    <div className={frame} style={{ width: "54mm", height: "85.6mm" }}>
      <div className="[&>svg]:block" dangerouslySetInnerHTML={{ __html: svg }} />
      {hole ? <div aria-hidden className="absolute top-[1.3mm] size-[4mm] rounded-full border border-dashed border-neutral-400 bg-neutral-200 print:hidden" style={{ left: `${hole - 2}mm` }} /> : null}
    </div>
  );
}
const HOLE_AT = { left: 10.9, middle: 27, none: null } as const;

const frame = "relative overflow-hidden rounded-[2.5mm] bg-white text-black";

export function IdCardFront({ design: d, student: s, institution: inst, signature = null, guide }: {
  design: IdCardDesign;
  student: CardStudent;
  institution: Institution;
  /** The college's card has it on the front. */
  signature?: string | null;
  /** Show where the ribbon's hole comes. */
  guide?: boolean;
}) {
  if (d.style === "college") return <Scene svg={sceneSvg(frontScene(d, sceneStudent(s), signature))} hole={guide ? HOLE_AT[d.college.hole] : null} />;
  const { w, h } = cardSize(d.orientation);
  const style = { width: `${w}mm`, height: `${h}mm`, ["--cc" as string]: d.color };
  if (d.orientation === "landscape") {
    return (
      <div className={`${frame} flex flex-col`} style={style}>
        <Header d={d} inst={inst} compact />
        <div className="flex flex-1 gap-[3mm] p-[2.5mm]">
          {d.show.photo || d.show.qr ? (
            <div className="flex shrink-0 flex-col items-center gap-[1.5mm]">
              {d.show.photo ? <Photo src={s.photo} w={20} h={24} /> : null}
              {d.show.qr ? <Qr svg={s.qr} size={d.show.photo ? 11 : 16} serial={s.serial} /> : null}
            </div>
          ) : null}
          <div className="flex min-w-0 flex-1 flex-col">
            <div className="truncate text-[8.5pt] font-bold">{s.name}</div>
            <div className="mb-[1mm] font-mono text-[7pt] font-semibold text-(--cc)">{s.code}</div>
            <Rows d={d} s={s} />
            {d.show.barcode ? (
              <div className="mt-auto self-end">
                <Barcode text={s.code} width={40} height={6} />
              </div>
            ) : null}
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className={`${frame} flex flex-col`} style={style}>
      <Header d={d} inst={inst} />
      <div className="flex flex-col items-center px-[3mm] pt-[2.5mm]">
        {d.show.photo ? <Photo src={s.photo} w={21} h={25} /> : null}
        <div className="mt-[1mm] w-full truncate text-center text-[8.5pt] font-bold">{s.name}</div>
        <div className="mb-[1.2mm] font-mono text-[7pt] font-semibold text-(--cc)">{s.code}</div>
        <div className="w-full">
          <Rows d={d} s={s} />
        </div>
      </div>
      {d.show.barcode || d.show.qr ? (
        <div className="mt-auto flex items-end justify-center gap-[2mm] px-[3mm] pb-[2.2mm]">
          {d.show.barcode ? <Barcode text={s.code} width={d.show.qr ? 30 : 42} height={7} /> : null}
          {d.show.qr ? <Qr svg={s.qr} size={11} serial={s.serial} /> : null}
        </div>
      ) : null}
    </div>
  );
}

export function IdCardBack({
  design: d,
  student: s,
  institution: inst,
  signature,
  guide,
}: {
  design: IdCardDesign;
  student: CardStudent;
  institution: Institution;
  signature: string | null;
  guide?: boolean;
}) {
  if (d.style === "college") {
    const at = HOLE_AT[d.college.hole];
    return <Scene svg={sceneSvg(backScene(d, sceneStudent(s), inst))} hole={guide && at ? 54 - at : null} />;
  }
  const { w, h } = cardSize(d.orientation);
  const style = { width: `${w}mm`, height: `${h}mm`, ["--cc" as string]: d.color };
  const rules = d.show.rules ? d.rules.split("\n").map((r) => r.trim()).filter(Boolean) : [];
  const contact = [inst.address, inst.phone].filter(Boolean).join(" · ");
  return (
    <div className={`${frame} flex flex-col p-[3mm] pt-[4.5mm] text-[6.5pt] leading-snug`} style={style}>
      <div className="absolute inset-x-0 top-0 h-[2mm] bg-(--cc)" />
      {rules.length ? (
        <>
          <div className="mb-[1mm] text-[7pt] font-bold text-(--cc)">নিয়মাবলি</div>
          <ol className="space-y-[0.4mm] pl-[3.5mm]" style={{ listStyleType: "bengali" }}>
            {rules.map((r, i) => (
              <li key={i}>{r}</li>
            ))}
          </ol>
        </>
      ) : null}
      <div className="mt-[2mm] space-y-[0.6mm]">
        {d.show.guardian && s.guardian_phone ? (
          <div>
            <b>অভিভাবক:</b> {s.guardian_phone}
          </div>
        ) : null}
        {d.show.address && contact ? <div>{contact}</div> : null}
        <div className="text-neutral-500">কার্ডটি পাওয়া গেলে উপরের ঠিকানায় ফেরত দিন।</div>
      </div>
      {d.show.signature ? (
        <div className="mt-auto ml-auto flex w-[26mm] flex-col items-center">
          {signature ? (
            // eslint-disable-next-line @next/next/no-img-element -- a data: URL
            <img src={signature} alt="" className="h-[9mm] w-full object-contain" />
          ) : (
            <div className="h-[9mm]" />
          )}
          <div className="w-full border-t border-black text-center text-[6pt]">{d.signature_label}</div>
        </div>
      ) : null}
    </div>
  );
}
