import { normalizeBdPhone } from "@/lib/phone";

// Turns what staff type into the search box into a PostgREST "or" filter on students.
// Characters that mean something in a filter (commas, brackets, quotes, *, \, :) are dropped,
// so the text can never add conditions of its own.
export function studentSearchFilter(raw: string | null | undefined): string | null {
  const text = (raw ?? "").replace(/[,()"'*\\:%]/g, " ").replace(/\s+/g, " ").trim().slice(0, 60);
  if (!text) return null;
  const phone = normalizeBdPhone(text);
  if (phone) return `phone.eq.${phone},guardian_phone.eq.${phone}`;
  const like = `*${text}*`;
  return `student_code.ilike.${like},full_name.ilike.${like}`;
}
