import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader, btn } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { CAN } from "@/lib/roles";
import { BulkPhotos } from "./bulk-photos";

export const metadata: Metadata = { title: "ছবি আপলোড" };

export default async function StudentPhotosPage() {
  await requireRole(CAN.editStudents);
  return (
    <>
      <PageHeader
        title="একসাথে অনেক ছবি"
        subtitle="ফাইলের নাম হবে Student ID, যেমন ITTC-27-0001.jpg"
        actions={
          <Link href="/students?photo=none" className={btn.secondary}>
            যাদের ছবি নেই
          </Link>
        }
      />
      <BulkPhotos />
    </>
  );
}
