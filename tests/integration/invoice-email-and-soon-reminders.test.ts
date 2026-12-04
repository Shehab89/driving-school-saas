import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closePools, many, one, withPlatform, withTenant } from "@/lib/db";
import { ConsoleEmailProvider, setEmailProvider } from "@/server/email/provider";
import { deliverNotifications, scheduleLessonReminders, scheduleSoonReminders } from "@/server/jobs";
import { bookLesson, completeLesson } from "@/server/services/lessons";
import { recordManualPayment } from "@/server/services/billing";
import { emailInvoiceToStudent } from "@/server/services/invoices";
import { salesJournal } from "@/server/services/bookkeeping";
import { updateStudentPrefs, updateUserPrefs } from "@/server/services/notification-prefs";
import { asUser, createFixture, setLessonTime, slotAt, type Fixture } from "./helpers";

let f: Fixture;
let email: ConsoleEmailProvider;

async function drain() {
  setEmailProvider(new ConsoleEmailProvider());
  while ((await deliverNotifications()).claimed > 0);
}
async function send() {
  email = new ConsoleEmailProvider();
  setEmailProvider(email);
  while ((await deliverNotifications()).claimed > 0);
  return email.sent;
}
const rowsFor = (lessonId: string) =>
  withPlatform((tx) => many<{ type: string; channel: string; to_address: string }>(tx, `SELECT type, channel, to_address FROM notifications WHERE lesson_id = $1 ORDER BY created_at, type`, [lessonId]));

beforeAll(async () => {
  f = await createFixture();
  await withTenant(f.schoolId, (tx) =>
    tx.query(`UPDATE school_settings SET vat_number = 'NL001234567B01', chamber_of_commerce_number = '12345678', iban = 'NL91ABNA0417164300', payment_mode = 'after_lesson', auto_payment_request = true`),
  );
});
afterAll(closePools);

describe("invoice by e-mail", () => {
  let invoiceId: string;

  it("the payment request after a lesson carries the invoice as a PDF", async () => {
    await drain();
    const lesson = await withTenant(f.schoolId, (tx) => bookLesson(tx, f.owner, { studentId: f.studentId, slot: slotAt(f, 1, 10), bookedVia: "staff" }));
    const past = new Date(Date.now() - 2 * 3600_000);
    await setLessonTime(f, lesson.id, past, new Date(past.getTime() + 3600_000));
    await withTenant(f.schoolId, (tx) => completeLesson(tx, f.owner, lesson.id));
    const sent = (await send()).filter((m) => m.subject.startsWith("Lesson completed"));
    expect(sent).toHaveLength(1);
    const pdf = sent[0]!.attachments?.[0];
    expect(pdf?.contentType).toBe("application/pdf");
    expect(pdf?.filename).toMatch(/^Factuur-\d{4}-\d{5}\.pdf$/);
    expect(pdf?.content.subarray(0, 8).toString("latin1")).toBe("%PDF-1.4");
    expect(pdf?.content.toString("latin1")).toContain("KvK 12345678");
    expect(sent[0]!.html).toContain("NL001234567B01");
    expect(sent[0]!.text).toMatch(/Btw 21%/);
    invoiceId = (await withTenant(f.schoolId, (tx) => one<{ id: string }>(tx, `SELECT invoice_id AS id FROM invoice_items WHERE lesson_id = $1`, [lesson.id])))!.id;
    const inv = await withTenant(f.schoolId, (tx) => one<{ emailed_at: Date | null }>(tx, `SELECT emailed_at FROM invoices WHERE id = $1`, [invoiceId]));
    expect(inv!.emailed_at).not.toBeNull();
  });

  it("the school gets one PDF copy of each invoice, and can switch it off", async () => {
    const copies = await withPlatform((tx) => many<{ to_address: string; status: string }>(tx, `SELECT to_address, status FROM notifications WHERE type = 'invoice_copy' AND payload->>'invoice_id' = $1`, [invoiceId]));
    expect(copies).toHaveLength(1);
    // The test school has no e-mail address of its own, so the copy goes to the owner.
    expect(copies[0]!.to_address).toBe(f.ownerActor.email);
    await withTenant(f.schoolId, (tx) => tx.query(`UPDATE school_settings SET invoice_copy_email = 'boekhouding@example.com'`));
    const ledger = await withTenant(f.schoolId, (tx) => salesJournal(tx, { from: "2000-01-01", to: "2100-01-01", timezone: "Europe/Amsterdam" }));
    expect(ledger.some((r) => r.id === invoiceId)).toBe(true);
  });

  it("the receipt carries the invoice marked as paid", async () => {
    const pay = (await withTenant(f.schoolId, (tx) => one<{ id: string }>(tx, `SELECT id FROM payments WHERE invoice_id = $1`, [invoiceId])))!;
    await withTenant(f.schoolId, (tx) => recordManualPayment(tx, f.owner, pay.id, "cash in the car", "cash"));
    const sentNow = await send();
    const receipt = sentNow.find((m) => m.subject.startsWith("Payment received"))!;
    // The copy was sent with the payment request; paying does not send another.
    expect(sentNow.filter((m) => m.subject.startsWith("Copy of invoice"))).toHaveLength(0);
    expect(receipt.attachments?.[0]?.content.toString("latin1")).toContain("(BETAALD op");
  });

  it("staff can e-mail an invoice again; students and instructors cannot", async () => {
    const r = await withTenant(f.schoolId, (tx) => emailInvoiceToStudent(tx, f.owner, invoiceId));
    expect(r.queued).toBe(true);
    const again = await withTenant(f.schoolId, (tx) => emailInvoiceToStudent(tx, f.owner, invoiceId));
    expect(again.queued).toBe(false); // double click within a minute
    const sent = (await send()).filter((m) => m.subject.startsWith("Invoice "));
    expect(sent).toHaveLength(1);
    expect(sent[0]!.attachments).toHaveLength(1);
    await expect(withTenant(f.schoolId, (tx) => emailInvoiceToStudent(tx, asUser(f.studentActor), invoiceId))).rejects.toThrow(/not allowed/i);
    await expect(withTenant(f.schoolId, (tx) => emailInvoiceToStudent(tx, asUser(f.instructorActor), invoiceId))).rejects.toThrow(/not allowed/i);
  });

  it("a new invoice's copy goes to the address the school chose, with the PDF; none when switched off", async () => {
    await drain();
    const lesson = await withTenant(f.schoolId, (tx) => bookLesson(tx, f.owner, { studentId: f.studentId, slot: slotAt(f, 2, 11), bookedVia: "staff" }));
    const past = new Date(Date.now() - 5 * 3600_000);
    await setLessonTime(f, lesson.id, past, new Date(past.getTime() + 3600_000));
    await withTenant(f.schoolId, (tx) => completeLesson(tx, f.owner, lesson.id));
    const copy = (await send()).find((m) => m.subject.startsWith("Copy of invoice"))!;
    expect(copy.to).toBe("boekhouding@example.com");
    expect(copy.attachments?.[0]?.contentType).toBe("application/pdf");

    await withTenant(f.schoolId, (tx) => tx.query(`UPDATE school_settings SET invoice_copy = false`));
    const l2 = await withTenant(f.schoolId, (tx) => bookLesson(tx, f.owner, { studentId: f.studentId, slot: slotAt(f, 2, 13), bookedVia: "staff" }));
    const p2 = new Date(Date.now() - 9 * 3600_000);
    await setLessonTime(f, l2.id, p2, new Date(p2.getTime() + 3600_000));
    await withTenant(f.schoolId, (tx) => completeLesson(tx, f.owner, l2.id));
    expect((await send()).filter((m) => m.subject.startsWith("Copy of invoice"))).toHaveLength(0);
    await withTenant(f.schoolId, (tx) => tx.query(`UPDATE school_settings SET invoice_copy = true`));
  });

  it("another school cannot e-mail it (RLS)", async () => {
    const g = await createFixture();
    await expect(withTenant(g.schoolId, (tx) => emailInvoiceToStudent(tx, g.owner, invoiceId))).rejects.toThrow(/not found/i);
  });
});

describe("reminder 30 minutes before the lesson", () => {
  async function lessonInMinutes(day: number, minutes: number) {
    const lesson = await withTenant(f.schoolId, (tx) => bookLesson(tx, f.owner, { studentId: f.studentId, slot: slotAt(f, day, 9), bookedVia: "staff" }));
    const start = new Date(Date.now() + minutes * 60_000);
    // 8-minute test lessons so the ones below never overlap.
    await setLessonTime(f, lesson.id, start, new Date(start.getTime() + 8 * 60_000));
    return lesson.id;
  }

  it("goes to the student and the instructor once, and replaces the day-ahead reminder", async () => {
    await drain();
    const id = await lessonInMinutes(3, 25);
    expect(await scheduleSoonReminders()).toBeGreaterThanOrEqual(1);
    await scheduleSoonReminders();
    await scheduleLessonReminders();
    const rows = (await rowsFor(id)).filter((r) => r.type !== "lesson_booked");
    expect(rows.map((r) => r.type).sort()).toEqual(["instructor_lesson_soon", "lesson_starting_soon"]);
    const sent = await send();
    const toStudent = sent.find((m) => m.subject.startsWith("Your driving lesson starts in"))!;
    const toInstructor = sent.find((m) => m.subject.startsWith("In "))!;
    expect(toStudent.subject).toMatch(/2[45] minutes/);
    expect(toInstructor.to).toMatch(/^john-/);
    expect(toInstructor.text).toContain("Anna Jansen");
  });

  it("is not sent for lessons further away, and not when the school turned it off", async () => {
    const later = await lessonInMinutes(4, 90);
    await scheduleSoonReminders();
    expect((await rowsFor(later)).filter((r) => r.type === "lesson_starting_soon")).toEqual([]);

    await withTenant(f.schoolId, (tx) => tx.query(`UPDATE school_settings SET soon_reminder_minutes = 0`));
    const off = await lessonInMinutes(5, 14);
    await scheduleSoonReminders();
    expect((await rowsFor(off)).filter((r) => r.type.includes("soon"))).toEqual([]);
    await withTenant(f.schoolId, (tx) => tx.query(`UPDATE school_settings SET soon_reminder_minutes = 30`));
  });

  it("follows the student's reminder choice and the instructor's switch", async () => {
    await withTenant(f.schoolId, async (tx) => {
      await updateStudentPrefs(tx, asUser(f.studentActor), f.studentId, { reminders: { email: false, whatsapp: false }, lesson_updates: { email: true, whatsapp: false } });
      await updateUserPrefs(tx, asUser(f.instructorActor), { lesson_soon: false });
    });
    const id = await lessonInMinutes(6, 4);
    await scheduleSoonReminders();
    expect((await rowsFor(id)).filter((r) => r.type.includes("soon"))).toEqual([]);
    // The switch on one screen does not reset the other e-mail setting.
    const prefs = await withTenant(f.schoolId, (tx) => one<{ notification_prefs: { handoff: boolean; lesson_soon: boolean } }>(tx, `SELECT notification_prefs FROM users WHERE id = $1`, [f.instructorActor.userId]));
    expect(prefs!.notification_prefs).toEqual({ handoff: true, lesson_soon: false });
    const handled = await withPlatform((tx) => one<{ soon_reminder_handled_at: Date | null }>(tx, `SELECT soon_reminder_handled_at FROM lessons WHERE id = $1`, [id]));
    expect(handled!.soon_reminder_handled_at).not.toBeNull();
  });
});
