import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader, btn } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { CAN } from "@/lib/roles";
import { say } from "@/lib/say";
import { BulkPhotos } from "./bulk-photos";

export function generateMetadata(): Metadata {
  return { title: say("Upload photos", "ছবি আপলোড") };
}

export default async function StudentPhotosPage() {
  await requireRole(CAN.editStudents);
  return (
    <>
      <PageHeader
        title={say("Many photos at once", "একসাথে অনেক ছবি")}
        subtitle={say("Name each file by the student ID, such as ITTC-27-0001.jpg", "ফাইলের নাম হবে Student ID, যেমন ITTC-27-0001.jpg")}
        actions={
          <Link href="/students?photo=none" className={btn.secondary}>
            {say("Who has no photo", "যাদের ছবি নেই")}
          </Link>
        }
      />
      <BulkPhotos />
    </>
  );
}
