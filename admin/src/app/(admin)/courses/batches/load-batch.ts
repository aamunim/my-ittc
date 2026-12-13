import "server-only";
import { notFound } from "next/navigation";
import type { createClient } from "@/lib/supabase/server";

type Client = Awaited<ReturnType<typeof createClient>>;

// The batch with its course, or a 404.
export async function loadBatch(supabase: Client, id: string) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) notFound();
  const { data: b, error } = await supabase
    .from("batches")
    .select("id, name, course_id, courses(name)")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!b) notFound();
  return b;
}
