/**
 * Lesson types named by the school ("Dubbele les 90 min", "Proefles",
 * "Motorles"), each with its own length and price.
 *
 * category ties a type to one of the four built-in meanings the app relies
 * on (practical / exam_prep / exam / assessment): a CBR exam day is always an
 * "exam", whatever the school calls it. Prices are for the type's own length
 * and are pro-rated when a lesson is shorter or longer.
 */
import { z } from "zod";
import { many, one, type Tx } from "@/lib/db";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import { can } from "@/lib/rbac";
import type { Principal } from "../principal";
import { audit } from "./audit";

export type LessonCategory = "practical" | "exam_prep" | "exam" | "assessment";
export const LESSON_CATEGORIES: LessonCategory[] = ["practical", "exam_prep", "exam", "assessment"];

export interface LessonKind {
  id: string;
  name: string;
  category: LessonCategory;
  minutes: number;
  price_cents: number;
  student_bookable: boolean;
  is_active: boolean;
  position: number;
}

const COLS = `id, name, category, minutes, price_cents, student_bookable, is_active, position`;

/** Price of a lesson of this type lasting `minutes` (the type's price is for its own length). */
export function kindPrice(kind: Pick<LessonKind, "minutes" | "price_cents">, minutes: number): number {
  return Math.round((kind.price_cents * minutes) / kind.minutes);
}

export async function listLessonKinds(tx: Tx, opts: { includeArchived?: boolean; studentBookable?: boolean } = {}) {
  return many<LessonKind>(
    tx,
    `SELECT ${COLS} FROM lesson_kinds
      WHERE ($1::boolean OR is_active) AND (NOT $2::boolean OR student_bookable)
      ORDER BY is_active DESC, position, created_at`,
    [opts.includeArchived ?? false, opts.studentBookable ?? false],
  );
}

export async function getLessonKind(tx: Tx, id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  return one<LessonKind>(tx, `SELECT ${COLS} FROM lesson_kinds WHERE id = $1`, [id]);
}

/** The type used when a booking names none: the first active type of that category. */
export async function defaultLessonKind(tx: Tx, category: LessonCategory = "practical") {
  return one<LessonKind>(tx, `SELECT ${COLS} FROM lesson_kinds WHERE is_active AND category = $1 ORDER BY position, created_at LIMIT 1`, [category]);
}

/** The types a student can choose from when booking online (in order). */
export async function studentBookableKinds(tx: Tx) {
  return listLessonKinds(tx, { studentBookable: true });
}

const DEFAULTS: { category: LessonCategory; en: string; nl: string; ar: string }[] = [
  { category: "practical", en: "Driving lesson", nl: "Rijles", ar: "درس قيادة" },
  { category: "exam_prep", en: "Exam training", nl: "Examentraining", ar: "تدريب للامتحان" },
  { category: "exam", en: "Practical exam", nl: "Praktijkexamen", ar: "امتحان عملي" },
  { category: "assessment", en: "Trial lesson", nl: "Proefles", ar: "درس تجريبي" },
];

/** A new school starts with four ready-made types in its own language; it can rename, add or archive them. */
export async function seedDefaultLessonKinds(tx: Tx, schoolId: string, locale: string, minutes: number, priceCents: number) {
  const lang = locale === "nl" || locale === "ar" ? locale : "en";
  let pos = 1;
  for (const d of DEFAULTS) {
    await tx.query(
      `INSERT INTO lesson_kinds (school_id, name, category, minutes, price_cents, student_bookable, position) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [schoolId, d[lang], d.category, minutes, priceCents, d.category === "practical", pos++],
    );
  }
}

function assertOwner(p: Principal) {
  if (p.type !== "user" || !can(p.actor.role, "pricing:write")) throw new ForbiddenError("Only the school owner can change lesson types and prices.");
}

export const lessonKindSchema = z.object({
  name: z.string().trim().min(1, "Give the lesson type a name.").max(60),
  category: z.enum(["practical", "exam_prep", "exam", "assessment"]).default("practical"),
  minutes: z.number().int().min(15).max(480),
  priceCents: z.number().int().min(0).max(1_000_000),
  studentBookable: z.boolean().default(false),
});

async function nameTaken(tx: Tx, name: string, exceptId: string | null) {
  const hit = await one<{ id: string }>(
    tx,
    `SELECT id FROM lesson_kinds WHERE is_active AND lower(btrim(name)) = lower(btrim($1)) AND ($2::uuid IS NULL OR id <> $2)`,
    [name, exceptId],
  );
  if (hit) throw new ConflictError("There is already a lesson type with this name.", "lesson_kind_name_taken");
}

export async function createLessonKind(tx: Tx, p: Principal, raw: z.input<typeof lessonKindSchema>) {
  assertOwner(p);
  const input = lessonKindSchema.parse(raw);
  await nameTaken(tx, input.name, null);
  const next = (await one<{ n: number }>(tx, `SELECT COALESCE(max(position), 0) + 1 AS n FROM lesson_kinds`))!.n;
  const kind = (await one<LessonKind>(
    tx,
    `INSERT INTO lesson_kinds (school_id, name, category, minutes, price_cents, student_bookable, position)
     VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING ${COLS}`,
    [p.schoolId, input.name, input.category, input.minutes, input.priceCents, input.studentBookable, next],
  ))!;
  await audit(tx, p, "lesson_kind.created", "lesson_kind", kind.id, { name: kind.name, minutes: kind.minutes, price_cents: kind.price_cents });
  return kind;
}

/**
 * Saves a type. With applyToUpcoming, upcoming unbilled lessons of this type
 * whose price was not set by hand get the new price (their length stays).
 * Upcoming lessons of this type follow a rename, so the calendar never shows
 * two names for one type; past lessons keep the name they were given.
 */
export async function updateLessonKind(tx: Tx, p: Principal, id: string, raw: z.input<typeof lessonKindSchema>, opts: { applyToUpcoming?: boolean } = {}) {
  assertOwner(p);
  const input = lessonKindSchema.parse(raw);
  const before = await getLessonKind(tx, id);
  if (!before) throw new NotFoundError("Lesson type");
  if (before.category === "exam" && input.category !== "exam") {
    const used = await one<{ n: number }>(tx, `SELECT count(*)::int AS n FROM lessons l JOIN cbr_exams e ON e.lesson_id = l.id WHERE l.lesson_kind_id = $1`, [id]);
    if (used && used.n > 0) throw new ValidationError("This type is used for CBR exam days, so it must stay an exam.");
  }
  await nameTaken(tx, input.name, id);
  await tx.query(
    `UPDATE lesson_kinds SET name = $2, category = $3, minutes = $4, price_cents = $5, student_bookable = $6 WHERE id = $1`,
    [id, input.name, input.category, input.minutes, input.priceCents, input.studentBookable],
  );
  if (before.name !== input.name) {
    await tx.query(
      `UPDATE lessons SET lesson_name = $2 WHERE lesson_kind_id = $1 AND status IN ('scheduled','confirmed') AND start_time > now()`,
      [id, input.name],
    );
  }
  let updated = 0;
  if (opts.applyToUpcoming) {
    const upcoming = await many<{ id: string; start_time: Date; end_time: Date; price_cents: number }>(
      tx,
      `SELECT id, start_time, end_time, price_cents FROM lessons
        WHERE lesson_kind_id = $1 AND status IN ('scheduled','confirmed') AND start_time > now() AND NOT price_overridden AND payment_status = 'not_required'
        FOR UPDATE`,
      [id],
    );
    for (const l of upcoming) {
      const price = kindPrice({ minutes: input.minutes, price_cents: input.priceCents }, Math.round((l.end_time.getTime() - l.start_time.getTime()) / 60000));
      if (price !== l.price_cents) {
        await tx.query(`UPDATE lessons SET price_cents = $2 WHERE id = $1`, [l.id, price]);
        updated++;
      }
    }
  }
  await audit(tx, p, "lesson_kind.updated", "lesson_kind", id, {
    before: { name: before.name, minutes: before.minutes, price_cents: before.price_cents, category: before.category },
    after: { name: input.name, minutes: input.minutes, price_cents: input.priceCents, category: input.category },
    upcoming_updated: updated,
  });
  return { updated };
}

/** Archive hides a type from booking; lessons already booked with it keep their name. */
export async function setLessonKindActive(tx: Tx, p: Principal, id: string, active: boolean) {
  assertOwner(p);
  const kind = await getLessonKind(tx, id);
  if (!kind) throw new NotFoundError("Lesson type");
  if (!active && kind.category === "practical") {
    const others = await one<{ n: number }>(tx, `SELECT count(*)::int AS n FROM lesson_kinds WHERE is_active AND category = 'practical' AND id <> $1`, [id]);
    if (!others?.n) throw new ValidationError("Keep at least one normal driving lesson type.");
  }
  if (active) await nameTaken(tx, kind.name, id);
  await tx.query(`UPDATE lesson_kinds SET is_active = $2 WHERE id = $1`, [id, active]);
  await audit(tx, p, active ? "lesson_kind.restored" : "lesson_kind.archived", "lesson_kind", id, { name: kind.name });
}

/** Moves a type one place up or down in the list (the first bookable type is the students' default). */
export async function moveLessonKind(tx: Tx, p: Principal, id: string, dir: "up" | "down") {
  assertOwner(p);
  const list = await listLessonKinds(tx);
  const i = list.findIndex((k) => k.id === id);
  const j = dir === "up" ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j]!, list[i]!];
  for (const [n, k] of list.entries()) await tx.query(`UPDATE lesson_kinds SET position = $2 WHERE id = $1`, [k.id, n + 1]);
}
