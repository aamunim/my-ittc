import type { Metadata } from "next";
import Link from "next/link";
import { InstitutionHeader } from "@/components/institution-header";
import { Notice } from "@/components/ui";
import { taka } from "@/lib/format";
import { getInstitution } from "@/lib/institution-load";
import { PAY_TOKEN, PAY_TRAN, appReturnUrl, toPayInfo, toPayResult } from "@/lib/pay";
import { createClient } from "@/lib/supabase/server";
import { PayForm } from "./pay-form";

export const metadata: Metadata = { title: "অনলাইনে ফি জমা", robots: { index: false } };

// Public: the link staff send a student. Shows a masked name and what is owed; pays through
// the gateway chosen in Settings (SSLCommerz or Moneybag), which brings the student back here
// with ?tran= after paying.
export default async function PayPage({ params, searchParams }: PageProps<"/pay/[token]">) {
  const { token } = await params;
  const tran = (await searchParams).tran;
  const supabase = await createClient();
  const valid = PAY_TOKEN.test(token);
  const [info, result, institution] = await Promise.all([
    valid ? supabase.rpc("pay_link_info", { p_token: token }).then((r) => toPayInfo(r.data)) : null,
    valid && typeof tran === "string" && PAY_TRAN.test(tran)
      ? supabase.rpc("pay_link_result", { p_token: token, p_tran_id: tran }).then((r) => toPayResult(r.data))
      : null,
    getInstitution(),
  ]);

  return (
    <main className="flex min-h-screen justify-center p-4 sm:items-center">
      <div className="flex w-full max-w-md flex-col gap-4 rounded-2xl border border-line bg-card p-5 sm:p-6">
        <InstitutionHeader institution={institution} compact />
        <h1 className="text-xl font-bold">অনলাইনে ফি জমা</h1>
        {result?.fromApp && typeof tran === "string" ? (
          // Paid from the MY ITTC app: back into the app, which then shows the result itself.
          <a href={appReturnUrl(tran)} className="inline-flex h-11 items-center justify-center rounded-xl bg-accent font-semibold text-white hover:bg-accent-dark">
            MY ITTC অ্যাপে ফিরে যান
          </a>
        ) : null}
        {result?.status === "paid" ? (
          <>
            <Notice tone="ok">
              <b>{taka(result.amount)} জমা হয়েছে।</b>
              {result.charge > 0 ? ` (গেটওয়ে চার্জ ${taka(result.charge)} আলাদা)` : ""} রসিদ নং <span className="font-mono">{result.receipt_no}</span>
            </Notice>
            {result.verify_token ? (
              <Link href={`/verify/${result.verify_token}`} className="inline-flex h-11 items-center justify-center rounded-xl bg-accent font-semibold text-white hover:bg-accent-dark">
                রসিদ দেখুন
              </Link>
            ) : null}
          </>
        ) : result?.status === "started" ? (
          <Notice tone="warn">
            পেমেন্ট এখনো নিশ্চিত হয়নি। টাকা কেটে থাকলে কয়েক মিনিটের মধ্যে রসিদ হবে।{" "}
            <Link href={`/pay/${token}?tran=${tran}`} className="underline">
              আবার দেখুন
            </Link>
            । না হলে অফিসে জানান।
          </Notice>
        ) : result ? (
          <Notice tone="bad">
            টাকা কাটা হয়নি: {result.status === "cancelled" ? "আপনি বাতিল করেছেন।" : "পেমেন্ট হয়নি।"} চাইলে আবার চেষ্টা করুন।
          </Notice>
        ) : null}

        {!info ? (
          <Notice tone="bad">এই লিংক কাজ করে না। হয়তো অফিস নতুন লিংক দিয়েছে। অফিস থেকে লিংকটা আবার নিন।</Notice>
        ) : (
          <>
            <div className="text-[15px]">
              <span className="text-muted">ছাত্র</span> <b>{info.student_name}</b> · <span className="font-mono text-sm">{info.student_code}</span>
            </div>
            {info.payable > 0 ? (
              <>
                <div>
                  <div className="text-sm text-muted">এখন দেওয়ার মতো বাকি</div>
                  <div className="text-2xl font-bold">{taka(info.payable)}</div>
                </div>
                {result?.status === "paid" ? null : info.enabled ? (
                  <>
                    {info.test_mode ? <Notice tone="warn">পরীক্ষামূলক মোড: আসল টাকা কাটবে না।</Notice> : null}
                    <PayForm token={token} info={info} />
                  </>
                ) : (
                  <Notice tone="warn">অনলাইনে টাকা দেওয়া এখন বন্ধ আছে। অফিসে টাকা দিন।</Notice>
                )}
              </>
            ) : (
              <Notice tone="ok">এখন কোনো বাকি নেই। ধন্যবাদ।</Notice>
            )}
          </>
        )}
        <p className="text-center text-[12px] text-muted">সমস্যা হলে অফিসে যোগাযোগ করুন{institution.phone ? `: ${institution.phone}` : "।"}</p>
      </div>
    </main>
  );
}
