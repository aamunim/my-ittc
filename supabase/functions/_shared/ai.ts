// The language model, for what the principal says (app-api). Two secrets in Supabase -> Edge Functions ->
// Secrets: ANTHROPIC_API_KEY and ANTHROPIC_MODEL (which one is asked). Without them the app says ai_off.
// The client is loaded when it is first needed, so that nothing else of the API waits for it.

export type AiError = "ai_off" | "ai_busy" | "ai_failed";

// The answer as JSON of the given schema. What comes back is still to be checked by the caller.
export async function askAi(system: string, content: string, schema: Record<string, unknown>, maxTokens = 16000): Promise<{ data: unknown } | { error: AiError }> {
  const apiKey = Deno.env.get("ANTHROPIC_API_KEY")?.trim();
  const model = Deno.env.get("ANTHROPIC_MODEL")?.trim();
  if (!apiKey || !model) return { error: "ai_off" };
  const { default: Anthropic } = await import("npm:@anthropic-ai/sdk@1.25.0");
  const client = new Anthropic({ apiKey, timeout: 60_000, maxRetries: 1 });
  try {
    const res = await client.messages.create({
      model,
      max_tokens: maxTokens,
      system,
      messages: [{ role: "user", content }],
      output_config: { effort: "medium", format: { type: "json_schema", schema } },
    });
    if (res.stop_reason !== "end_turn") {
      console.error("ai stopped", res.stop_reason);
      return { error: "ai_failed" };
    }
    return { data: JSON.parse(res.content.map((b) => b.type === "text" ? b.text : "").join("")) };
  } catch (err) {
    // The kind and the status only: a message could repeat what was said.
    console.error("ai", err instanceof Error ? err.constructor.name : "error", err instanceof Anthropic.APIError ? err.status ?? "" : "");
    if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError || err instanceof Anthropic.PaymentRequiredError || err instanceof Anthropic.NotFoundError) return { error: "ai_off" };
    if (err instanceof Anthropic.RateLimitError || err instanceof Anthropic.InternalServerError) return { error: "ai_busy" };
    return { error: "ai_failed" };
  }
}
