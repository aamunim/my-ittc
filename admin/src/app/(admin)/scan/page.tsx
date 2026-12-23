import type { Metadata } from "next";
import Link from "next/link";
import { Icon, type IconName } from "@/components/icons";
import { PageHeader } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { can } from "@/lib/roles";
import { say } from "@/lib/say";
import { ScanTester } from "./scan-tester";

export function generateMetadata(): Metadata {
  return { title: say("Scanner", "স্ক্যানার") };
}

const WHAT: { icon: IconName; title: string; text: string }[] = [
  {
    icon: "card",
    get title() {
    return say("QR of an ID card", "আইডি কার্ডের QR");
  },
    get text() {
    return say("Shows the student's name, photo and dues. A red warning for a cancelled or forged card, or one of another college.", "স্টুডেন্টের নাম, ছবি, বাকি দেখায়। বাতিল, জাল বা অন্য প্রতিষ্ঠানের কার্ড হলে লাল সতর্কতা।");
  },
  },
  { icon: "scan", get title() {
    return say("Barcode of an ID card", "আইডি কার্ডের বারকোড");
  }, get text() {
    return say("Opens the student by the student ID. It works on old cards too, but cannot tell a forged one.", "Student ID দিয়ে স্টুডেন্ট খোলে। পুরনো কার্ডেও কাজ করে, তবে আসল-নকল বোঝা যায় না।");
  } },
  { icon: "receipt", get title() {
    return say("QR of a receipt", "রসিদের QR");
  }, get text() {
    return say("Shows whether a receipt is genuine, cancelled or forged. From there you can print it again, or ask to cancel or refund it.", "রসিদ আসল, বাতিল না জাল দেখায়। সেখান থেকে আবার প্রিন্ট, বাতিল বা ফেরতের অনুরোধ।");
  } },
];

const setupSteps = () => [
  say("Set the scanner to USB keyboard (HID) mode. Most scanners come this way.", "স্ক্যানারটি USB কীবোর্ড (HID) মোডে রাখুন। বেশিরভাগ স্ক্যানার কেনার সময় এভাবেই থাকে।"),
  say("Turn on the setting that adds Enter (CR) after each code.", "প্রতিটা কোডের শেষে Enter (CR) যোগ করার সেটিং চালু রাখুন।"),
  say("Turn on reading of both QR and Code128.", "QR আর Code128 দুটোই পড়ার সেটিং চালু রাখুন।"),
  say("It works even if the computer's keyboard is in Bangla (Avro, Bijoy); the panel reads the English letters by itself.", "কম্পিউটারের কীবোর্ড বাংলায় (Avro, Bijoy) থাকলেও চলবে; প্যানেল নিজেই ইংরেজি অক্ষর পড়ে নেয়।"),
];

export default async function ScanPage() {
  const staff = await requireStaff();
  const canTake = can(staff.role, "takePayment");
  return (
    <>
      <PageHeader
        title={say("Scanner", "স্ক্যানার")}
        subtitle={say("Scan a card or receipt on any page of the panel and it opens; no need to click anywhere first.", "প্যানেলের যেকোনো পাতায় কার্ড বা রসিদ স্ক্যান করলেই খুলে যাবে, আগে কোথাও ক্লিক করতে হবে না।")}
      />
      <ScanTester canTake={canTake} />

      <section className="grid gap-3 md:grid-cols-3">
        {WHAT.map((w) => (
          <div key={w.title} className="rounded-[20px] border border-line bg-card p-4">
            <span className="grid size-10 place-items-center rounded-xl bg-accent-soft text-accent">
              <Icon name={w.icon} className="size-5" />
            </span>
            <h2 className="mt-2.5 text-[15.5px] font-semibold">{w.title}</h2>
            <p className="mt-0.5 text-[13.5px] text-muted">{w.text}</p>
          </div>
        ))}
      </section>

      <section className="grid gap-3 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <div className="rounded-[20px] border border-line bg-card p-5">
          <h2 className="text-[16px] font-semibold">{say("Set up the scanner", "স্ক্যানার ঠিকমতো সেট করুন")}</h2>
          <ol className="mt-2 flex flex-col gap-2 text-[14px]">
            {setupSteps().map((s, i) => (
              <li key={s} className="flex gap-2.5">
                <span className="grid size-6 shrink-0 place-items-center rounded-full bg-page text-[12px] font-bold text-accent">
                  {i + 1}
                </span>
                <span>{s}</span>
              </li>
            ))}
          </ol>
        </div>
        <div className="flex flex-col gap-3">
          {canTake ? (
            <Link href="/counter/papers" className="group rounded-[20px] bg-linear-160 from-nav to-[#312e81] p-5 text-white">
              <span className="flex items-center gap-2 text-[16px] font-semibold">
                <Icon name="receipt" className="size-5" />{say(" Match receipt papers", " রসিদের কাগজ মেলান")}
              </span>
              <span className="mt-1 block text-[13.5px] text-nav-ink">
                {say("At the day's end, scan the office copies one by one to see which papers are missing and which are extra.", "দিন শেষে অফিস কপিগুলো একে একে স্ক্যান করুন; কোন রসিদের কাগজ নেই, কোনটা বাড়তি, দেখে নিন।")}
              </span>
              <span className="mt-2 inline-block text-[13px] font-semibold text-[#f2a600] group-hover:underline">{say("Start →", "শুরু করুন →")}</span>
            </Link>
          ) : null}
          {can(staff.role, "idCards") ? (
            <Link href="/id-cards" className="rounded-[20px] border border-line bg-card p-5 hover:border-accent">
              <span className="flex items-center gap-2 text-[16px] font-semibold">
                <Icon name="card" className="size-5 text-accent" />{say(" ID cards with a secure QR", " নিরাপদ QR সহ আইডি কার্ড")}
              </span>
              <span className="mt-1 block text-[13.5px] text-muted">
                {say("Each card gets its own QR when printed. If a card is lost, cancel it on the student's page.", "কার্ড প্রিন্ট করলেই প্রতিটায় আলাদা QR বসে। কার্ড হারালে স্টুডেন্টের পাতা থেকে বাতিল করুন।")}
              </span>
            </Link>
          ) : null}
        </div>
      </section>
    </>
  );
}
