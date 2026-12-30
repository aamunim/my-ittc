import Link from "next/link";
import { say } from "@/lib/say";

export type ExamTab = "overview" | "sit" | "cards" | "hall" | "settings";

/** The parts of one exam. */
export function ExamTabs({ id, on, manage }: { id: string; on: ExamTab; manage: boolean }) {
  const tabs: [ExamTab, string, string][] = [
    ["overview", `/exams/${id}?tab=overview`, say("Overview", "সারাংশ")],
    ["sit", `/exams/${id}?tab=sit`, say("Who may sit", "কে বসতে পারবে")],
    ["cards", `/exams/${id}/cards`, say("Admit cards", "প্রবেশপত্র")],
    ["hall", `/exams/${id}/hall`, say("Hall sheet", "হলের হাজিরা")],
    ...(manage ? [["settings", `/exams/${id}?tab=settings`, say("Settings", "সেটিং")] as [ExamTab, string, string]] : []),
  ];
  return (
    <nav aria-label={say("Parts of the exam", "পরীক্ষার অংশ")} className="flex flex-wrap gap-2">
      {tabs.map(([key, href, label]) => (
        <Link key={key} href={href} aria-current={key === on ? "page" : undefined} className={`inline-flex h-11 items-center rounded-xl px-4 text-[15px] font-semibold ${key === on ? "bg-ink text-page" : "border border-line bg-card hover:border-accent"}`}>
          {label}
        </Link>
      ))}
    </nav>
  );
}
