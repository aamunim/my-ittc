import { type Institution, contactLine } from "@/lib/institution";

// The institute's name block on receipts and the receipt check. Plain markup, so the settings
// page can show the same thing as a live preview. The logo is a data: URL shown with <img>
// (an SVG there cannot run scripts).
export function InstitutionHeader({ institution: i, compact = false }: { institution: Institution; compact?: boolean }) {
  const contact = contactLine(i);
  return (
    <div className={`flex items-center gap-3 ${compact ? "" : "border-b-2 border-black pb-2"}`}>
      {i.logo ? (
        // eslint-disable-next-line @next/next/no-img-element -- a data: URL; next/image adds nothing here
        <img src={i.logo} alt="" className={compact ? "size-10 object-contain" : "size-14 object-contain"} />
      ) : null}
      <div className="min-w-0 text-left">
        <div className={compact ? "font-bold" : "text-lg leading-tight font-bold"}>{i.name_bn}</div>
        {i.name_en ? <div className="text-[13px]">{i.name_en}</div> : null}
        {contact ? <div className="text-[11px] text-neutral-600">{contact}</div> : null}
      </div>
    </div>
  );
}
