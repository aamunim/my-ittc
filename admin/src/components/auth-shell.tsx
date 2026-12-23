import type { ReactNode } from "react";
import { LanguageButton } from "@/components/language-button";
import { greeting, today } from "@/lib/greeting";
import { getInstitution } from "@/lib/institution-load";
import { say } from "@/lib/say";

const QUIET = "rounded-lg border border-line px-2.5 py-1 text-[13px] font-semibold text-muted hover:text-accent";

// The public receipt and ID card checks: a plain card, no sign-in look.
export function PlainShell({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl border border-line bg-card p-6 sm:p-8">
        <div className="relative mb-6">
          <LanguageButton className={`absolute top-0 right-0 ${QUIET}`} />
          <div className="text-lg font-bold">
            MY ITTC <span className="text-xs font-medium text-muted">{say("Admin", "অ্যাডমিন")}</span>
          </div>
          <h1 className="mt-2 text-2xl font-bold">{title}</h1>
        </div>
        {children}
      </div>
    </main>
  );
}

// A few rising sparks on the brand side: positions fixed so the page renders the same every time.
const SPARKS = [
  { left: "18%", top: "82%", delay: "0s" },
  { left: "32%", top: "92%", delay: "2s" },
  { left: "52%", top: "90%", delay: "5s" },
  { left: "70%", top: "86%", delay: "4s" },
  { left: "84%", top: "95%", delay: "1s" },
  { left: "8%", top: "70%", delay: "3s" },
];

// The sign-in pages (login, 2FA, lock, password, no access): the institute's logo and name on an
// animated brand side, the form on a glass card. Animations are CSS only and stop for people who
// ask their computer for less motion.
export async function AuthShell({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  const institution = await getInstitution();
  const now = new Date();
  return (
    <main className="auth-page grid min-h-screen lg:grid-cols-[1.15fr_1fr]">
      <section className="auth-brand relative flex flex-col items-center justify-center overflow-hidden px-6 pt-12 pb-16 text-center text-white lg:p-12">
        <div aria-hidden className="auth-blob auth-blob-1" />
        <div aria-hidden className="auth-blob auth-blob-2" />
        <div aria-hidden className="auth-blob auth-blob-3" />
        <div aria-hidden className="auth-grid" />
        {SPARKS.map((s) => (
          <span key={s.left} aria-hidden className="auth-spark" style={{ left: s.left, top: s.top, animationDelay: s.delay }} />
        ))}
        <div className="relative z-10">
          <div className="auth-logo mx-auto mb-5 grid size-24 place-items-center lg:mb-7 lg:size-32">
            {institution.logo ? (
              // A data: URL from the settings page; next/image adds nothing for it.
              // eslint-disable-next-line @next/next/no-img-element
              <img src={institution.logo} alt="" className="relative z-10 max-h-[72%] max-w-[72%] object-contain" />
            ) : (
              <span className="relative z-10 text-2xl font-black tracking-wide text-[#4f46e5] lg:text-3xl">ITTC</span>
            )}
          </div>
          <h2 className="auth-up text-2xl leading-snug font-bold [animation-delay:.25s] lg:text-[30px]">{say(institution.name_en ?? institution.name_bn, institution.name_bn)}</h2>
          {institution.name_en ? (
            <p className="auth-up mt-1.5 text-xs tracking-[.18em] uppercase opacity-75 [animation-delay:.4s] lg:text-[15px]">
              {say(institution.name_bn, institution.name_en)}
            </p>
          ) : null}
          <div className="auth-up mt-6 inline-flex items-center gap-2.5 [animation-delay:.6s] lg:mt-8" aria-label="MY ITTC">
            <span className="rounded-lg border-2 border-white/85 px-2 py-0.5 text-lg font-extrabold tracking-wider">MY</span>
            <span className="auth-wordmark text-4xl font-black tracking-wide lg:text-5xl">ITTC</span>
          </div>
          <p className="auth-up mt-2.5 text-xs tracking-[.3em] opacity-70 [animation-delay:.75s]">ADMIN PANEL</p>
        </div>
        <p className="auth-up absolute bottom-6 left-8 z-10 hidden text-left text-sm opacity-90 [animation-delay:.95s] lg:block">
          <b className="block text-xl">{greeting(now)}</b>
          {today(now)}
        </p>
      </section>
      <section className="auth-side relative flex items-start justify-center overflow-hidden px-4 py-8 lg:items-center">
        <div className="auth-card relative w-full max-w-[420px] rounded-3xl p-7 sm:p-9">
          <LanguageButton className={`float-right ml-3 ${QUIET}`} />
          <h1 className="text-[26px] font-bold">{title}</h1>
          {subtitle ? <p className="mt-1.5 text-muted">{subtitle}</p> : null}
          <div className="mt-6">{children}</div>
          <p className="mt-6 text-center text-xs text-muted">{say("🔒 Protected by 2FA · approved staff only", "🔒 2FA সুরক্ষিত · শুধু অনুমোদিত স্টাফ")}</p>
        </div>
      </section>
    </main>
  );
}
