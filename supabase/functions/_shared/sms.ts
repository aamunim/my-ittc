// SMS: the provider settings from sms_config() and the HTTP request for one message. Pure
// functions here are unit tested (sms_test.ts).
//
// A super admin enters the provider's send address on the panel as a template with
// placeholders: {api_key} {to} {message} {sender}. Each is filled in URL-encoded. With POST the
// part after "?" is sent as a form body instead of in the address.

export type SmsConfig = {
  enabled: boolean;
  urlTemplate: string;
  method: "GET" | "POST";
  senderId: string;
  successMatch: string;
  countryCode: boolean;
  apiKey: string;
};

export function toSmsConfig(raw: unknown): SmsConfig | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === "string" ? v : "");
  const c: SmsConfig = {
    enabled: r.enabled === true,
    urlTemplate: str(r.url_template),
    method: r.method === "POST" ? "POST" : "GET",
    senderId: str(r.sender_id),
    successMatch: str(r.success_match),
    countryCode: r.country_code !== false,
    apiKey: str(r.api_key),
  };
  if (!/^https?:\/\//.test(c.urlTemplate) || !c.urlTemplate.includes("{to}") || !c.urlTemplate.includes("{message}")) return null;
  if (c.urlTemplate.includes("{api_key}") && !c.apiKey) return null;
  return c;
}

/** 01XXXXXXXXX as the provider wants it: with 88 in front, or as it is. */
export function providerPhone(phone: string, countryCode: boolean): string {
  return countryCode ? `88${phone}` : phone;
}

export function smsRequest(c: SmsConfig, phone: string, body: string): { url: string; init: RequestInit } {
  const fill = (t: string) =>
    t
      .replaceAll("{api_key}", encodeURIComponent(c.apiKey))
      .replaceAll("{to}", encodeURIComponent(providerPhone(phone, c.countryCode)))
      .replaceAll("{message}", encodeURIComponent(body))
      .replaceAll("{sender}", encodeURIComponent(c.senderId));
  const full = fill(c.urlTemplate);
  if (c.method === "GET") return { url: full, init: { method: "GET" } };
  const at = full.indexOf("?");
  const url = at < 0 ? full : full.slice(0, at);
  const form = at < 0 ? "" : full.slice(at + 1);
  return { url, init: { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: form } };
}

/** Whether the provider took the message: a 2xx answer that holds the success text, if one is set. */
export function smsAccepted(status: number, text: string, successMatch: string): boolean {
  return status >= 200 && status < 300 && (!successMatch || text.includes(successMatch));
}

/** The provider's answer, short and without the API key, for the message log. */
export function logAnswer(status: number, text: string, apiKey: string): string {
  let t = `${status} ${text.replace(/\s+/g, " ").trim()}`;
  if (apiKey) {
    // The key may appear as sent in a URL (encoded) or as typed.
    for (const k of [encodeURIComponent(apiKey), apiKey]) t = t.replaceAll(k, "***");
  }
  return t.slice(0, 300);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The panel's request: which batch, and how many messages to send now. */
export function readSendRequest(body: unknown): { batchId: string; limit: number } | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  const batchId = typeof b.batch_id === "string" ? b.batch_id : "";
  if (!UUID.test(batchId)) return null;
  const limit = typeof b.limit === "number" && Number.isInteger(b.limit) ? Math.min(Math.max(b.limit, 1), 50) : 20;
  return { batchId, limit };
}
