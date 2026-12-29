import { assertEquals } from "jsr:@std/assert@1";
import { ACTIONS, actionArgs, firstPassword, keyHash, readEvents, WAKES } from "./attendance.ts";

const event = (over: Record<string, unknown> = {}, at = "2026-12-29T08:56:12+08:00") => ({
  ipAddress: "192.0.2.5", portNo: 443, protocol: "HTTPS", dateTime: at, eventType: "AccessControllerEvent", eventState: "active",
  AccessControllerEvent: {
    deviceName: "Gate {1}", majorEventType: 5, subEventType: 75, name: "Sample \"T\" Teacher", employeeNoString: "7", serialNo: 12,
    currentVerifyMode: "faceOrFpOrCardOrPw", ...over,
  },
});
const seen = { no: "7", name: 'Sample "T" Teacher', at: "2026-12-29T08:56:12", button: null };

Deno.test("a face, as plain JSON: the time on the device's screen", () => {
  assertEquals(readEvents(JSON.stringify(event())), { punches: [seen], beat: false });
});

Deno.test("a face in a multipart body with a picture", () => {
  const picture = new TextDecoder().decode(new Uint8Array([255, 216, 123, 34, 0, 125, 123, 123, 255, 217]));
  const body = `--MIME_boundary\r\nContent-Disposition: form-data; name="event_log"\r\nContent-Type: application/json\r\n\r\n${
    JSON.stringify(event(), null, "\t")
  }\r\n--MIME_boundary\r\nContent-Disposition: form-data; name="Picture"; filename="Picture.jpg"\r\n\r\n${picture}\r\n--MIME_boundary--\r\n`;
  assertEquals(readEvents(body), { punches: [seen], beat: false });
});

Deno.test("a face as XML", () => {
  const xml = `<EventNotificationAlert version="2.0"><dateTime>2026-12-29T17:01:00+06:00</dateTime><AccessControllerEvent>
    <majorEventType>5</majorEventType><subEventType>75</subEventType><name>A &amp; B</name><employeeNoString>12</employeeNoString>
    <attendanceStatus>checkOut</attendanceStatus>
    </AccessControllerEvent></EventNotificationAlert>`;
  assertEquals(readEvents(xml), { punches: [{ no: "12", name: "A & B", at: "2026-12-29T17:01:00", button: "out" }], beat: false });
});

Deno.test("the button pressed on the device", () => {
  const pressed = (attendanceStatus: unknown) => readEvents(JSON.stringify(event({ attendanceStatus }))).punches[0].button;
  assertEquals(["checkIn", "checkOut", "breakOut", "breakIn", "overtimeIn", "overtimeOut"].map(pressed), ["in", "out", "break_out", "break_in", "in", "out"]);
  assertEquals(["undefined", "", null, "toString", 3].map(pressed), [null, null, null, null, null]);
});

Deno.test("strangers and other events are nobody's attendance", () => {
  for (const over of [{ subEventType: 76 }, { majorEventType: 1 }, { employeeNoString: "" }, { employeeNoString: undefined }]) {
    assertEquals(readEvents(JSON.stringify(event(over))), { punches: [], beat: false });
  }
});

Deno.test("heartbeats and nonsense", () => {
  assertEquals(readEvents(JSON.stringify({ eventType: "heartBeat", dateTime: "2026-12-29T08:00:00+06:00" })), { punches: [], beat: true });
  assertEquals(readEvents(""), { punches: [], beat: true });
  assertEquals(readEvents("{".repeat(200_000)), { punches: [], beat: true });
  assertEquals(readEvents('{"'.repeat(100_000) + '"AccessControllerEvent"').punches, []);
});

Deno.test("a time that is not one is left to the database", () => {
  assertEquals(readEvents(JSON.stringify(event({}, "2026-02-31T99:00:00"))).punches[0].at, "1970-01-01T00:00:00");
  assertEquals(readEvents(JSON.stringify(event({}, "")))["punches"][0].at, "1970-01-01T00:00:00");
});

Deno.test("the secret in the address", async () => {
  assertEquals((await keyHash(`/functions/v1/attendance-in/${"a1".repeat(16)}`))?.length, 64);
  assertEquals(await keyHash("/functions/v1/attendance-in"), null);
  assertEquals(await keyHash("/functions/v1/attendance-in/short"), null);
});

Deno.test("what the app may ask", () => {
  assertEquals(actionArgs("day", {}), { p_day: null });
  assertEquals(actionArgs("save-hours", { starts: "09:00", late_after: 10, ends: "17:00", weekly_off: [5], extra: 1 }),
    { p_starts: "09:00", p_late_after: 10, p_ends: "17:00", p_weekly_off: [5] });
  assertEquals(actionArgs("save-hours", { late_after: "10" }), null);
  assertEquals(actionArgs("save-tell", { cut_off: "yes" }), null);
  assertEquals(actionArgs("save-tell", { absent_at: "10:15", cut_off: true }),
    { p_absent_at: "10:15", p_cut_off: true, p_out_min: null, p_early: null, p_no_out: null, p_summary: null });
  assertEquals(actionArgs("remove-time", { id: 5 }), { p_id: 5 });
  assertEquals(Object.hasOwn(ACTIONS, "receive"), false);
});

Deno.test("a first password is easy to read and is not said the same way twice", () => {
  assertEquals(firstPassword(new Uint8Array([0, 1, 31, 32, 8, 9, 255, 24])), "AB9A-JK92");
});

Deno.test("only known actions wake a phone", () => {
  for (const action of Object.keys(WAKES)) assertEquals(Object.hasOwn(ACTIONS, action), true);
});
