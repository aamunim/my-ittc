import type { Metadata } from "next";
import { PlainShell } from "@/components/auth-shell";
import { InstitutionHeader } from "@/components/institution-header";
import { Notice } from "@/components/ui";
import { bnDate, taka } from "@/lib/format";
import { purposeName } from "@/lib/labels";
import { getInstitution } from "@/lib/institution-load";
import { createClient } from "@/lib/supabase/server";
import { say } from "@/lib/say";

export function generateMetadata(): Metadata {
  return { title: say("Receipt check", "রসিদ যাচাই"), robots: { index: false } };
}

// Public: the QR on every receipt opens this. Shows only enough to tell a real receipt from a
// fake one (the database shortens the name).
export default async function VerifyPage({ params }: PageProps<"/verify/[token]">) {
  const { token } = await params;
  const supabase = await createClient();
  const { data, error } = /^[0-9a-f]{32}$/.test(token)
    ? await supabase.rpc("verify_receipt", { p_token: token })
    : { data: [], error: null };
  if (error) throw new Error(error.message);
  const r = data?.[0];
  const institution = await getInstitution();

  return (
    <PlainShell title={say("Receipt check", "রসিদ যাচাই")}>
      <div className="mb-4 rounded-lg border border-line p-3">
        <InstitutionHeader institution={institution} compact />
      </div>
      {!r ? (
        <Notice tone="bad">{say("This receipt is not in our accounts. It may not be genuine; please contact the office.", "এই রসিদ আমাদের হিসাবে নেই। রসিদটি আসল নাও হতে পারে; অফিসে যোগাযোগ করুন।")}</Notice>
      ) : (
        <div className="flex flex-col gap-3">
          {r.cancelled ? (
            <Notice tone="bad">{say("This receipt has been cancelled.", "এই রসিদ বাতিল করা হয়েছে।")}</Notice>
          ) : (
            <Notice tone="ok">{say("The receipt is genuine.", "রসিদটি আসল।")}</Notice>
          )}
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-[15px]">
            <dt className="text-muted">{say("Receipt no.", "রসিদ নং")}</dt>
            <dd className="font-mono">{r.receipt_no}</dd>
            <dt className="text-muted">{say("Date", "তারিখ")}</dt>
            <dd>{bnDate(r.issued_on)}</dd>
            {r.purpose ? (
              <>
                <dt className="text-muted">{say("For what", "কিসের টাকা")}</dt>
                <dd>{purposeName(r.purpose)}</dd>
              </>
            ) : null}
            <dt className="text-muted">{r.kind === "refund" ? say("Refund", "ফেরত") : say("Paid", "জমা")}</dt>
            <dd>{taka(r.amount)}</dd>
            {Number(r.refunded_amount) > 0 ? (
              <>
                <dt className="text-muted">{say("Refunded later", "পরে ফেরত")}</dt>
                <dd>{taka(r.refunded_amount)}</dd>
              </>
            ) : null}
            <dt className="text-muted">{say("Name", "নাম")}</dt>
            <dd>{r.student_name}</dd>
          </dl>
        </div>
      )}
    </PlainShell>
  );
}
