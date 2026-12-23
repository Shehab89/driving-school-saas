import { one, type Tx } from "@/lib/db";
import { categoryOf, hasWhatsAppConsent, parseStudentPrefs, parseUserPrefs } from "./notification-prefs";
import { PUSH_TYPES } from "../push/texts";
import { hasPushDevice } from "../push/devices";

export type NotificationType =
  | "student_welcome"
  | "user_invite"
  | "lesson_booked"
  | "lesson_reminder"
  | "lesson_rescheduled"
  | "lesson_cancelled"
  | "lesson_completed_payment_request"
  | "payment_succeeded"
  | "payment_overdue"
  | "reschedule_request_received"
  | "handoff_requested"
  | "whatsapp_link_code"
  | "feedback_received"
  | "password_reset"
  | "password_changed"
  | "booking_payment_request"
  | "package_payment_request"
  | "payment_failed"
  | "payment_refunded"
  | "payment_disputed"
  | "slot_opened"
  | "announcement"
  | "invoice_sent"
  | "lesson_starting_soon"
  | "instructor_lesson_soon"
  | "invoice_copy"
  | "account_deletion";

/** E-mails that issue an invoice to a student; the school gets one PDF copy of each invoice (see invoiceCopy). */
const INVOICE_ISSUING_TYPES: NotificationType[] = ["lesson_completed_payment_request", "booking_payment_request", "package_payment_request", "invoice_sent", "payment_succeeded"];

export interface EnqueueArgs {
  /** NULL only for platform-level accounts (SaaS admins). */
  schoolId: string | null;
  type: NotificationType;
  channel?: "email" | "whatsapp";
  to: string | null | undefined;
  studentId?: string | null;
  userId?: string | null;
  lessonId?: string | null;
  paymentId?: string | null;
  payload?: Record<string, unknown>;
  dedupeKey?: string;
  scheduledFor?: Date;
}

/**
 * Transactional outbox: the notification row is written in the same
 * transaction as the business change, and a worker delivers it afterwards
 * (src/server/jobs/notification-worker.ts). If the transaction rolls back,
 * no e-mail is sent; if the provider is down, the worker retries.
 */
export async function enqueueNotification(tx: Tx, a: EnqueueArgs): Promise<string | null> {
  const id = await enqueueMessages(tx, a);
  if (a.schoolId && PUSH_TYPES.includes(a.type) && !a.channel?.startsWith("whatsapp")) await enqueuePush(tx, a);
  return id;
}

/**
 * Also to the phone app (push), for the lesson messages in PUSH_TYPES, when the
 * recipient has the app with notifications allowed. On top of e-mail, not instead of it.
 */
async function enqueuePush(tx: Tx, a: EnqueueArgs) {
  const userId = a.userId ?? (a.studentId ? (await one<{ user_id: string | null }>(tx, `SELECT user_id FROM students WHERE id = $1`, [a.studentId]))?.user_id : null);
  if (!userId || !(await hasPushDevice(tx, userId))) return;
  // The instructor's "lesson in 30 minutes" switch covers the push too.
  if (a.type === "instructor_lesson_soon") {
    const u = await one<{ notification_prefs: unknown }>(tx, `SELECT notification_prefs FROM users WHERE id = $1`, [userId]);
    if (u && !parseUserPrefs(u.notification_prefs).lesson_soon) return;
  }
  await insertNotification(tx, { ...a, userId }, "push", userId, a.dedupeKey && `${a.dedupeKey}:push`);
}

async function enqueueMessages(tx: Tx, a: EnqueueArgs): Promise<string | null> {
  if (a.schoolId && INVOICE_ISSUING_TYPES.includes(a.type) && typeof a.payload?.invoice_id === "string") {
    await invoiceCopy(tx, a.schoolId, a.payload.invoice_id);
  }
  // Student messages that the student can configure: pick channels from their preferences.
  const category = a.studentId && !a.channel && a.schoolId ? categoryOf(a.type) : null;
  if (category) {
    const s = await one<{ phone_e164: string | null; notification_prefs: unknown; whatsapp_opt_in_at: Date | null; whatsapp_opt_out_at: Date | null; has_template: boolean | null }>(
      tx,
      `SELECT st.phone_e164, st.notification_prefs, st.whatsapp_opt_in_at, st.whatsapp_opt_out_at,
              (SELECT wa.templates ? $2 FROM whatsapp_accounts wa WHERE wa.status = 'active') AS has_template
         FROM students st WHERE st.id = $1`,
      [a.studentId, a.type],
    );
    if (s) {
      const pref = parseStudentPrefs(s.notification_prefs)[category];
      const whatsapp = pref.whatsapp && Boolean(s.phone_e164) && Boolean(s.has_template) && hasWhatsAppConsent(s.whatsapp_opt_in_at, s.whatsapp_opt_out_at);
      // WhatsApp chosen but not possible (no consent / number / template): fall back to e-mail.
      const email = pref.email || (pref.whatsapp && !whatsapp);
      const ids = [
        email ? await insertNotification(tx, a, "email", a.to, a.dedupeKey) : null,
        whatsapp ? await insertNotification(tx, a, "whatsapp", s.phone_e164, a.dedupeKey && `${a.dedupeKey}:wa`) : null,
      ];
      return ids.find(Boolean) ?? null;
    }
  }
  // Staff can switch off "a WhatsApp chat needs you" e-mails, and instructors the "lesson in 30 minutes" e-mail.
  if ((a.type === "handoff_requested" || a.type === "instructor_lesson_soon") && a.userId) {
    const u = await one<{ notification_prefs: unknown }>(tx, `SELECT notification_prefs FROM users WHERE id = $1`, [a.userId]);
    const prefs = u ? parseUserPrefs(u.notification_prefs) : null;
    if (prefs && !(a.type === "handoff_requested" ? prefs.handoff : prefs.lesson_soon)) return null;
  }
  return insertNotification(tx, a, a.channel ?? "email", a.to, a.dedupeKey);
}

async function insertNotification(tx: Tx, a: EnqueueArgs, channel: "email" | "whatsapp" | "push", to: string | null | undefined, dedupeKey: string | undefined) {
  if (!to) return null; // recipient has no address on file
  const r = await tx.query<{ id: string }>(
    `INSERT INTO notifications (school_id, type, channel, to_address, recipient_student_id, recipient_user_id,
                                lesson_id, payment_id, payload, dedupe_key, scheduled_for)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,COALESCE($11, now()))
     ON CONFLICT (school_id, dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING
     RETURNING id`,
    [
      a.schoolId,
      a.type,
      channel,
      to,
      a.studentId ?? null,
      a.userId ?? null,
      a.lessonId ?? null,
      a.paymentId ?? null,
      JSON.stringify(a.payload ?? {}),
      dedupeKey ?? null,
      a.scheduledFor ?? null,
    ],
  );
  return r.rows[0]?.id ?? null;
}

/**
 * One PDF copy of each invoice to the school (its records / accountant): to the
 * chosen address, else the school's e-mail, else the owner's. Sent the
 * first time the invoice is e-mailed to the student. Also sent when the
 * student has no e-mail address. Off with school_settings.invoice_copy.
 */
async function invoiceCopy(tx: Tx, schoolId: string, invoiceId: string) {
  const r = await one<{ to: string | null; invoice_number: string; student_name: string; student_id: string }>(
    tx,
    `SELECT CASE WHEN ss.invoice_copy THEN COALESCE(nullif(ss.invoice_copy_email, ''), nullif(sc.email::text, ''),
              (SELECT u.email::text FROM users u WHERE u.role = 'school_owner' AND u.status = 'active' ORDER BY u.created_at LIMIT 1)) END AS to,
            i.invoice_number, COALESCE(i.bill_to_name, '') AS student_name, i.student_id
       FROM invoices i JOIN schools sc ON sc.id = i.school_id JOIN school_settings ss ON ss.school_id = i.school_id
      WHERE i.id = $1`,
    [invoiceId],
  );
  if (!r?.to) return;
  await insertNotification(
    tx,
    { schoolId, type: "invoice_copy", to: r.to, payload: { invoice_id: invoiceId, invoice_number: r.invoice_number, student_name: r.student_name } },
    "email",
    r.to,
    `invoice_copy:${invoiceId}`,
  );
}
