import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import QRCode from "qrcode";
import { Notice, PageHeader, btn } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { bnDateTime } from "@/lib/format";
import { getInstitution } from "@/lib/institution-load";
import { DEFAULT_TEMPLATE, receiptPreset, toTemplate } from "@/lib/receipt-template";
import { CAN } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";
import { TemplateEditor } from "./template-editor";
import { SuccessNotice } from "@/components/toast";
import { say } from "@/lib/say";

export function generateMetadata(): Metadata {
  return { title: say("Receipt design", "রসিদের নকশা") };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function TemplatePage({ params, searchParams }: PageProps<"/receipt-designer/[id]">) {
  await requireRole(CAN.designReceipts);
  const { id } = await params;
  const sp = await searchParams;
  const isNew = id === "new";
  if (!isNew && !UUID.test(id)) notFound();
  const supabase = await createClient();

  const [tpl, courses, institution] = await Promise.all([
    isNew
      ? Promise.resolve({ data: null, error: null })
      : supabase
          .from("receipt_templates")
          .select("id, name, course_id, is_default, active, receipt_template_versions(id, version, config, created_at, created_by)")
          .eq("id", id)
          .maybeSingle(),
    supabase.from("courses").select("id, name").eq("active", true).order("name"),
    getInstitution(),
  ]);
  if (tpl.error) throw new Error(tpl.error.message);
  if (!isNew && !tpl.data) notFound();
  const versions = [...(tpl.data?.receipt_template_versions ?? [])].sort((a, b) => b.version - a.version);
  const wanted = typeof sp.v === "string" ? Number(sp.v) : null;
  const base = versions.find((v) => v.version === wanted) ?? versions[0];
  const saved = typeof sp.saved === "string" ? sp.saved : null;
  const preset = isNew ? receiptPreset(sp.preset) : null;

  const authorIds = [...new Set(versions.map((v) => v.created_by).filter((x): x is string => Boolean(x)))];
  const { data: authors } = authorIds.length
    ? await supabase.from("staff").select("user_id, full_name").in("user_id", authorIds)
    : { data: [] };
  const authorName = new Map((authors ?? []).map((a) => [a.user_id, a.full_name]));
  const sampleQr = await QRCode.toString("https://example.com/verify/sample", { type: "svg", margin: 0, errorCorrectionLevel: "M" });

  return (
    <>
      <div className="print:hidden">
        <PageHeader
          title={isNew ? say("New design", "নতুন নকশা") : (tpl.data?.name ?? "")}
          subtitle={
            <Link href="/receipt-designer" className={btn.link}>
              {say("← All designs", "← সব নকশা")}
            </Link>
          }
        />
      </div>
      {saved ? (
        <div className="print:hidden">
          <SuccessNotice>{say(`Version ${saved} is saved. New receipts use this design from now on. Older ones stay as they were.`, `সংস্করণ ${saved} সেভ হয়েছে। এখন থেকে নতুন রসিদ এই নকশায় কাটা হবে। আগের রসিদ আগের মতোই থাকবে।`)}</SuccessNotice>
        </div>
      ) : null}
      {wanted && base && base.version === wanted && versions[0] && base.version !== versions[0].version ? (
        <div className="print:hidden">
          <Notice tone="warn">{say(`You started from version ${wanted}. Saving it makes it the new version ${versions[0].version + 1}.`, `সংস্করণ ${wanted} থেকে শুরু করেছেন। সেভ করলে এটা নতুন সংস্করণ ${versions[0].version + 1} হিসেবে চালু হবে।`)}</Notice>
        </div>
      ) : null}
      <TemplateEditor
        key={`${id}-${base?.version ?? 0}-${preset?.key ?? ""}`}
        templateId={isNew ? null : id}
        initial={{
          name: tpl.data?.name ?? preset?.name ?? "",
          course_id: tpl.data?.course_id ?? "",
          is_default: tpl.data?.is_default ?? false,
          config: base ? toTemplate(base.config) : (preset?.config ?? DEFAULT_TEMPLATE),
        }}
        courses={courses.data ?? []}
        institution={institution}
        sampleQr={sampleQr}
      />
      {versions.length > 0 ? (
        <section className="flex flex-col gap-2 print:hidden">
          <h2 className="text-lg font-semibold">{say("Version", "সংস্করণ")}</h2>
          <ul className="flex flex-col divide-y divide-line rounded-2xl border border-line bg-card text-sm">
            {versions.map((v, i) => (
              <li key={v.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2">
                <span>
                  {say(`Version ${v.version} · ${bnDateTime(v.created_at)}${v.created_by ? ` · ${authorName.get(v.created_by) ?? "—"}` : ""}`, `সংস্করণ ${v.version} · ${bnDateTime(v.created_at)}${v.created_by ? ` · ${authorName.get(v.created_by) ?? "—"}` : ""}`)}
                </span>
                {i === 0 ? (
                  <span className="text-ok">{say("In use", "চলছে")}</span>
                ) : (
                  <Link href={`/receipt-designer/${id}?v=${v.version}`} className={btn.link}>
                    {say("Start from this", "এটা থেকে শুরু করুন")}
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}
