import { type ReceiptData, ReceiptView } from "@/components/receipt-view";
import { Thumb } from "@/components/thumb";
import type { Institution } from "@/lib/institution";
import type { Paper, ReceiptTemplate } from "@/lib/receipt-template";

// A made-up receipt for previews; no real student.
export const SAMPLE_RECEIPT: ReceiptData = {
  kind: "payment",
  receipt_no: "ITTC-2026-000143",
  received_at: "2026-12-16T10:30:00+06:00",
  student_name: "ছাত্রের নাম",
  student_code: "ST-0001",
  course: "কোর্সের নাম",
  batch: "ব্যাচ",
  rows: [
    { text: "কিস্তি ২ · টিউশন ফি", amount: 2500 },
    { text: "কিস্তি ২ · পরীক্ষার ফি", amount: 500 },
  ],
  amount: 3000,
  method: "নগদ",
  reference: null,
  note: null,
  balance: 2000,
  receiver: "গ্রহণকারীর নাম",
  external_receipt_no: null,
  cancelled: false,
  cancel_reason: null,
};

// The width the receipt is drawn at before it is shrunk, and how much it is shrunk.
const DRAW: Record<Paper, { width: number; scale: number }> = {
  a5: { width: 560, scale: 0.36 },
  a4: { width: 720, scale: 0.28 },
  a4l: { width: 1060, scale: 0.19 },
  thermal80: { width: 280, scale: 0.6 },
};

export function ReceiptThumb({ template, institution, qr }: { template: ReceiptTemplate; institution: Institution; qr: string | null }) {
  const d = DRAW[template.paper];
  return (
    <Thumb width={d.width} scale={d.scale}>
      <ReceiptView template={template} institution={institution} qr={qr} data={SAMPLE_RECEIPT} />
    </Thumb>
  );
}
