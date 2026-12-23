import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closePools, many, withPlatform, withTenant } from "@/lib/db";
import { ConsoleEmailProvider, setEmailProvider } from "@/server/email/provider";
import { deliverNotifications, scheduleSoonReminders } from "@/server/jobs";
import { bookLesson } from "@/server/services/lessons";
import { registerPushDevice, removePushDevice } from "@/server/push/devices";
import { ConsolePushProvider, setPushProvider } from "@/server/push/providers";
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

async function lessonInMinutes(day: number, minutes: number) {
  const lesson = await withTenant(f.schoolId, (tx) => bookLesson(tx, f.owner, { studentId: f.studentId, slot: slotAt(f, day, 9), bookedVia: "staff" }));
  const start = new Date(Date.now() + minutes * 60_000);
  await setLessonTime(f, lesson.id, start, new Date(start.getTime() + 8 * 60_000));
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
