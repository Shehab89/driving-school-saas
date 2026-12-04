import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DateTime } from "luxon";
import { closePools, one, withTenant } from "@/lib/db";
import { bookLesson, completeLesson, rescheduleLesson } from "@/server/services/lessons";
import { setLessonPrice } from "@/server/services/pricing";
import { bookingGrid } from "@/server/services/reschedule-grid";
import {
  createLessonKind,
  listLessonKinds,
  setLessonKindActive,
  updateLessonKind,
  type LessonKind,
} from "@/server/services/lesson-kinds";
import { asUser, createFixture, setLessonTime, slotAt, type Fixture } from "./helpers";

let f: Fixture;
let kinds: LessonKind[];
beforeAll(async () => {
  f = await createFixture();
  kinds = await withTenant(f.schoolId, (tx) => listLessonKinds(tx));
});
afterAll(closePools);

const kind = (category: string) => kinds.find((k) => k.category === category)!;

describe("lesson types named by the school", () => {
  it("a new school starts with four types in its own language; only the normal lesson is bookable by students", () => {
    expect(kinds.map((k) => [k.name, k.category, k.student_bookable])).toEqual([
      ["Driving lesson", "practical", true],
      ["Exam training", "exam_prep", false],
      ["Practical exam", "exam", false],
      ["Trial lesson", "assessment", false],
    ]);
  });

  it("the owner adds a type with its own name, length and price; booking it copies the name and uses its price", async () => {
    const dbl = await withTenant(f.schoolId, (tx) => createLessonKind(tx, f.owner, { name: "Dubbele les", minutes: 90, priceCents: 8000, studentBookable: true }));
    const l = await withTenant(f.schoolId, (tx) => bookLesson(tx, f.owner, { studentId: f.studentId, slot: slotAt(f, 3, 9, 90), bookedVia: "staff", lessonKindId: dbl.id }));
    expect(l).toMatchObject({ lesson_name: "Dubbele les", lesson_kind_id: dbl.id, lesson_type: "practical", price_cents: 8000 });
    // A shorter lesson of the same type costs proportionally less.
    const short = await withTenant(f.schoolId, (tx) => bookLesson(tx, f.owner, { studentId: f.studentId, slot: slotAt(f, 3, 12, 45), bookedVia: "staff", lessonKindId: dbl.id }));
    expect(short.price_cents).toBe(4000);
  });

  it("only the owner manages types, and names are unique per school", async () => {
    await expect(withTenant(f.schoolId, (tx) => createLessonKind(tx, asUser(f.instructorActor), { name: "X", minutes: 60, priceCents: 1 }))).rejects.toMatchObject({ code: "forbidden" });
    await expect(withTenant(f.schoolId, (tx) => createLessonKind(tx, f.owner, { name: " dubbele LES ", minutes: 60, priceCents: 1 }))).rejects.toMatchObject({ code: "lesson_kind_name_taken" });
  });

  it("a booking without a type gets the first type of its category, so exams stay exams", async () => {
    const plain = await withTenant(f.schoolId, (tx) => bookLesson(tx, f.owner, { studentId: f.studentId, slot: slotAt(f, 4, 9), bookedVia: "staff" }));
    expect(plain).toMatchObject({ lesson_name: "Driving lesson", lesson_type: "practical" });
    const exam = await withTenant(f.schoolId, (tx) => bookLesson(tx, f.owner, { studentId: f.studentId, slot: slotAt(f, 4, 11), bookedVia: "staff", lessonType: "exam" }));
    expect(exam).toMatchObject({ lesson_name: "Practical exam", lesson_type: "exam", lesson_kind_id: kind("exam").id });
  });

  it("students can only book types the school opened for them; their calendar uses that type's length", async () => {
    const student = asUser(f.studentActor);
    await withTenant(f.schoolId, (tx) => tx.query(`UPDATE school_settings SET max_upcoming_self_bookings = NULL`));
    await expect(
      withTenant(f.schoolId, (tx) => bookLesson(tx, student, { studentId: f.studentId, slot: slotAt(f, 5, 9), bookedVia: "student_portal", lessonKindId: kind("exam").id })),
    ).rejects.toMatchObject({ code: "lesson_kind_not_bookable" });
    const dbl = (await withTenant(f.schoolId, (tx) => listLessonKinds(tx))).find((k) => k.name === "Dubbele les")!;
    const grid = await withTenant(f.schoolId, (tx) => bookingGrid(tx, f.schoolId, f.studentId, undefined, dbl.id));
    expect(grid.minutes).toBe(90);
    const normal = await withTenant(f.schoolId, (tx) => bookingGrid(tx, f.schoolId, f.studentId));
    expect(normal.minutes).toBe(kind("practical").minutes);
  });

  it("renaming a type renames upcoming lessons only; a new price can be applied to upcoming unbilled lessons except hand-set ones", async () => {
    const pk = kind("practical");
    const up = await withTenant(f.schoolId, (tx) => bookLesson(tx, f.owner, { studentId: f.studentId, slot: slotAt(f, 6, 9), bookedVia: "staff", lessonKindId: pk.id }));
    const manual = await withTenant(f.schoolId, (tx) => bookLesson(tx, f.owner, { studentId: f.studentId, slot: slotAt(f, 6, 11), bookedVia: "staff", lessonKindId: pk.id }));
    await withTenant(f.schoolId, (tx) => setLessonPrice(tx, f.owner, manual.id, 9999));
    const past = await withTenant(f.schoolId, (tx) => bookLesson(tx, f.owner, { studentId: f.studentId, slot: slotAt(f, 20, 9), bookedVia: "staff", lessonKindId: pk.id }));
    const start = DateTime.now().minus({ days: 2 }).startOf("hour");
    await setLessonTime(f, past.id, start.toJSDate(), start.plus({ hours: 1 }).toJSDate());

    const r = await withTenant(f.schoolId, (tx) =>
      updateLessonKind(tx, f.owner, pk.id, { name: "Lesson 60 min", category: "practical", minutes: pk.minutes, priceCents: 6000, studentBookable: true }, { applyToUpcoming: true }),
    );
    expect(r.updated).toBeGreaterThanOrEqual(1);
    const rows = await withTenant(f.schoolId, async (tx) =>
      Object.fromEntries(
        (await tx.query<{ id: string; lesson_name: string; price_cents: number }>(`SELECT id, lesson_name, price_cents FROM lessons WHERE id = ANY($1)`, [[up.id, manual.id, past.id]])).rows.map((x) => [x.id, x]),
      ),
    );
    expect(rows[up.id]).toMatchObject({ lesson_name: "Lesson 60 min", price_cents: 6000 });
    expect(rows[manual.id]).toMatchObject({ lesson_name: "Lesson 60 min", price_cents: 9999 });
    expect(rows[past.id]).toMatchObject({ lesson_name: "Driving lesson", price_cents: 5500 });
  });

  it("a moved lesson keeps its type and name; the invoice line carries the name", async () => {
    const dbl = (await withTenant(f.schoolId, (tx) => listLessonKinds(tx))).find((k) => k.name === "Dubbele les")!;
    const l = await withTenant(f.schoolId, (tx) => bookLesson(tx, f.owner, { studentId: f.studentId, slot: slotAt(f, 8, 9, 90), bookedVia: "staff", lessonKindId: dbl.id }));
    const moved = await withTenant(f.schoolId, (tx) => rescheduleLesson(tx, f.owner, l.id, slotAt(f, 8, 13, 90), { channel: "staff" }));
    const nl = await withTenant(f.schoolId, (tx) => one<{ lesson_name: string; lesson_kind_id: string; start_time: Date }>(tx, `SELECT lesson_name, lesson_kind_id, start_time FROM lessons WHERE id = $1`, [moved.newLessonId]));
    expect(nl).toMatchObject({ lesson_name: "Dubbele les", lesson_kind_id: dbl.id });

    const start = DateTime.now().minus({ days: 1 }).startOf("hour");
    await setLessonTime(f, moved.newLessonId!, start.toJSDate(), start.plus({ minutes: 90 }).toJSDate());
    await withTenant(f.schoolId, (tx) => completeLesson(tx, f.owner, moved.newLessonId!, { paymentRequired: true }));
    const item = await withTenant(f.schoolId, (tx) => one<{ description: string }>(tx, `SELECT description FROM invoice_items WHERE lesson_id = $1 AND kind = 'lesson'`, [moved.newLessonId]));
    expect(item!.description).toMatch(/^Dubbele les #\d+ – /);
  });

  it("an archived type can't be booked any more and the last normal lesson type can't be archived", async () => {
    const prep = kind("exam_prep");
    await withTenant(f.schoolId, (tx) => setLessonKindActive(tx, f.owner, prep.id, false));
    await expect(
      withTenant(f.schoolId, (tx) => bookLesson(tx, f.owner, { studentId: f.studentId, slot: slotAt(f, 9, 9), bookedVia: "staff", lessonKindId: prep.id })),
    ).rejects.toMatchObject({ code: "validation_error" });
    const practical = (await withTenant(f.schoolId, (tx) => listLessonKinds(tx))).filter((k) => k.category === "practical");
    for (const k of practical.slice(1)) await withTenant(f.schoolId, (tx) => setLessonKindActive(tx, f.owner, k.id, false));
    await expect(withTenant(f.schoolId, (tx) => setLessonKindActive(tx, f.owner, practical[0]!.id, false))).rejects.toMatchObject({ code: "validation_error" });
  });

  it("types are private to each school", async () => {
    const other = await createFixture();
    const theirs = await withTenant(other.schoolId, (tx) => listLessonKinds(tx));
    expect(theirs.some((k) => kinds.some((m) => m.id === k.id))).toBe(false);
    await expect(
      withTenant(other.schoolId, (tx) => bookLesson(tx, other.owner, { studentId: other.studentId, slot: slotAt(other, 3, 9), bookedVia: "staff", lessonKindId: kinds[0]!.id })),
    ).rejects.toMatchObject({ code: "validation_error" });
  });
});
