import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closePools, many, one, withPlatform, withTenant } from "@/lib/db";
import { hashPassword } from "@/lib/crypto";
import type { SchoolActor } from "@/lib/rbac";
import { bookLesson, cancelLesson } from "@/server/services/lessons";
import { applyRetention, deleteOwnStudentAccount, withdrawOwnDeletionRequest } from "@/server/services/privacy";
import { createStudent } from "@/server/services/students";
import { asUser, createFixture, slotAt, type Fixture } from "./helpers";

/** App-store rule: a student deletes their own account in the app. */
let f: Fixture;
const PASSWORD = "correct horse battery";

async function studentWithLogin(name: string): Promise<SchoolActor> {
  const hash = await hashPassword(PASSWORD);
  return withTenant(f.schoolId, async (tx) => {
    const s = await createStudent(tx, f.owner, { firstName: name, lastName: "Tester", email: `${name.toLowerCase()}-${Date.now()}@example.com`, phone: `+3162${String(Math.floor(Math.random() * 1e7)).padStart(7, "0")}` });
    const u = (await one<{ user_id: string }>(tx, `SELECT user_id FROM students WHERE id = $1`, [s.id]))!;
    await tx.query(`UPDATE users SET status = 'active', password_hash = $2 WHERE id = $1`, [u.user_id, hash]);
    return { userId: u.user_id, role: "student", schoolId: f.schoolId, email: "x@example.com", instructorId: null, studentId: s.id };
  });
}

const schoolMails = (studentNumberOrName: string) =>
  withTenant(f.schoolId, (tx) => many<{ payload: Record<string, unknown> }>(tx, `SELECT payload FROM notifications WHERE type = 'account_deletion' AND payload->>'student_name' LIKE $1`, [`${studentNumberOrName}%`]));

beforeAll(async () => {
  f = await createFixture();
});
afterAll(closePools);

describe("student deletes their own account", () => {
  it("asks for the right password", async () => {
    const a = await studentWithLogin("Wrongpw");
    await expect(withTenant(f.schoolId, (tx) => deleteOwnStudentAccount(tx, asUser(a), "not my password"))).rejects.toThrow(/password/i);
    const s = await withTenant(f.schoolId, (tx) => one<{ erased_at: Date | null; deletion_requested_at: Date | null }>(tx, `SELECT erased_at, deletion_requested_at FROM students WHERE id = $1`, [a.studentId]));
    expect(s).toEqual({ erased_at: null, deletion_requested_at: null });
  });

  it("only works for a student's own account", async () => {
    await expect(withTenant(f.schoolId, (tx) => deleteOwnStudentAccount(tx, asUser(f.instructorActor), PASSWORD))).rejects.toThrow(/not allowed/i);
    await expect(withTenant(f.schoolId, (tx) => deleteOwnStudentAccount(tx, f.owner, PASSWORD))).rejects.toThrow(/not allowed/i);
  });

  it("with nothing open, erases at once, ends sign-in and tells the school", async () => {
    const a = await studentWithLogin("Erasenow");
    const r = await withTenant(f.schoolId, (tx) => deleteOwnStudentAccount(tx, asUser(a), PASSWORD));
    expect(r).toEqual({ erased: true });
    const s = await withTenant(f.schoolId, (tx) => one<{ first_name: string; email: string | null; erased_at: Date | null; user_id: string | null }>(tx, `SELECT first_name, email, erased_at, user_id FROM students WHERE id = $1`, [a.studentId]));
    expect(s!.erased_at).not.toBeNull();
    expect(s!.email).toBeNull();
    expect(s!.user_id).toBeNull();
    const u = await withPlatform((tx) => one<{ status: string; password_hash: string | null }>(tx, `SELECT status, password_hash FROM users WHERE id = $1`, [a.userId]));
    expect(u).toEqual({ status: "disabled", password_hash: null });
    const mails = await schoolMails("Erasenow");
    expect(mails.length).toBe(1);
    expect(mails[0]!.payload.erased).toBe(true);
    const logged = await withTenant(f.schoolId, (tx) => many(tx, `SELECT 1 FROM audit_logs WHERE action = 'student.erased' AND entity_id = $1`, [a.studentId]));
    expect(logged.length).toBe(1);
  });

  it("with a lesson planned, records the request once, and the nightly job erases it after the lesson is cancelled", async () => {
    const a = await studentWithLogin("Later");
    const lesson = await withTenant(f.schoolId, (tx) => bookLesson(tx, f.owner, { studentId: a.studentId!, slot: slotAt(f, 21, 10), bookedVia: "staff" }));
    const r = await withTenant(f.schoolId, (tx) => deleteOwnStudentAccount(tx, asUser(a), PASSWORD));
    expect(r).toEqual({ erased: false, upcoming: 1, openPayments: 0 });
    await withTenant(f.schoolId, (tx) => deleteOwnStudentAccount(tx, asUser(a), PASSWORD)); // asked twice: still one e-mail
    const mails = await schoolMails("Later");
    expect(mails.length).toBe(1);
    expect(mails[0]!.payload).toMatchObject({ erased: false, upcoming: 1, open_payments: 0 });

    await applyRetention();
    const before = await withTenant(f.schoolId, (tx) => one<{ erased_at: Date | null; deletion_requested_at: Date | null }>(tx, `SELECT erased_at, deletion_requested_at FROM students WHERE id = $1`, [a.studentId]));
    expect(before!.erased_at).toBeNull();
    expect(before!.deletion_requested_at).not.toBeNull();

    await withTenant(f.schoolId, (tx) => cancelLesson(tx, f.owner, lesson.id, "student left"));
    await applyRetention();
    const after = await withTenant(f.schoolId, (tx) => one<{ erased_at: Date | null }>(tx, `SELECT erased_at FROM students WHERE id = $1`, [a.studentId]));
    expect(after!.erased_at).not.toBeNull();
    const reason = await withTenant(f.schoolId, (tx) => one<{ changes: { reason?: string } }>(tx, `SELECT changes FROM audit_logs WHERE action = 'student.erased' AND entity_id = $1`, [a.studentId]));
    expect(reason!.changes.reason).toMatch(/student in the app/);
  });

  it("the student can take the request back before it runs", async () => {
    const a = await studentWithLogin("Keep");
    await withTenant(f.schoolId, (tx) => bookLesson(tx, f.owner, { studentId: a.studentId!, slot: slotAt(f, 22, 11), bookedVia: "staff" }));
    await withTenant(f.schoolId, (tx) => deleteOwnStudentAccount(tx, asUser(a), PASSWORD));
    await withTenant(f.schoolId, (tx) => withdrawOwnDeletionRequest(tx, asUser(a)));
    const s = await withTenant(f.schoolId, (tx) => one<{ deletion_requested_at: Date | null }>(tx, `SELECT deletion_requested_at FROM students WHERE id = $1`, [a.studentId]));
    expect(s!.deletion_requested_at).toBeNull();
  });
});
