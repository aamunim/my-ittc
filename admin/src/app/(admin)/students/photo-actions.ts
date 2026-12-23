"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth";
import { PHOTO_BUCKET, PHOTO_MAX_BYTES, isJpeg } from "@/lib/photo";
import { CAN } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";
import { say } from "@/lib/say";

export type PhotoResult = { ok: true } | { ok: false; message: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Store a cropped photo (a JPEG from the browser) and make it the student's photo. */
export async function uploadStudentPhoto(formData: FormData): Promise<PhotoResult> {
  await requireRole(CAN.editStudents);
  const studentId = String(formData.get("student_id") ?? "");
  const file = formData.get("photo");
  if (!UUID.test(studentId)) return { ok: false, message: say("The student was not found.", "স্টুডেন্ট পাওয়া যায়নি।") };
  if (!(file instanceof Blob) || file.size === 0) return { ok: false, message: say("The photo was not found.", "ছবি পাওয়া যায়নি।") };
  if (file.size > PHOTO_MAX_BYTES) return { ok: false, message: say("The photo is too large.", "ছবি খুব বড়।") };
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!isJpeg(bytes)) return { ok: false, message: say("The photo could not be read.", "ছবিটা পড়া গেল না।") };

  const supabase = await createClient();
  const { data: s, error: readError } = await supabase
    .from("students")
    .select("photo_path")
    .eq("id", studentId)
    .maybeSingle();
  if (readError || !s) return { ok: false, message: say("The student was not found.", "স্টুডেন্ট পাওয়া যায়নি।") };

  const path = `${studentId.toLowerCase()}/${randomUUID()}.jpg`;
  const bucket = supabase.storage.from(PHOTO_BUCKET);
  const { error: upError } = await bucket.upload(path, bytes, { contentType: "image/jpeg", upsert: false });
  if (upError) return { ok: false, message: say("The photo could not be saved. Please try again.", "ছবি রাখা গেল না। আবার চেষ্টা করুন।") };

  const { error: saveError } = await supabase.from("students").update({ photo_path: path }).eq("id", studentId);
  if (saveError) {
    await bucket.remove([path]);
    return { ok: false, message: say("The photo could not be saved. Please try again.", "ছবি রাখা গেল না। আবার চেষ্টা করুন।") };
  }
  // The old file is no longer used. If removing it fails it is only an orphan, not an error.
  if (s.photo_path) await bucket.remove([s.photo_path]);
  revalidatePath(`/students/${studentId}`);
  return { ok: true };
}

export async function removeStudentPhoto(studentId: string): Promise<PhotoResult> {
  await requireRole(CAN.editStudents);
  if (!UUID.test(studentId)) return { ok: false, message: say("The student was not found.", "স্টুডেন্ট পাওয়া যায়নি।") };
  const supabase = await createClient();
  const { data: s } = await supabase.from("students").select("photo_path").eq("id", studentId).maybeSingle();
  if (!s) return { ok: false, message: say("The student was not found.", "স্টুডেন্ট পাওয়া যায়নি।") };
  if (!s.photo_path) return { ok: true };
  const { error } = await supabase.from("students").update({ photo_path: null }).eq("id", studentId);
  if (error) return { ok: false, message: say("The photo could not be removed.", "ছবি সরানো গেল না।") };
  await supabase.storage.from(PHOTO_BUCKET).remove([s.photo_path]);
  revalidatePath(`/students/${studentId}`);
  return { ok: true };
}

export type CodeMatch = { code: string; id: string; name: string; hasPhoto: boolean };

/** For the bulk upload: which file names are student IDs. Codes match whatever their case. */
export async function matchStudentCodes(codes: string[]): Promise<CodeMatch[]> {
  await requireRole(CAN.editStudents);
  const typedCodes = codes.map((c) => c.trim()).filter((c) => /^[A-Za-z0-9][A-Za-z0-9._/-]{0,39}$/.test(c)).slice(0, 2000);
  const wanted = [...new Set(typedCodes.map((c) => c.toUpperCase()))];
  if (wanted.length === 0) return [];
  const supabase = await createClient();
  const out: CodeMatch[] = [];
  // Codes are stored as typed (new ones in capitals): ask for the name as written, in capitals
  // and in small letters, in pieces so a long folder does not make a huge URL.
  const asTyped = new Map<string, string[]>();
  for (const c of typedCodes) asTyped.set(c.toUpperCase(), [...(asTyped.get(c.toUpperCase()) ?? []), c]);
  for (let i = 0; i < wanted.length; i += 100) {
    const piece = wanted.slice(i, i + 100);
    const variants = [...new Set(piece.flatMap((c) => [c, c.toLowerCase(), ...(asTyped.get(c) ?? [])]))];
    const { data, error } = await supabase
      .from("students")
      .select("id, student_code, full_name, photo_path")
      .in("student_code", variants);
    if (error) throw new Error(error.message);
    for (const s of data ?? []) {
      out.push({ code: s.student_code.toUpperCase(), id: s.id, name: s.full_name, hasPhoto: Boolean(s.photo_path) });
    }
  }
  return out;
}
