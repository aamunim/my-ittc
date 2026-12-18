import type { Metadata } from "next";
import Link from "next/link";
import { Icon, type IconName } from "@/components/icons";
import { PageHeader } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { can } from "@/lib/roles";
import { ScanTester } from "./scan-tester";

export const metadata: Metadata = { title: "স্ক্যানার" };

const WHAT: { icon: IconName; title: string; text: string }[] = [
  {
    icon: "card",
    title: "আইডি কার্ডের QR",
    text: "স্টুডেন্টের নাম, ছবি, বাকি দেখায়। বাতিল, জাল বা অন্য প্রতিষ্ঠানের কার্ড হলে লাল সতর্কতা।",
  },
  { icon: "scan", title: "আইডি কার্ডের বারকোড", text: "Student ID দিয়ে স্টুডেন্ট খোলে। পুরনো কার্ডেও কাজ করে, তবে আসল-নকল বোঝা যায় না।" },
  { icon: "receipt", title: "রসিদের QR", text: "রসিদ আসল, বাতিল না জাল দেখায়। সেখান থেকে আবার প্রিন্ট, বাতিল বা ফেরতের অনুরোধ।" },
];

const SETUP = [
  "স্ক্যানারটি USB কীবোর্ড (HID) মোডে রাখুন। বেশিরভাগ স্ক্যানার কেনার সময় এভাবেই থাকে।",
  "প্রতিটা কোডের শেষে Enter (CR) যোগ করার সেটিং চালু রাখুন।",
  "QR আর Code128 দুটোই পড়ার সেটিং চালু রাখুন।",
  "কম্পিউটারের কীবোর্ড বাংলায় (Avro, Bijoy) থাকলেও চলবে; প্যানেল নিজেই ইংরেজি অক্ষর পড়ে নেয়।",
];

export default async function ScanPage() {
  const staff = await requireStaff();
  const canTake = can(staff.role, "takePayment");
  return (
    <>
      <PageHeader
        title="স্ক্যানার"
        subtitle="প্যানেলের যেকোনো পাতায় কার্ড বা রসিদ স্ক্যান করলেই খুলে যাবে, আগে কোথাও ক্লিক করতে হবে না।"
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
          <h2 className="text-[16px] font-semibold">স্ক্যানার ঠিকমতো সেট করুন</h2>
          <ol className="mt-2 flex flex-col gap-2 text-[14px]">
            {SETUP.map((s, i) => (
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
                <Icon name="receipt" className="size-5" /> রসিদের কাগজ মেলান
              </span>
              <span className="mt-1 block text-[13.5px] text-nav-ink">
                দিন শেষে অফিস কপিগুলো একে একে স্ক্যান করুন; কোন রসিদের কাগজ নেই, কোনটা বাড়তি, দেখে নিন।
              </span>
              <span className="mt-2 inline-block text-[13px] font-semibold text-[#f2a600] group-hover:underline">শুরু করুন →</span>
            </Link>
          ) : null}
          {can(staff.role, "idCards") ? (
            <Link href="/id-cards" className="rounded-[20px] border border-line bg-card p-5 hover:border-accent">
              <span className="flex items-center gap-2 text-[16px] font-semibold">
                <Icon name="card" className="size-5 text-accent" /> নিরাপদ QR সহ আইডি কার্ড
              </span>
              <span className="mt-1 block text-[13.5px] text-muted">
                কার্ড প্রিন্ট করলেই প্রতিটায় আলাদা QR বসে। কার্ড হারালে স্টুডেন্টের পাতা থেকে বাতিল করুন।
              </span>
            </Link>
          ) : null}
        </div>
      </section>
    </>
  );
}
