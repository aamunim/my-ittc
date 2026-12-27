import type { Metadata } from "next";
import Link from "next/link";
import { LanguageButton } from "@/components/language-button";
import { InstitutionHeader } from "@/components/institution-header";
import { Notice } from "@/components/ui";
import { taka } from "@/lib/format";
import { getInstitution } from "@/lib/institution-load";
import { PAY_TOKEN, PAY_TRAN, appReturnUrl, toPayInfo, toPayResult } from "@/lib/pay";
import { checkOpenPayments } from "@/lib/pay-check";
import { createClient } from "@/lib/supabase/server";
import { say } from "@/lib/say";
import { PayForm } from "./pay-form";

export function generateMetadata(): Metadata {
  return { title: say("Pay fees online", "অনলাইনে ফি জমা"), robots: { index: false } };
}

// Public: the link staff send a student. Shows a masked name and what is owed; pays through
// the gateway chosen in Settings (SSLCommerz, Moneybag or EPS), which brings the student back here
// with ?tran= after paying.
export default async function PayPage({ params, searchParams }: PageProps<"/pay/[token]">) {
  const { token } = await params;
  const tran = (await searchParams).tran;
  const supabase = await createClient();
  const valid = PAY_TOKEN.test(token);
  const load = () =>
    Promise.all([
      valid ? supabase.rpc("pay_link_info", { p_token: token }).then((r) => toPayInfo(r.data)) : null,
      valid && typeof tran === "string" && PAY_TRAN.test(tran)
        ? supabase.rpc("pay_link_result", { p_token: token, p_tran_id: tran }).then((r) => toPayResult(r.data))
        : null,
    ]);
  const institutionLoad = getInstitution();
  let [info, result] = await load();
  // The student may have paid at EPS and closed the page before coming back.
  if (info?.unconfirmed && (await checkOpenPayments(token))) [info, result] = await load();
  const institution = await institutionLoad;

  return (
    <main className="flex min-h-screen justify-center p-4 sm:items-center">
      <div className="flex w-full max-w-md flex-col gap-4 rounded-2xl border border-line bg-card p-5 sm:p-6">
        <InstitutionHeader institution={institution} compact />
        <LanguageButton className="-mb-2 self-end rounded-lg border border-line px-2.5 py-1 text-[13px] font-semibold text-muted hover:text-accent" />
        <h1 className="text-xl font-bold">{say("Pay fees online", "অনলাইনে ফি জমা")}</h1>
        {result?.fromApp && typeof tran === "string" ? (
          // Paid from the MY ITTC app: back into the app, which then shows the result itself.
          <a href={appReturnUrl(tran)} className="inline-flex h-11 items-center justify-center rounded-xl bg-accent font-semibold text-white hover:bg-accent-dark">
            {say("Back to the MY ITTC app", "MY ITTC অ্যাপে ফিরে যান")}
          </a>
        ) : null}
        {result?.status === "paid" ? (
          <>
            <Notice tone="ok">
              <b>{say(`${taka(result.amount)} paid.`, `${taka(result.amount)} জমা হয়েছে।`)}</b>
              {say(`${result.charge > 0 ? ` (gateway charge ${taka(result.charge)} apart)` : ""} Receipt no. `, `${result.charge > 0 ? ` (গেটওয়ে চার্জ ${taka(result.charge)} আলাদা)` : ""} রসিদ নং `)}<span className="font-mono">{result.receipt_no}</span>
            </Notice>
            {result.verify_token ? (
              <Link href={`/verify/${result.verify_token}`} className="inline-flex h-11 items-center justify-center rounded-xl bg-accent font-semibold text-white hover:bg-accent-dark">
                {say("See the receipt", "রসিদ দেখুন")}
              </Link>
            ) : null}
          </>
        ) : result?.status === "started" ? (
          <Notice tone="warn">
            {say("The payment is not confirmed yet. If your money was taken, the receipt will be ready within a few minutes. ", "পেমেন্ট এখনো নিশ্চিত হয়নি। টাকা কেটে থাকলে কয়েক মিনিটের মধ্যে রসিদ হবে। ")}
            <Link href={`/pay/${token}?tran=${tran}`} className="underline">
              {say("Look again", "আবার দেখুন")}
            </Link>
            {say(". If not, tell the office.", "। না হলে অফিসে জানান।")}
          </Notice>
        ) : result ? (
          <Notice tone="bad">
            {say(`No money was taken: ${result.status === "cancelled" ? "You cancelled it." : "The payment did not go through."} You can try again.`, `টাকা কাটা হয়নি: ${result.status === "cancelled" ? "আপনি বাতিল করেছেন।" : "পেমেন্ট হয়নি।"} চাইলে আবার চেষ্টা করুন।`)}
          </Notice>
        ) : null}

        {!info ? (
          <Notice tone="bad">{say("This link does not work. The office may have given a new one. Please ask them for it.", "এই লিংক কাজ করে না। হয়তো অফিস নতুন লিংক দিয়েছে। অফিস থেকে লিংকটা আবার নিন।")}</Notice>
        ) : (
          <>
            <div className="text-[15px]">
              <span className="text-muted">{say("Student", "ছাত্র")}</span> <b>{info.student_name}</b> · <span className="font-mono text-sm">{info.student_code}</span>
            </div>
            {info.payable > 0 ? (
              <>
                <div>
                  <div className="text-sm text-muted">{say("To pay now", "এখন দেওয়ার মতো বাকি")}</div>
                  <div className="text-2xl font-bold">{taka(info.payable)}</div>
                </div>
                {result?.status === "paid" ? null : info.enabled ? (
                  <>
                    {info.test_mode ? <Notice tone="warn">{say("Test mode: no real money is taken.", "পরীক্ষামূলক মোড: আসল টাকা কাটবে না।")}</Notice> : null}
                    <PayForm token={token} info={info} />
                  </>
                ) : (
                  <Notice tone="warn">{say("Online payment is closed now. Please pay at the office.", "অনলাইনে টাকা দেওয়া এখন বন্ধ আছে। অফিসে টাকা দিন।")}</Notice>
                )}
              </>
            ) : (
              <Notice tone="ok">{say("Nothing is due now. Thank you.", "এখন কোনো বাকি নেই। ধন্যবাদ।")}</Notice>
            )}
          </>
        )}
        <p className="text-center text-[12px] text-muted">{say(`If something goes wrong, contact the office${institution.phone ? `: ${institution.phone}` : "."}`, `সমস্যা হলে অফিসে যোগাযোগ করুন${institution.phone ? `: ${institution.phone}` : "।"}`)}</p>
      </div>
    </main>
  );
}
