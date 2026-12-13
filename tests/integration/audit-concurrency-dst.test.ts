/**
 * Pre-launch audit: double booking under real concurrency (many parallel
 * transactions, not two), and lessons around the Dutch daylight-saving changes.
 */
import { DateTime } from "luxon";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closePools, many, one, withTenant } from "@/lib/db";
import { bookLesson } from "@/server/services/lessons";
import { createStudent } from "@/server/services/students";
import { createInstructor, addAvailabilityRule } from "@/server/services/staff";
import { loadSchoolContext, searchSlots } from "@/server/scheduling/loader";
import { createFixture, slotAt, type Fixture } from "./helpers";

let f: Fixture;
beforeAll(async () => {
  f = await createFixture();
});
afterAll(closePools);

const N = 20;

async function students(n: number, tag: string) {
  const ids: string[] = [];
  for (let i = 0; i < n; i++) {
    ids.push((await withTenant(f.schoolId, (tx) => createStudent(tx, f.owner, { firstName: `${tag}${i}`, createLogin: false }))).id);
  }
  return ids;
}

describe("double booking under load", () => {
  it(`${N} parallel bookings of one instructor + car slot: exactly one is saved`, async () => {
    const ids = await students(N, "Par");
    const slot = slotAt(f, 6, 11);
    const results = await Promise.allSettled(
      ids.map((studentId) => withTenant(f.schoolId, (tx) => bookLesson(tx, f.owner, { studentId, slot, bookedVia: "staff", overrideAvailability: true }))),
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    for (const r of results) if (r.status === "rejected") expect(r.reason).toMatchObject({ code: "slot_taken" });
    const live = await withTenant(f.schoolId, (tx) =>
      many(tx, `SELECT id FROM lessons WHERE instructor_id = $1 AND status NOT IN ('cancelled','rescheduled') AND tstzrange(start_time, end_time) && tstzrange($2, $3)`, [
        f.instructorId,
        slot.start,
        slot.end,
      ]),
    );
    expect(live).toHaveLength(1);
  });

  it("two instructors cannot take the same car at the same time, even in parallel", async () => {
    const other = await withTenant(f.schoolId, async (tx) => {
      const i = await createInstructor(tx, f.owner, { firstName: "Second", lastName: "Teacher", email: `second-${f.schoolId}@example.com` });
      for (let weekday = 1; weekday <= 7; weekday++) await addAvailabilityRule(tx, f.owner, { instructorId: i.id, isRecurring: true, weekday, start: "08:00", end: "18:00" });
      return i.id;
    });
    const [s1, s2] = await students(2, "Car");
    const a = slotAt(f, 7, 9);
    const results = await Promise.allSettled([
      withTenant(f.schoolId, (tx) => bookLesson(tx, f.owner, { studentId: s1!, slot: a, bookedVia: "staff", overrideAvailability: true })),
      withTenant(f.schoolId, (tx) => bookLesson(tx, f.owner, { studentId: s2!, slot: { ...a, instructorId: other }, bookedVia: "staff", overrideAvailability: true })),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  });

  it("one student cannot be in two lessons at once (two instructors, two cars, parallel)", async () => {
    const [s] = await students(1, "Twice");
    const inst2 = (await withTenant(f.schoolId, (tx) => one<{ id: string }>(tx, `SELECT id FROM instructors WHERE id <> $1 LIMIT 1`, [f.instructorId])))!.id;
    const slot = slotAt(f, 8, 15);
    const results = await Promise.allSettled([
      withTenant(f.schoolId, (tx) => bookLesson(tx, f.owner, { studentId: s!, slot: { ...slot, vehicleId: null }, bookedVia: "staff", overrideAvailability: true })),
      withTenant(f.schoolId, (tx) => bookLesson(tx, f.owner, { studentId: s!, slot: { ...slot, instructorId: inst2, vehicleId: null }, bookedVia: "staff", overrideAvailability: true })),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  });
});

describe("Dutch daylight saving time (Europe/Amsterdam)", () => {
  /** The next last-Sunday-of-month DST change after now. */
  function nextChange(month: 3 | 10) {
    let year = DateTime.now().year;
    for (;;) {
      const d = DateTime.fromObject({ year, month, day: 31 }, { zone: "Europe/Amsterdam" });
      const sunday = d.minus({ days: d.weekday % 7 });
      if (sunday > DateTime.now().plus({ days: 1 })) return sunday;
      year += 1;
    }
  }

  async function slotsOn(day: DateTime) {
    return withTenant(f.schoolId, async (tx) => {
      const ctx = await loadSchoolContext(tx, f.schoolId);
      const [s] = await students(1, `Dst${day.month}`);
      return searchSlots(tx, ctx, { studentId: s!, from: day.startOf("day").toJSDate(), to: day.endOf("day").toJSDate(), durationMinutes: 60, maxSlots: 50 });
    });
  }

  it("spring forward: slots are offered at real local hours of 60 minutes, starting 08:00 local", async () => {
    const day = nextChange(3);
    const slots = await slotsOn(day);
    expect(slots.length).toBeGreaterThan(0);
    for (const s of slots) {
      expect((s.end.getTime() - s.start.getTime()) / 60000).toBe(60);
      const local = DateTime.fromJSDate(s.start, { zone: "Europe/Amsterdam" });
      expect(local.hour).toBeGreaterThanOrEqual(8);
      expect(local.minute).toBe(0);
      expect(local.offset).toBe(120); // summer time already applies at 08:00 on the change day
    }
  });

  it("fall back: slots are 60 real minutes and none starts before opening time", async () => {
    const day = nextChange(10);
    const slots = await slotsOn(day);
    expect(slots.length).toBeGreaterThan(0);
    const firstLocal = DateTime.fromJSDate(slots[0]!.start, { zone: "Europe/Amsterdam" });
    expect(firstLocal.hour).toBe(8);
    expect(firstLocal.offset).toBe(60);
    for (const s of slots) expect((s.end.getTime() - s.start.getTime()) / 60000).toBe(60);
  });

  it("a lesson booked on the change day keeps its local time in the reminder data", async () => {
    const day = nextChange(3).set({ hour: 10 });
    const [s] = await students(1, "DstBook");
    const lesson = await withTenant(f.schoolId, (tx) =>
      bookLesson(tx, f.owner, {
        studentId: s!,
        slot: { start: day.toJSDate(), end: day.plus({ hours: 1 }).toJSDate(), instructorId: f.instructorId, vehicleId: f.vehicleId },
        bookedVia: "staff",
        overrideAvailability: true,
      }),
    );
    const local = DateTime.fromJSDate(new Date(lesson.start_time), { zone: "Europe/Amsterdam" });
    expect(local.toFormat("HH:mm")).toBe("10:00");
    expect(new Date(lesson.end_time).getTime() - new Date(lesson.start_time).getTime()).toBe(3600_000);
  });
});
