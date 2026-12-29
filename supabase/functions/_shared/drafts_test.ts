import { assertEquals, assertStringIncludes } from "jsr:@std/assert@1";
import { askAi } from "./ai.ts";
import { dayAfter, readDrafts, type Said, tasksAsk, TASKS_SCHEMA } from "./drafts.ts";

const said: Said = {
  text: "তাকগুলো বৃহস্পতিবারের মধ্যে গুছিয়ে ফেলবেন। এটা করবেন নমুনা এক।", now: "2026-12-29T11:35",
  people: [{ id: "a", name: "নমুনা এক", post: "Library" }, { id: "b", name: "নমুনা দুই", post: "" }], off: [{ day: "2027-01-01", title: "Weekly holiday" }],
};
const task = { title: "তাক গোছানো", people: [1], who: "", due: "2026-12-31", at: "", photo: false, weekly: false, things: [], said: "তাকগুলো বৃহস্পতিবারের মধ্যে গুছিয়ে ফেলবেন।" };

Deno.test("what is asked: the staff by number, the days by name, no ids", () => {
  const ask = tasksAsk(said);
  for (const line of ["1. নমুনা এক, Library", "2. নমুনা দুই\n", "It is 11:35 now.", "2026-12-29 Tuesday মঙ্গলবার (today)", "2026-12-31 Thursday বৃহস্পতিবার", "2027-01-01 Friday শুক্রবার closed: Weekly holiday"]) assertStringIncludes(ask, line);
  assertEquals(dayAfter("2026-12-31", 1), "2027-01-01");
});

Deno.test("a task as proposed", () => {
  assertEquals(readDrafts({ tasks: [task], rest: [] }, said), { tasks: [{ ...task, people: ["a"] }], rest: [] });
});

Deno.test("what cannot be is left for the principal, not guessed", () => {
  const got = readDrafts({ tasks: [
    { ...task, people: [7, 0, -1, "x"], who: "লাইব্রেরিয়ান", due: "2026-12-28", at: "25:00", said: "এ কথা বলা হয়নি" },
    { ...task, due: "2026-02-31", at: "12:00", people: [2, 2, 1], who: "x", things: ["তাক গোছানো"], photo: "yes" },
    { ...task, title: "  " },
  ], rest: ["এটা করবেন নমুনা এক।", "বানানো কথা"] }, said)!;
  assertEquals(got.tasks.map((t) => [t.people, t.who, t.due, t.at, t.said === "", t.things, t.photo]), [[[], "লাইব্রেরিয়ান", "", "", true, [], false], [["b", "a"], "", "", "12:00", false, [], false]]);
  assertEquals(got.rest, ["এটা করবেন নমুনা এক।"]);
  assertEquals(readDrafts({ x: 1 }, said), null);
  assertEquals(readDrafts(null, said), null);
});

Deno.test("The model is asked by the official client, and its errors are told apart", async () => {
  Deno.env.delete("ANTHROPIC_API_KEY");
  assertEquals(await askAi("s", "c", TASKS_SCHEMA), { error: "ai_off" });
  let status = 200, stop = "end_turn", body: Record<string, unknown> = {};
  const server = Deno.serve({ port: 0, onListen: () => {} }, async (req) => {
    body = await req.json();
    if (status !== 200) return Response.json({ type: "error", error: { type: "x", message: "x" } }, { status, headers: { "x-should-retry": "false" } });
    return Response.json({ id: "m", type: "message", role: "assistant", model: "m", stop_reason: stop, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 }, content: [{ type: "thinking", thinking: "", signature: "x" }, { type: "text", text: '{"tasks":[]}' }] });
  });
  Deno.env.set("ANTHROPIC_API_KEY", "k");
  assertEquals(await askAi("s", "c", TASKS_SCHEMA), { error: "ai_off" });
  Deno.env.set("ANTHROPIC_MODEL", "some-model");
  Deno.env.set("ANTHROPIC_BASE_URL", `http://127.0.0.1:${server.addr.port}`);
  try {
    assertEquals(await askAi("s", "c", TASKS_SCHEMA), { data: { tasks: [] } });
    assertEquals((body.output_config as { format: { type: string } }).format.type, "json_schema");
    stop = "refusal";
    assertEquals(await askAi("s", "c", TASKS_SCHEMA), { error: "ai_failed" });
    for (const [s, error] of [[401, "ai_off"], [404, "ai_off"], [429, "ai_busy"], [529, "ai_busy"], [400, "ai_failed"]] as const) {
      status = s;
      assertEquals(await askAi("s", "c", TASKS_SCHEMA), { error });
    }
  } finally {
    Deno.env.delete("ANTHROPIC_API_KEY");
    Deno.env.delete("ANTHROPIC_MODEL");
    Deno.env.delete("ANTHROPIC_BASE_URL");
    await server.shutdown();
  }
});
