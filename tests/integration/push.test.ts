import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closePools, many, withPlatform, withTenant } from "@/lib/db";
import { ConsoleEmailProvider, setEmailProvider } from "@/server/email/provider";
import { deliverNotifications, scheduleSoonReminders } from "@/server/jobs";
import { bookLesson } from "@/server/services/lessons";
import { registerPushDevice, removePushDevice } from "@/server/push/devices";
import { createECDH, randomBytes } from "node:crypto";
import webpush from "web-push";
import { pushDeviceInput } from "@/server/push/devices";
import { ConsolePushProvider, LivePushProvider, setPushProvider } from "@/server/push/providers";
import { pushText } from "@/server/push/texts";
import { createFixture, setLessonTime, slotAt, type Fixture } from "./helpers";

let f: Fixture;
let other: Fixture;
const studentToken = `fcm-student-${Date.now()}-abcdef`;
const instructorToken = `a1b2c3d4e5f6${Date.now()}`;

async function deliver() {
  setEmailProvider(new ConsoleEmailProvider());
  const push = new ConsolePushProvider();
  setPushProvider(push);
  while ((await deliverNotifications()).claimed > 0);
  return push;
}

async function lessonInMinutes(day: number, minutes: number, fx: Fixture = f) {
  const lesson = await withTenant(fx.schoolId, (tx) => bookLesson(tx, fx.owner, { studentId: fx.studentId, slot: slotAt(fx, day, 9), bookedVia: "staff" }));
  const start = new Date(Date.now() + minutes * 60_000);
  await setLessonTime(fx, lesson.id, start, new Date(start.getTime() + 8 * 60_000));
  return lesson.id;
}

beforeAll(async () => {
  f = await createFixture();
  other = await createFixture();
  await deliver();
});
afterAll(closePools);

describe("phone push notifications", () => {
  it("are only queued for people who have the app, on top of the e-mail", async () => {
    const id = await lessonInMinutes(2, 5);
    await scheduleSoonReminders();
    const rows = await withPlatform((tx) => many<{ channel: string; type: string }>(tx, `SELECT channel, type FROM notifications WHERE lesson_id = $1`, [id]));
    expect(rows.filter((r) => r.channel === "push")).toEqual([]);
    expect(rows.some((r) => r.channel === "email" && r.type === "lesson_starting_soon")).toBe(true);
  });

  it("reach the student's and the instructor's phones with the lesson time, and open the lesson", async () => {
    await withTenant(f.schoolId, (tx) => registerPushDevice(tx, f.studentActor, { platform: "android", appId: "com.drivolt.student", token: studentToken }));
    await withTenant(f.schoolId, (tx) => registerPushDevice(tx, f.instructorActor, { platform: "ios", appId: "com.drivolt.instructor", token: instructorToken, apnsEnv: "sandbox" }));
    // Registering again (every app start) does not add a second device.
    await withTenant(f.schoolId, (tx) => registerPushDevice(tx, f.studentActor, { platform: "android", appId: "com.drivolt.student", token: studentToken }));
    expect(await withTenant(f.schoolId, (tx) => many(tx, `SELECT 1 FROM push_devices WHERE token = $1`, [studentToken]))).toHaveLength(1);

    const id = await lessonInMinutes(3, 15);
    await scheduleSoonReminders();
    const push = await deliver();
    const toStudent = push.sent.find((p) => p.target.token === studentToken)!;
    const toInstructor = push.sent.find((p) => p.target.token === instructorToken)!;
    expect(toStudent.msg.path).toBe(`/student/lessons/${id}`);
    expect(toStudent.msg.body).toMatch(/\d{2}:\d{2}/);
    expect(toInstructor.msg.path).toBe(`/lessons/${id}`);
    expect(toInstructor.target).toMatchObject({ platform: "ios", appId: "com.drivolt.instructor", apnsEnv: "sandbox" });
  });

  it("forget a phone whose app was removed, and one that signed out", async () => {
    await lessonInMinutes(4, 25);
    await scheduleSoonReminders();
    setEmailProvider(new ConsoleEmailProvider());
    const push = new ConsolePushProvider();
    push.goneTokens.add(studentToken);
    setPushProvider(push);
    while ((await deliverNotifications()).claimed > 0);
    expect(await withTenant(f.schoolId, (tx) => many(tx, `SELECT 1 FROM push_devices WHERE token = $1`, [studentToken]))).toHaveLength(0);

    await withTenant(f.schoolId, (tx) => removePushDevice(tx, f.instructorActor, instructorToken));
    expect(await withTenant(f.schoolId, (tx) => many(tx, `SELECT 1 FROM push_devices WHERE user_id = $1`, [f.instructorActor.userId]))).toHaveLength(0);
  });

  it("devices stay inside their own school", async () => {
    await withTenant(f.schoolId, (tx) => registerPushDevice(tx, f.studentActor, { platform: "android", appId: "com.drivolt.student", token: studentToken }));
    expect(await withTenant(other.schoolId, (tx) => many(tx, `SELECT 1 FROM push_devices`))).toHaveLength(0);
    // Another school's user cannot be attached to this school's row.
    await expect(withTenant(f.schoolId, (tx) => registerPushDevice(tx, other.studentActor, { platform: "android", appId: "com.drivolt.student", token: "x".repeat(20) }))).rejects.toThrow();
  });
});

describe("browser push (the web versions of the apps)", () => {
  const endpoint = `https://fcm.googleapis.com/fcm/send/web-${Date.now()}`;
  // A browser's subscription keys: a P-256 public key and a 16-byte secret.
  const ecdh = createECDH("prime256v1");
  const keys = { p256dh: ecdh.generateKeys().toString("base64url"), auth: randomBytes(16).toString("base64url") };

  it("only accept an https push address with its keys", () => {
    expect(pushDeviceInput.safeParse({ platform: "web", appId: "web.student", endpoint, keys }).success).toBe(true);
    expect(pushDeviceInput.safeParse({ platform: "web", appId: "web.student", endpoint: "http://evil.test/x", keys }).success).toBe(false);
    expect(pushDeviceInput.safeParse({ platform: "web", appId: "web.student", endpoint }).success).toBe(false);
    expect(pushDeviceInput.safeParse({ platform: "web", appId: "com.drivolt.student", endpoint, keys }).success).toBe(false);
  });

  it("reach the student's browser with the reminder", async () => {
    const input = pushDeviceInput.parse({ platform: "web", appId: "web.student", endpoint, keys });
    // The other school: this school's instructor is already busy in the next half hour.
    await withTenant(other.schoolId, (tx) => registerPushDevice(tx, other.studentActor, input));
    const id = await lessonInMinutes(2, 10, other);
    await scheduleSoonReminders();
    const push = await deliver();
    const sent = push.sent.find((p) => p.target.token === endpoint)!;
    expect(sent.target).toMatchObject({ platform: "web", appId: "web.student", webKeys: keys });
    expect(sent.msg.path).toBe(`/student/lessons/${id}`);
    await withTenant(other.schoolId, (tx) => removePushDevice(tx, other.studentActor, endpoint));
  });

  it("send an encrypted Web Push message, and forget a browser the push service no longer knows", async () => {
    const vapid = webpush.generateVAPIDKeys();
    process.env.VAPID_PUBLIC_KEY = vapid.publicKey;
    process.env.VAPID_PRIVATE_KEY = vapid.privateKey;
    try {
      const sent: ReturnType<typeof webpush.generateRequestDetails>[] = [];
      let status = 201;
      const live = new LivePushProvider();
      // Instead of the network: build the real request (encryption + VAPID signature) and answer with `status`.
      live.webSend = async (sub, payload, options) => {
        sent.push(webpush.generateRequestDetails(sub, payload ?? undefined, options));
        if (status >= 400) throw Object.assign(new Error("push service"), { statusCode: status, body: "" });
        return { statusCode: status, body: "", headers: {} };
      };
      const target = { platform: "web" as const, appId: "web.student", token: endpoint, apnsEnv: null, webKeys: keys };
      const msg = { title: "ABC", body: "Je rijles begint om 09:30", path: "/student/lessons/L1", tag: "lesson_starting_soon:L1" };
      expect(await live.send(target, msg)).toBe("ok");
      expect(sent[0]!.endpoint).toBe(endpoint);
      expect(sent[0]!.headers.Authorization).toMatch(/^vapid t=.+, k=/);
      expect(sent[0]!.headers["Content-Encoding"]).toBe("aes128gcm");
      expect(sent[0]!.headers.Topic).toBe("lesson_starting_soonL1");
      expect((sent[0]!.body as Buffer).length).toBeGreaterThan(50);
      expect((sent[0]!.body as Buffer).toString("utf8")).not.toContain("09:30");
      status = 410;
      expect(await live.send(target, msg)).toBe("gone");
    } finally {
      delete process.env.VAPID_PUBLIC_KEY;
      delete process.env.VAPID_PRIVATE_KEY;
    }
  });
});

describe("push texts", () => {
  const lesson = { start_time: "2026-12-24T08:30:00Z", pickup_address: "Damrak 1" };
  it("speak the recipient's language and school time", () => {
    const nl = pushText("lesson_starting_soon", { lesson }, { locale: "nl", timezone: "Europe/Amsterdam", school: "ABC", lessonId: "L1" });
    expect(nl).toEqual({ title: "ABC", body: "Je rijles begint om 09:30\nOphaalplek: Damrak 1", path: "/student/lessons/L1" });
    expect(pushText("lesson_reminder", { lesson }, { locale: "ar", timezone: "Europe/Amsterdam", school: "ABC", lessonId: "L1" }).body).toContain("09:30");
    expect(pushText("slot_opened", { lesson }, { locale: "en", timezone: "Europe/Amsterdam", school: "ABC", lessonId: "L1" }).path).toBe("/student/book");
    expect(pushText("lesson_cancelled", { lesson }, { locale: null, timezone: "Europe/Amsterdam", school: "ABC", lessonId: "L1" }).path).toBe("/student");
  });
});
