import type { Metadata } from "next";
import { PlainShell } from "@/components/auth-shell";
import { InstitutionHeader } from "@/components/institution-header";
import { Notice } from "@/components/ui";
import { bnDate, bnNumber } from "@/lib/format";
import { getInstitution } from "@/lib/institution-load";
import { createClient } from "@/lib/supabase/server";
import { say } from "@/lib/say";

export function generateMetadata(): Metadata {
  return { title: say("ID card check", "আইডি কার্ড যাচাই"), robots: { index: false } };
}

// Public: the QR on every ID card opens this. Shows only enough to tell a valid card from a
// cancelled or fake one (the database shortens the name).
export default async function CardCheckPage({ params }: PageProps<"/c/[token]">) {
  const { token } = await params;
  const supabase = await createClient();
  const { data, error } = /^[0-9a-f]{24}$/.test(token) ? await supabase.rpc("verify_card", { p_token: token }) : { data: [], error: null };
  if (error) throw new Error(error.message);
  const c = data?.[0];
  const institution = await getInstitution();

  return (
    <PlainShell title={say("ID card check", "আইডি কার্ড যাচাই")}>
      <div className="mb-4 rounded-lg border border-line p-3">
        <InstitutionHeader institution={institution} compact />
      </div>
      {!c ? (
        <Notice tone="bad">{say("This card is not in our records. It may not be genuine; please contact the office.", "এই কার্ড আমাদের হিসাবে নেই। কার্ডটি আসল নাও হতে পারে; অফিসে যোগাযোগ করুন।")}</Notice>
      ) : (
        <div className="flex flex-col gap-3">
          {c.status === "valid" ? (
            <Notice tone="ok">{say("The card is valid.", "কার্ডটি বৈধ।")}</Notice>
          ) : c.status === "revoked" ? (
            <Notice tone="bad">
              {say(`This card has been cancelled${c.revoked_on ? ` (${bnDate(c.revoked_on)})` : ""}. If you find it, please return it to the office.`, `এই কার্ড বাতিল করা হয়েছে${c.revoked_on ? ` (${bnDate(c.revoked_on)})` : ""}। কার্ডটি পেলে অফিসে ফেরত দিন।`)}
            </Notice>
          ) : (
            <Notice tone="warn">{say("The card is genuine, but this student is not studying here now.", "কার্ডটি আসল, তবে এই স্টুডেন্ট এখন প্রতিষ্ঠানে পড়ছেন না।")}</Notice>
          )}
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-[15px]">
            <dt className="text-muted">{say("Name", "নাম")}</dt>
            <dd>{c.student_name}</dd>
            {c.course ? (
              <>
                <dt className="text-muted">{say("Course", "কোর্স")}</dt>
                <dd>{c.course}</dd>
              </>
            ) : null}
            <dt className="text-muted">{say("Card no.", "কার্ড নং")}</dt>
            <dd>{bnNumber(c.serial)}</dd>
            <dt className="text-muted">{say("Issued", "ইস্যু")}</dt>
            <dd>{bnDate(c.issued_on)}</dd>
          </dl>
        </div>
      )}
    </PlainShell>
  );
}
