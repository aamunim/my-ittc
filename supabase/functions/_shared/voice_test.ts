import { assertEquals } from "jsr:@std/assert@1";
import { hear, isM4a, isVoicePath, nameTerms, readSpeech, speechForm, type Speech, textOf } from "./voice.ts";

const word = (text: string, start: number, end: number, logprob = 0) => ({ text, start, end, logprob, type: "word" });
const space = { text: " ", type: "spacing", logprob: 0 };

Deno.test("each word keeps its time, and one not heard clearly is marked", () => {
  const got = readSpeech({ audio_duration_secs: 2.34, words: [word("তাকগুলো", 0.1, 0.5), space, word("গুছিয়ে", 0.6, 1, -1.2), space, { text: "(laughter)", type: "audio_event", logprob: 0 }, word("ফেলবেন।", 1.1, 1.9)] })!;
  assertEquals(textOf(got.heard), "তাকগুলো গুছিয়ে ফেলবেন।");
  assertEquals(got.heard.map((h) => h.sure), [true, false, true]);
  assertEquals([got.heard[1].s, got.heard[1].e, got.seconds], [0.6, 1, 2.34]);
});

Deno.test("words without spacing entries get their spaces, and none before a full stop", () => {
  const got = readSpeech({ words: [word("এক", 0, 1), word("দুই", 1, 2), word("।", 2, 2)] })!;
  assertEquals(textOf(got.heard), "এক দুই।");
  assertEquals(got.seconds, 2);
});

Deno.test("silence is no error, and a wrong answer is", () => {
  assertEquals(readSpeech({ words: [] }), { seconds: 0, heard: [] });
  assertEquals(readSpeech({ detail: "x" }), null);
  assertEquals(readSpeech(null), null);
});

Deno.test("what is sent: every word as said, in Bangla, with the names", () => {
  const form = speechForm(new Uint8Array(3), ["নমুনা নাম", "a {b}", "এক দুই তিন চার পাঁচ ছয়", 4], "scribe_v2");
  assertEquals(form.getAll("keyterms"), ["নমুনা নাম"]);
  assertEquals([form.get("model_id"), form.get("language_code"), form.get("no_verbatim")], ["scribe_v2", "ben", null]);
  assertEquals(nameTerms(null), []);
});

Deno.test("only a recording of the app, at a place the database gave", () => {
  const file = new Uint8Array(600);
  assertEquals(isM4a(file), false);
  file.set([0x66, 0x74, 0x79, 0x70], 4);
  assertEquals(isM4a(file), true);
  assertEquals(isVoicePath("00000000-0000-0000-0000-000000000001.m4a"), true);
  assertEquals(isVoicePath("../x.m4a"), false);
});

Deno.test("the service's own errors, by what the app can say of them", async () => {
  const env = (url: string, key = "k") => ({ get: (n: string) => n === "ELEVENLABS_API_KEY" ? key : n === "ELEVENLABS_URL" ? url : undefined }) as typeof Deno.env;
  assertEquals(await hear(new Uint8Array(1), [], env("", "")), { error: "voice_off" });
  let status = 200;
  const server = Deno.serve({ port: 0, onListen: () => {} }, async (req) => {
    assertEquals(req.headers.get("xi-api-key"), "k");
    await req.formData();
    return Response.json(status === 200 ? { words: [word("হ্যাঁ", 0, 1)] } : { detail: { status: "quota_exceeded" } }, { status });
  });
  const url = `http://127.0.0.1:${server.addr.port}`;
  assertEquals(textOf((await hear(new Uint8Array(1), [], env(url)) as Speech).heard), "হ্যাঁ");
  for (const [s, error] of [[401, "voice_off"], [429, "voice_busy"], [500, "unavailable"]] as const) {
    status = s;
    assertEquals(await hear(new Uint8Array(1), [], env(url)), { error });
  }
  await server.shutdown();
});
