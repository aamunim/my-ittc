// Slips with the app's roll number and first password, printed from a window of their own (so
// nothing else on the page prints, and the passwords are in no page the panel keeps).

import { whatsappLink } from "@/lib/student-list";

export type Slip = { code: string; name: string; password: string };

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

// Where the app is downloaded: an http(s) address, or null.
export function appLink(value: string | null | undefined): string | null {
  const v = (value ?? "").trim();
  if (!v || v.length > 500) return null;
  try {
    const u = new URL(v);
    return u.protocol === "https:" || u.protocol === "http:" ? u.href : null;
  } catch {
    return null;
  }
}

// The address is kept in this browser only, for the next slip or message.
const LINK_KEY = "ittc-app-link";
export function savedAppLink(): string {
  try {
    return localStorage.getItem(LINK_KEY) ?? "";
  } catch {
    return "";
  }
}
export function saveAppLink(value: string) {
  try {
    localStorage.setItem(LINK_KEY, value.trim());
  } catch {
    // Private window: asked again next time.
  }
}

// WhatsApp with the message already written to this student's number; null without a good mobile number.
export function slipWhatsApp(slip: Slip, phone: string | null, link: string | null): string | null {
  const to = whatsappLink(phone);
  if (!to) return null;
  const text = [
    `${slip.name}, আপনার MY ITTC অ্যাপের লগইন:`,
    "",
    `রোল নম্বর: ${slip.code}`,
    `পাসওয়ার্ড: ${slip.password}`,
    ...(link ? ["", `অ্যাপ নামান: ${link}`] : []),
    "",
    "প্রথমবার লগইন করলে নিজের একটা নতুন পাসওয়ার্ড বানাতে হবে। এই মেসেজ কাউকে পাঠাবেন না।",
    "আইডিয়াল টিচার্স ট্রেনিং কলেজ",
  ].join("\n");
  return `${to}?text=${encodeURIComponent(text)}`;
}

const page = (title: string, style: string, body: string) => `<!DOCTYPE html><html lang="bn"><head><meta charset="utf-8"><title>${title}</title>
<style>
@page { size: A4; margin: 10mm; }
body { font-family: "Noto Sans Bengali", "Hind Siliguri", sans-serif; margin: 0; color: #111; }
${style}
</style></head><body>${body}</body></html>`;

// qr: the download address as an SVG picture, or null when no address is given.
export function slipsHtml(slips: Slip[], qr: string | null = null): string {
  const steps = [
    qr ? "QR স্ক্যান করে অ্যাপ নামান।" : "MY ITTC অ্যাপ নামান।",
    "রোল নম্বর আর এই পাসওয়ার্ড দিয়ে ঢুকুন।",
    "নিজের একটা নতুন পাসওয়ার্ড বানান।",
  ];
  const cards = slips
    .map(
      (s) => `<div class="slip">
  <div class="top"><div class="who"><div class="app">MY ITTC অ্যাপ</div>
  <div class="name">${esc(s.name)}</div>
  <div class="row"><span>রোল নম্বর</span><b>${esc(s.code)}</b></div>
  <div class="row"><span>পাসওয়ার্ড</span><b class="pw">${esc(s.password)}</b></div></div>${qr ? `<div class="qr">${qr}</div>` : ""}</div>
  <ol>${steps.map((x) => `<li>${x}</li>`).join("")}</ol>
  <div class="note">এই স্লিপ কাউকে দেখাবেন না।</div>
</div>`,
    )
    .join("\n");
  return page(
    "অ্যাপ পাসওয়ার্ড স্লিপ",
    `.grid { display: grid; grid-template-columns: 1fr 1fr; gap: 4mm; }
.slip { border: 1px dashed #777; border-radius: 3mm; padding: 3.5mm; break-inside: avoid; }
.top { display: flex; gap: 3mm; }
.who { flex: 1; min-width: 0; }
.qr svg { display: block; width: 23mm; height: 23mm; }
.app { font-size: 11px; color: #0f6b55; font-weight: 700; }
.name { font-size: 14px; font-weight: 700; margin: 0.5mm 0 1.5mm; overflow-wrap: anywhere; }
.row { display: flex; justify-content: space-between; align-items: baseline; gap: 2mm; font-size: 12.5px; margin: 0.8mm 0; }
.pw { font-family: ui-monospace, monospace; font-size: 15px; letter-spacing: 0.5px; white-space: nowrap; }
ol { margin: 1.5mm 0 0; padding-left: 5mm; font-size: 11px; line-height: 1.45; }
.note { font-size: 10.5px; color: #555; margin-top: 1mm; }`,
    `<div class="grid">${cards}</div>`,
  );
}

// The list to sign on taking the slip. No passwords on it.
export function signListHtml(title: string, rows: { code: string; name: string }[]): string {
  const bn = (n: number) => n.toLocaleString("bn-BD", { useGrouping: false });
  return page(
    "স্লিপ বুঝে পাওয়ার তালিকা",
    `h1 { font-size: 16px; margin: 0 0 3mm; }
table { width: calc(100% - 1px); border-collapse: collapse; font-size: 12.5px; }
thead { display: table-header-group; }
tr { break-inside: avoid; }
th, td { border: 1px solid #888; padding: 1.6mm 2mm; text-align: left; }
th:first-child, td:first-child { width: 9mm; text-align: center; }
.code { width: 24mm; } .sign { width: 52mm; } .date { width: 24mm; }`,
    `<h1>${esc(title)} · অ্যাপের পাসওয়ার্ড স্লিপ বুঝে পেলাম</h1>
<table><thead><tr><th>নং</th><th class="code">রোল</th><th>নাম</th><th class="sign">সই</th><th class="date">তারিখ</th></tr></thead>
<tbody>${rows.map((r, i) => `<tr><td>${bn(i + 1)}</td><td>${esc(r.code)}</td><td>${esc(r.name)}</td><td></td><td></td></tr>`).join("")}</tbody></table>`,
  );
}

// Opens a page and the browser's print dialog. False when the browser blocked the window.
function printPage(html: string): boolean {
  const w = window.open("", "_blank", "width=820,height=900");
  if (!w) return false;
  w.document.open();
  w.document.write(html);
  w.document.close();
  w.focus();
  setTimeout(() => w.print(), 300);
  return true;
}

export const printSlips = (slips: Slip[], qr: string | null = null) => printPage(slipsHtml(slips, qr));
export const printSignList = (title: string, rows: { code: string; name: string }[]) => printPage(signListHtml(title, rows));

export async function linkQr(link: string | null): Promise<string | null> {
  if (!link) return null;
  const { default: QRCode } = await import("qrcode");
  return QRCode.toString(link, { type: "svg", margin: 1, errorCorrectionLevel: "M" });
}
