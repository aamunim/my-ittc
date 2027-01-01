import { assertEquals } from "jsr:@std/assert@1";
import { assertion, phonesOf, push, readAccount } from "./push.ts";

const pair = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]) as CryptoKeyPair;
const der = new Uint8Array(await crypto.subtle.exportKey("pkcs8", pair.privateKey));
const label = "PRIVATE KEY";
const key = `-----BEGIN ${label}-----\n${btoa(String.fromCharCode(...der)).replace(/(.{64})/g, "$1\n")}\n-----END ${label}-----\n`;
const account = { project: "sample-project", email: "push@example.com", key };
const open = (s: string) => Uint8Array.from(atob(s.replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0));

Deno.test("the service account's file", () => {
  assertEquals(readAccount(JSON.stringify({ type: "service_account", project_id: "sample-project", client_email: "push@example.com", private_key: key })), account);
  for (const bad of [undefined, "", "{", "null", "[]", '{"project_id":"sample-project"}', JSON.stringify({ project_id: "../x", client_email: "a", private_key: key })]) {
    assertEquals(readAccount(bad), null);
  }
});

Deno.test("the request for a token is signed", async () => {
  const [head, claims, sign] = (await assertion(account, 1000)).split(".");
  assertEquals(await crypto.subtle.verify("RSASSA-PKCS1-v1_5", pair.publicKey, open(sign), new TextEncoder().encode(`${head}.${claims}`)), true);
  const c = JSON.parse(new TextDecoder().decode(open(claims)));
  assertEquals([c.iss, c.aud, c.exp - c.iat], ["push@example.com", "https://oauth2.googleapis.com/token", 3600]);
});

Deno.test("phones are woken with nothing but what to ask, and those gone are named", async () => {
  const sent: string[] = [];
  const get = ((url: string, init: RequestInit) => {
    if (String(url).includes("oauth2")) return Promise.resolve(Response.json({ access_token: "t", expires_in: 3600 }));
    const body = String(init.body);
    sent.push(body);
    if (body.includes("gone-phone")) return Promise.resolve(Response.json({ error: { details: [{ errorCode: "UNREGISTERED" }] } }, { status: 404 }));
    if (body.includes("bad-phone")) return Promise.resolve(new Response("{}", { status: 500 }));
    return Promise.resolve(Response.json({ name: "x" }));
  }) as typeof fetch;
  assertEquals(await push(account, ["a-phone", "gone-phone"], "attendance", get), { ok: true, sent: 1, gone: ["gone-phone"] });
  assertEquals(JSON.parse(sent[0]), { message: { token: "a-phone", data: { about: "attendance" }, android: { priority: "HIGH", ttl: "900s", collapse_key: "attendance" } } });
  assertEquals((await push(account, ["a-phone", "bad-phone"], "attendance", get)).ok, false);
  sent.length = 0;
  const many = Array.from({ length: 120 }, (_, i) => `phone-${i}`);
  const slow = ((url: string, init: RequestInit) => String(init.body).includes('"phone-7"') ? Promise.reject(new Error("timeout")) : get(url, init)) as typeof fetch;
  assertEquals(await push(account, many, "learn", slow), { ok: false, sent: 119, gone: [] });
  assertEquals(JSON.parse(sent[0]).message.android.ttl, "21600s");
});

Deno.test("the website's phones", () => {
  const phone = `${"a".repeat(22)}:APA91b${"b-_".repeat(40)}`;
  assertEquals(phonesOf({ phones: [phone, phone, "short", 7, `${phone} x`] }), [phone]);
  for (const bad of [null, {}, { phones: phone }, { phones: [] }, { phones: Array(401).fill(phone) }]) assertEquals(phonesOf(bad), null);
});
