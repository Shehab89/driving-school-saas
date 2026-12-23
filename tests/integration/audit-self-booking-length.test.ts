/**
 * Pre-launch audit finding: the booking form sends start and end times, and
 * the server trusted the length a student chose. A student could book a
 * 15-minute or a 6-hour lesson (one credit, half a day of an instructor).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closePools, one, withTenant } from "@/lib/db";
import { bookLesson } from "@/server/services/lessons";
import { asUser, createFixture, slotAt, type Fixture } from "./helpers";

let f: Fixture;
let minutes: number;
beforeAll(async () => {
  f = await createFixture();
  await withTenant(f.schoolId, (tx) => tx.query(`UPDATE school_settings SET max_upcoming_self_bookings = 10`));
  const k = await withTenant(f.schoolId, (tx) =>
    one<{ minutes: number }>(tx, `SELECT minutes FROM lesson_kinds WHERE student_bookable AND is_active ORDER BY position LIMIT 1`),
  );
  minutes = k?.minutes ?? 60;
});
afterAll(closePools);

const book = (daysAhead: number, hour: number, mins: number) =>
  withTenant(f.schoolId, (tx) => bookLesson(tx, asUser(f.studentActor), { studentId: f.studentId, slot: slotAt(f, daysAhead, hour, mins), bookedVia: "student_portal" }));

describe("a student books only the lesson lengths the school offers", () => {
  it("refuses a 6-hour lesson", async () => {
    await expect(book(9, 9, 360)).rejects.toMatchObject({ code: "validation_error" });
  });
  it("refuses an odd 20-minute lesson", async () => {
    await expect(book(9, 9, 20)).rejects.toMatchObject({ code: "validation_error" });
  });
  it("accepts the length of a lesson type the student may book", async () => {
    const l = await book(10, 9, minutes);
    expect((new Date(l.end_time).getTime() - new Date(l.start_time).getTime()) / 60000).toBe(minutes);
  });
  it("staff can still plan any length", async () => {
    const l = await withTenant(f.schoolId, (tx) => bookLesson(tx, f.owner, { studentId: f.studentId, slot: slotAt(f, 11, 9, 150), bookedVia: "staff" }));
    expect(l.status).toBe("scheduled");
  });
});
