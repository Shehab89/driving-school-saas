import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DateTime } from "luxon";
import { closePools, many, one, withPlatform, withTenant } from "@/lib/db";
import { recordManualPayment } from "@/server/services/billing";
import { saveLessonFeedback } from "@/server/services/feedback";
import { bookLesson, completeLesson } from "@/server/services/lessons";
import { createPackage, purchasePackage } from "@/server/services/packages";
import { deleteSchoolData, exportSchoolData, platformExportSchoolData, toCsv } from "@/server/services/school-data";
import { setSchoolStatus } from "@/server/services/schools";
import { asUser, createFixture, setLessonTime, slotAt, type Fixture } from "./helpers";

let f: Fixture;
let other: Fixture;
let slug: string;

/** Names of the files inside a stored (uncompressed) ZIP, read from its central directory. */
function zipNames(buf: Buffer): string[] {
  const names: string[] = [];
  for (let i = 0; i < buf.length - 46; i++) {
    if (buf.readUInt32LE(i) === 0x02014b50) {
      const len = buf.readUInt16LE(i + 28);
      names.push(buf.subarray(i + 46, i + 46 + len).toString("utf8"));
    }
  }
  return names;
}

beforeAll(async () => {
  f = await createFixture();
  other = await createFixture();
  slug = (await withPlatform((tx) => one<{ slug: string }>(tx, `SELECT slug FROM schools WHERE id = $1`, [f.schoolId])))!.slug;
  // A school with real history: a completed lesson with feedback, a paid package with an invoice and credit ledger rows.
  const l = await withTenant(f.schoolId, (tx) => bookLesson(tx, f.owner, { studentId: f.studentId, slot: slotAt(f, 3, 9), bookedVia: "staff" }));
  const start = DateTime.now().minus({ days: 2 }).startOf("hour");
  await setLessonTime(f, l.id, start.toJSDate(), start.plus({ hours: 1 }).toJSDate());
  await withTenant(f.schoolId, (tx) => completeLesson(tx, f.owner, l.id, { paymentRequired: false }));
  await withTenant(f.schoolId, (tx) => saveLessonFeedback(tx, asUser(f.instructorActor), l.id, { strengths: "Good", instructorNotes: "note", overallRating: 4 }));
  const pkg = await withTenant(f.schoolId, (tx) => createPackage(tx, f.owner, { name: "Five", lessonCount: 5, priceCents: 30000 }));
  await withTenant(f.schoolId, async (tx) => {
    const r = await purchasePackage(tx, f.owner, { studentId: f.studentId, packageId: pkg.id });
    await recordManualPayment(tx, f.owner, r.paymentId, "cash");
  });
  await withTenant(f.schoolId, (tx) => bookLesson(tx, f.owner, { studentId: f.studentId, slot: slotAt(f, 5, 10), bookedVia: "staff" }));
});
afterAll(closePools);

describe("CSV", () => {
  it("quotes separators, keeps UTF-8 and defuses spreadsheet formulas", () => {
    const csv = toCsv(["a", "b"], [{ a: 'x, "y"', b: "=HYPERLINK(1)" }, { a: "علي", b: -5 }]);
    expect(csv.startsWith("\ufeff")).toBe(true);
    expect(csv).toContain('"x, ""y"""');
    expect(csv).toContain("'=HYPERLINK(1)");
    expect(csv).toContain("علي,-5");
  });
});

describe("export of the whole school", () => {
  it("holds every table of this school and the invoice PDFs, without secrets or other schools' rows", async () => {
    const out = await withTenant(f.schoolId, (tx) => exportSchoolData(tx, f.schoolId));
    const names = zipNames(out.data);
    expect(names[0]).toBe("LEESMIJ-README.txt");
    for (const t of ["schools", "students", "lessons", "invoices", "payments", "lesson_feedback", "users", "audit_logs", "student_credit_ledger"]) {
      expect(names).toContain(`data/${t}.csv`);
    }
    expect(names.some((n) => n.startsWith("facturen/") && n.endsWith(".pdf"))).toBe(true);
    expect(out.counts.lessons).toBe(2);
    expect(out.counts.students).toBe(1);
    const text = out.data.toString("utf8");
    expect(text).not.toMatch(/password_hash|token_hash|pay_token|access_token_encrypted/);
    const otherStudent = (await withTenant(other.schoolId, (tx) => one<{ last_name: string }>(tx, `SELECT last_name FROM students`)))!.last_name;
    expect(text).not.toContain(otherStudent);
  });

  it("the platform admin can export only a closed school", async () => {
    const admin = (await withTenant(f.schoolId, (tx) => one<{ id: string }>(tx, `SELECT id FROM users WHERE role = 'school_owner'`)))!.id;
    await expect(platformExportSchoolData(f.schoolId, admin)).rejects.toThrow(/close the school first/i);
  });
});

describe("deleting a school at the end of the contract", () => {
  it("is refused while the school is open, and without the exact web address or a reason", async () => {
    await expect(deleteSchoolData(f.schoolId, f.ownerActor.userId, { confirmSlug: slug, reason: "contract ended" })).rejects.toThrow(/closed school/i);
    await setSchoolStatus(f.schoolId, "closed", f.ownerActor.userId);
    const closed = await withPlatform((tx) => one<{ closed_at: Date | null }>(tx, `SELECT closed_at FROM schools WHERE id = $1`, [f.schoolId]));
    expect(closed!.closed_at).not.toBeNull();
    await expect(deleteSchoolData(f.schoolId, f.ownerActor.userId, { confirmSlug: "wrong", reason: "contract ended" })).rejects.toThrow(/web address/i);
    await expect(deleteSchoolData(f.schoolId, f.ownerActor.userId, { confirmSlug: slug, reason: " " })).rejects.toThrow(/reason/i);
  });

  it("after closing, the platform export works and is logged", async () => {
    const out = await platformExportSchoolData(f.schoolId, f.ownerActor.userId);
    expect(out.counts.students).toBe(1);
    const logged = await withPlatform((tx) => many(tx, `SELECT 1 FROM audit_logs WHERE school_id = $1 AND action = 'school.data_exported'`, [f.schoolId]));
    expect(logged).toHaveLength(1);
  });

  it("removes every row of the school, leaves other schools alone, and keeps a record without personal data", async () => {
    const before = await withPlatform((tx) => one<{ n: number }>(tx, `SELECT count(*)::int AS n FROM students WHERE school_id = $1`, [other.schoolId]));
    const r = await deleteSchoolData(f.schoolId, f.ownerActor.userId, { confirmSlug: slug.toUpperCase(), reason: "Contract ended, export sent" });
    expect(r.counts.students).toBe(1);
    expect(r.counts.lessons).toBe(2);

    const tables = await withPlatform((tx) =>
      many<{ table_name: string }>(tx, `SELECT table_name FROM information_schema.columns WHERE table_schema = 'public' AND column_name = 'school_id' AND table_name <> 'school_deletions'`),
    );
    for (const { table_name } of tables) {
      const left = await withPlatform((tx) => one<{ n: number }>(tx, `SELECT count(*)::int AS n FROM "${table_name}" WHERE school_id = $1`, [f.schoolId]));
      expect([table_name, left!.n]).toEqual([table_name, 0]);
    }
    expect(await withPlatform((tx) => one(tx, `SELECT 1 FROM schools WHERE id = $1`, [f.schoolId]))).toBeNull();
    const after = await withPlatform((tx) => one<{ n: number }>(tx, `SELECT count(*)::int AS n FROM students WHERE school_id = $1`, [other.schoolId]));
    expect(after!.n).toBe(before!.n);

    const rec = await withPlatform((tx) => one<{ slug: string; reason: string; row_counts: Record<string, number> }>(tx, `SELECT slug, reason, row_counts FROM school_deletions WHERE school_id = $1`, [f.schoolId]));
    expect(rec).toMatchObject({ slug, reason: "Contract ended, export sent" });
    expect(rec!.row_counts.students).toBe(1);
  });

  it("the deletion record cannot be changed by the app", async () => {
    await expect(withPlatform((tx) => tx.query(`DELETE FROM school_deletions`))).rejects.toThrow(/permission denied/i);
    await expect(withTenant(other.schoolId, (tx) => tx.query(`SELECT * FROM school_deletions`))).rejects.toThrow(/permission denied/i);
  });
});
