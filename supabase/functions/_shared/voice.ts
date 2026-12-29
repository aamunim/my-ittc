// Speech written down word for word, by ElevenLabs' speech to text (app-api). The secret is
// ELEVENLABS_API_KEY (Supabase -> Edge Functions -> Secrets); without it the app says voice_off.
// Pure but for hear(). Tested in voice_test.ts.

// A word with the space after it, so that all t joined are the text; s, e: seconds.
export type Heard = { t: string; s: number; e: number; sure: boolean };
export type Speech = { seconds: number; heard: Heard[] };

export const VOICE_MOST = 4 * 1024 * 1024;
export const LONGEST = 300;

// An MP4 file (what the app records) begins with a box named ftyp.
export const isM4a = (b: Uint8Array) => b.length > 500 && b[4] === 0x66 && b[5] === 0x74 && b[6] === 0x79 && b[7] === 0x70;

// A recording's place in the bucket, as the database gives it.
export const isVoicePath = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f-]{36}\.m4a$/.test(v);

// Below this the word was more likely misheard than not, as the service itself judges it.
const UNSURE = Math.log(0.5);

const seconds = (v: unknown) => typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.round(v * 100) / 100 : null;

// The service's answer; null when it is not one. No words: nothing was said.
export function readSpeech(raw: unknown): Speech | null {
  const r = raw as { words?: unknown; audio_duration_secs?: unknown } | null;
  if (!r || !Array.isArray(r.words)) return null;
  const heard: Heard[] = [];
  let end = 0;
  for (const w of r.words as Record<string, unknown>[]) {
    if (!w || typeof w.text !== "string" || !w.text) continue;
    if (w.type === "spacing") {
      if (heard.length > 0) heard[heard.length - 1].t += w.text;
      continue;
    }
    if (w.type !== "word") continue;
    const s = seconds(w.start) ?? end;
    end = Math.max(s, seconds(w.end) ?? s);
    heard.push({ t: w.text, s, e: end, sure: typeof w.logprob !== "number" || w.logprob >= UNSURE });
  }
  // Some languages come without spacing entries.
  heard.forEach((h, i) => {
    if (i < heard.length - 1 && !/\s$/.test(h.t) && !/^[।,.?!;:]/.test(heard[i + 1].t) && !(r.words as { type?: unknown }[]).some((w) => w?.type === "spacing")) h.t += " ";
  });
  return { seconds: Math.min(9999, seconds(r.audio_duration_secs) ?? end), heard };
}

export const textOf = (heard: Heard[]) => heard.map((h) => h.t).join("").trim();

// Names the service should know; it refuses some signs, and more than five words.
export const nameTerms = (names: unknown): string[] =>
  (Array.isArray(names) ? names : []).filter((n): n is string => typeof n === "string" && n.length <= 50 && !/[<>{}[\]\\]/.test(n) && n.trim().split(/\s+/).length <= 5).slice(0, 100);

// Every word as it was said, "uh" too (no_verbatim is left off).
export function speechForm(bytes: Uint8Array<ArrayBuffer>, names: unknown, model: string): FormData {
  const form = new FormData();
  form.append("model_id", model);
  form.append("file", new Blob([bytes], { type: "audio/mp4" }), "voice.m4a");
  form.append("language_code", "ben");
  form.append("timestamps_granularity", "word");
  form.append("tag_audio_events", "false");
  form.append("diarize", "false");
  for (const name of nameTerms(names)) form.append("keyterms", name);
  return form;
}

export type HearError = "voice_off" | "voice_busy" | "unavailable";

export async function hear(bytes: Uint8Array<ArrayBuffer>, names: unknown, env = Deno.env): Promise<Speech | { error: HearError }> {
  const key = env.get("ELEVENLABS_API_KEY")?.trim();
  if (!key) return { error: "voice_off" };
  const base = env.get("ELEVENLABS_URL") ?? "https://api.elevenlabs.io";
  try {
    const res = await fetch(`${base}/v1/speech-to-text`, {
      method: "POST", headers: { "xi-api-key": key }, body: speechForm(bytes, names, env.get("ELEVENLABS_MODEL") ?? "scribe_v2"), signal: AbortSignal.timeout(110_000),
    });
    const raw = await res.json().catch(() => null);
    if (!res.ok) {
      // Their own words on what is wrong (a wrong key, no money left); never the key or what was said.
      const detail = (raw as { detail?: { status?: unknown } } | null)?.detail?.status;
      console.error("speech", res.status, typeof detail === "string" ? detail.slice(0, 80) : "");
      return { error: res.status === 401 || res.status === 402 || res.status === 403 ? "voice_off" : res.status === 429 ? "voice_busy" : "unavailable" };
    }
    return readSpeech(raw) ?? { error: "unavailable" };
  } catch (err) {
    console.error("speech", err instanceof Error ? err.name : "error");
    return { error: "unavailable" };
  }
}
