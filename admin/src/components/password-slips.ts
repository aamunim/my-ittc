// Slips with the app's roll number and first password, printed from a window of their own (so
// nothing else on the page prints, and the passwords are in no page the panel keeps).

export type Slip = { code: string; name: string; password: string };

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function slipsHtml(slips: Slip[]): string {
  const cards = slips
    .map(
      (s) => `<div class="slip">
  <div class="app">MY ITTC অ্যাপ</div>
  <div class="name">${esc(s.name)}</div>
  <div class="row"><span>রোল নম্বর</span><b>${esc(s.code)}</b></div>
  <div class="row"><span>পাসওয়ার্ড</span><b class="pw">${esc(s.password)}</b></div>
  <div class="note">প্রথমবার লগইন করলে নিজের একটা নতুন পাসওয়ার্ড বানাতে হবে। এই স্লিপ কাউকে দেখাবেন না।</div>
</div>`,
    )
    .join("\n");
  return `<!DOCTYPE html><html lang="bn"><head><meta charset="utf-8"><title>অ্যাপ পাসওয়ার্ড স্লিপ</title>
<style>
@page { size: A4; margin: 10mm; }
body { font-family: "Noto Sans Bengali", "Hind Siliguri", sans-serif; margin: 0; color: #111; }
.grid { display: grid; grid-template-columns: 1fr 1fr; gap: 4mm; }
.slip { border: 1px dashed #777; border-radius: 3mm; padding: 4mm; break-inside: avoid; }
.app { font-size: 11px; color: #0f6b55; font-weight: 700; }
.name { font-size: 15px; font-weight: 700; margin: 1mm 0 2mm; }
.row { display: flex; justify-content: space-between; font-size: 13px; margin: 1mm 0; }
.pw { font-family: ui-monospace, monospace; font-size: 16px; letter-spacing: 1px; }
.note { font-size: 10.5px; color: #555; margin-top: 2mm; }
</style></head><body><div class="grid">${cards}</div></body></html>`;
}

// Opens the slips and the browser's print dialog. False when the browser blocked the window.
export function printSlips(slips: Slip[]): boolean {
  const w = window.open("", "_blank", "width=820,height=900");
  if (!w) return false;
  w.document.open();
  w.document.write(slipsHtml(slips));
  w.document.close();
  w.focus();
  setTimeout(() => w.print(), 300);
  return true;
}
