"use client";

import { useActionState } from "react";
import { SubmitButton } from "@/components/submit-button";
import { Badge, Card, Notice } from "@/components/ui";
import { type AttendanceStatus, DEVICE_STATE } from "@/lib/attendance";
import { say } from "@/lib/say";
import { type DeviceState, type PrincipalState, makeDeviceAddress, savePrincipal } from "./attendance-actions";

const INPUT = "rounded-lg border border-line bg-transparent px-3 py-2";

function Once({ rows }: { rows: [string, string][] }) {
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-warn-line bg-warn-soft/40 p-4">
      <p className="font-medium">{say("Copy this now. It is not shown again.", "এখনই টুকে নিন। এটা আর দেখানো হবে না।")}</p>
      <dl className="grid gap-x-4 gap-y-2 sm:grid-cols-[auto_minmax(0,1fr)]">
        {rows.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-muted">{k}</dt>
            <dd className="font-mono break-all select-all">{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

export function AttendanceSettings({ status, lastLogin, seen }: { status: AttendanceStatus; lastLogin: string | null; seen: string | null }) {
  const [principal, save] = useActionState<PrincipalState, FormData>(savePrincipal, undefined);
  const [device, make] = useActionState<DeviceState>(makeDeviceAddress, undefined);
  const v = status.viewer;
  const d = DEVICE_STATE[status.device.state];
  return (
    <>
      <p className="text-sm text-muted">
        {say("The face terminal's attendance of the staff. Only the principal sees it, in the MY ITTC app: not on this panel, and not even a super admin. Here you give the principal a sign-in and connect the device.", "ফেস টার্মিনালে স্টাফদের হাজিরা। এটা শুধু প্রিন্সিপাল দেখেন, MY ITTC অ্যাপে। এই প্যানেলে দেখা যায় না, সুপার অ্যাডমিনও দেখেন না। এখানে শুধু প্রিন্সিপালের লগইন দেওয়া আর ডিভাইস যুক্ত করা যায়।")}
      </p>
      <Card className="flex flex-col gap-4 p-5 text-sm">
        <h3 className="font-semibold">{say("The principal's sign-in", "প্রিন্সিপালের লগইন")}</h3>
        {v ? (
          <p>
            {v.name} ({v.email}). {v.must_change
              ? say("Has not changed the first password yet.", "প্রথম পাসওয়ার্ড এখনো বদলাননি।")
              : lastLogin
                ? say(`Last signed in on ${lastLogin}.`, `শেষ লগইন ${lastLogin}।`)
                : null}
          </p>
        ) : null}
        {principal?.password ? (
          <Once rows={[[say("Email", "ইমেইল"), principal.email ?? ""], [say("First password", "প্রথম পাসওয়ার্ড"), principal.password]]} />
        ) : (
          <form action={save} className="flex flex-col gap-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1">
                {say("Name", "নাম")}
                <input name="name" required maxLength={100} defaultValue={v?.name} autoComplete="off" className={INPUT} />
              </label>
              <label className="flex flex-col gap-1">
                {say("Email", "ইমেইল")}
                <input name="email" type="email" required maxLength={200} defaultValue={v?.email} autoComplete="off" className={INPUT} />
              </label>
            </div>
            <p className="text-muted">
              {v
                ? say("This gives a new password. The old one, and every phone signed in with it, stops at once.", "এতে নতুন পাসওয়ার্ড তৈরি হবে। আগের পাসওয়ার্ড ও তা দিয়ে লগইন করা সব ফোন সাথে সাথে বন্ধ হবে।")
                : say("No email is sent: hand the password over yourself. The principal chooses a new one on first sign-in.", "কোনো ইমেইল যাবে না, পাসওয়ার্ডটা নিজে দিয়ে দিন। প্রিন্সিপাল প্রথম লগইনে নতুন পাসওয়ার্ড বানাবেন।")}
            </p>
            {principal?.message ? <Notice tone="bad">{principal.message}</Notice> : null}
            <div>
              <SubmitButton>{v ? say("Give a new password", "নতুন পাসওয়ার্ড দিন") : say("Make the sign-in", "লগইন তৈরি করুন")}</SubmitButton>
            </div>
          </form>
        )}
      </Card>
      <Card className="flex flex-col gap-4 p-5 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold">{say("The device", "ডিভাইস")}</h3>
          {status.device_set ? <Badge tone={d.tone}>{d.label}</Badge> : null}
        </div>
        {seen ? <p className="text-muted">{say(`Last heard from on ${seen}.`, `শেষ খবর ${seen}।`)}</p> : null}
        {device?.address ? (
          <Once
            rows={[
              [say("Event alarm IP address / domain name", "Event Alarm IP Address/Domain Name"), device.address.host],
              ["URL", device.address.path],
              [say("Port", "Port"), device.address.port],
              [say("Protocol", "Protocol"), device.address.protocol],
            ]}
          />
        ) : null}
        <p>
          {say("On the device's web page open Network → HTTP Listening and fill in the four boxes with the address made here. Do not turn on sending pictures: they are not kept. The device needs the right date and time.", "ডিভাইসের ওয়েব পাতায় Network → HTTP Listening খুলে এখানে তৈরি করা ঠিকানা দিয়ে চারটা ঘর পূরণ করুন। ছবি পাঠানোর অপশন চালু করবেন না, ছবি রাখা হয় না। ডিভাইসের তারিখ ও সময় ঠিক থাকতে হবে।")}
        </p>
        {device?.message ? <Notice tone="bad">{device.message}</Notice> : null}
        <form action={make} className="flex flex-col gap-2">
          {status.device_set && !device?.address ? (
            <p className="text-muted">{say("A new address stops the old one at once: the device has to be given the new one.", "নতুন ঠিকানা তৈরি করলে আগেরটা সাথে সাথে বন্ধ হবে, ডিভাইসে নতুনটা বসাতে হবে।")}</p>
          ) : null}
          <div>
            <SubmitButton>{status.device_set ? say("Make a new address", "নতুন ঠিকানা তৈরি করুন") : say("Make the address", "ঠিকানা তৈরি করুন")}</SubmitButton>
          </div>
        </form>
      </Card>
    </>
  );
}
