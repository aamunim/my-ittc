import { assertEquals } from "jsr:@std/assert@1";
import { ACTIONS, actionArgs, DROPS_FILES, firstPassword, isJpeg, isPhotoPath, keyHash, readEvents, WAKES } from "./attendance.ts";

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
  const seven = Array(7).fill("09:00");
  assertEquals(actionArgs("save-week", { starts: seven, ends: seven, late_after: 10, weekly_off: [5] }),
    { p_starts: seven, p_ends: seven, p_late_after: 10, p_weekly_off: [5] });
  assertEquals(actionArgs("save-week", { starts: [...seven, "09:00"] }), null);
  assertEquals(actionArgs("save-own-hours", { person: "a", starts: seven, ends: seven, weekly_off: [] }), { p_person: "a", p_starts: seven, p_ends: seven, p_weekly_off: [] });
  assertEquals(actionArgs("save-own-hours", { person: "a", starts: null, ends: null, weekly_off: null }), { p_person: "a", p_starts: null, p_ends: null, p_weekly_off: null });
  assertEquals(actionArgs("save-tell", { cut_off: "yes" }), null);
  assertEquals(actionArgs("save-tell", { absent_at: "10:15", cut_off: true }),
    { p_absent_at: "10:15", p_cut_off: true, p_out_min: null, p_early: null, p_no_out: null, p_summary: null });
  assertEquals(actionArgs("remove-time", { id: 5 }), { p_id: 5 });
  assertEquals(actionArgs("save-me", { person: "a" }), { p_person: "a" });
  assertEquals(Object.hasOwn(ACTIONS, "receive"), false);
});

Deno.test("a first password is easy to read and is not said the same way twice", () => {
  assertEquals(firstPassword(new Uint8Array([0, 1, 31, 32, 8, 9, 255, 24])), "AB9A-JK92");
});

Deno.test("only known actions wake a phone", () => {
  for (const action of [...Object.keys(WAKES), ...DROPS_FILES]) assertEquals(Object.hasOwn(ACTIONS, action), true);
});

Deno.test("tasks: lists of words, and photos", () => {
  const give = { people: ["a"], title: "x", things: ["y", "z"], due: "2027-01-01", photo: false, weekly: false };
  assertEquals(actionArgs("give-task", give)?.p_things, ["y", "z"]);
  assertEquals(actionArgs("give-task", { ...give, things: [1] }), null);
  assertEquals(actionArgs("give-task", { ...give, things: Array(21).fill("x") }), null);
  assertEquals(actionArgs("my-send-task", { id: 1, comment: "x".repeat(1001) }), null);
  assertEquals(isPhotoPath("12/00000000-0000-0000-0000-000000000001.jpg"), true);
  assertEquals(isPhotoPath("12/../students.jpg"), false);
  assertEquals(isJpeg(new Uint8Array(200)), false);
  const jpeg = new Uint8Array(200);
  jpeg.set([0xff, 0xd8, 0xff]);
  assertEquals(isJpeg(jpeg), true);
});
