import { assertEquals } from "jsr:@std/assert@1";
import { logAnswer, readSendRequest, smsAccepted, smsRequest, toSmsConfig } from "./sms.ts";

const db = {
  enabled: true,
  url_template: "https://sms.example/api?api_key={api_key}&number={to}&senderid={sender}&message={message}",
  method: "GET",
  sender_id: "ITTC",
  success_match: '"response_code":202',
  country_code: true,
  api_key: "k&y",
};

Deno.test("config needs an address that takes the number and the message, and the key it uses", () => {
  assertEquals(toSmsConfig(db)?.method, "GET");
  assertEquals(toSmsConfig({ ...db, url_template: "https://x/?to={to}" }), null);
  assertEquals(toSmsConfig({ ...db, url_template: "ftp://x/{to}{message}" }), null);
  assertEquals(toSmsConfig({ ...db, api_key: null }), null);
  assertEquals(toSmsConfig({ ...db, api_key: null, url_template: "https://x/?to={to}&m={message}" })?.apiKey, "");
  assertEquals(toSmsConfig(null), null);
});

Deno.test("GET fills the address, encoded", () => {
  const c = toSmsConfig(db)!;
  const r = smsRequest(c, "01711000000", "বকেয়া ৳১০০ & more");
  assertEquals(
    r.url,
    `https://sms.example/api?api_key=k%26y&number=8801711000000&senderid=ITTC&message=${encodeURIComponent("বকেয়া ৳১০০ & more")}`,
  );
  assertEquals(r.init.method, "GET");
  assertEquals(smsRequest({ ...c, countryCode: false }, "01711000000", "x").url.includes("number=01711000000"), true);
});

Deno.test("POST sends the query part as a form", () => {
  const c = { ...toSmsConfig(db)!, method: "POST" as const };
  const r = smsRequest(c, "01711000000", "hi");
  assertEquals(r.url, "https://sms.example/api");
  assertEquals(r.init.body, "api_key=k%26y&number=8801711000000&senderid=ITTC&message=hi");
});

Deno.test("success and the log line", () => {
  assertEquals(smsAccepted(200, '{"response_code":202}', '"response_code":202'), true);
  assertEquals(smsAccepted(200, '{"response_code":1007}', '"response_code":202'), false);
  assertEquals(smsAccepted(500, "ok", ""), false);
  assertEquals(smsAccepted(201, "", ""), true);
  assertEquals(logAnswer(200, " bad key k&y \n", "k&y"), "200 bad key ***");
  assertEquals(logAnswer(0, "fetch failed: https://sms.example/?k=k%26y", "k&y"), "0 fetch failed: https://sms.example/?k=***");
  assertEquals(logAnswer(200, "x".repeat(400), "").length, 300);
});

Deno.test("the panel's request", () => {
  const id = "0b0e4a52-6f1d-4a7e-9a59-2b8d1c3e4f50";
  assertEquals(readSendRequest({ batch_id: id }), { batchId: id, limit: 20 });
  assertEquals(readSendRequest({ batch_id: id, limit: 500 }), { batchId: id, limit: 50 });
  assertEquals(readSendRequest({ batch_id: "x" }), null);
  assertEquals(readSendRequest(null), null);
});
