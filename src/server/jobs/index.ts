/**
 * Background jobs. Run by /api/cron/tick (e.g. Vercel Cron / any scheduler
 * every minute) or `npm run jobs:run`. All jobs are idempotent.
 */
import { DateTime } from "luxon";
import { fillMissingLessonPlaces } from "../services/meeting-points";
import { many, one, withPlatform, withTenant } from "@/lib/db";
import { getEmailProvider } from "../email/provider";
import { renderEmail, type SchoolBrand, type TemplateOverride } from "../email/templates";
import { decryptSecret } from "@/lib/crypto";
import { getWhatsAppSender } from "../whatsapp/client";
import { hasWhatsAppConsent, whatsappTemplateParams } from "../services/notification-prefs";
import type { NotificationType } from "../services/notifications";
import { enqueueNotification } from "../services/notifications";
import { lessonSnapshot } from "../services/lessons";
import { payUrl } from "../services/billing";
import { loadInvoice } from "../services/invoices";
import { invoiceDocument, invoiceFileName, invoiceSummaryRows } from "../invoices/document";
import { invoicePdf } from "../invoices/pdf";
import { processPendingConversations } from "../whatsapp/inbound";
import { sweepRateLimits } from "@/lib/rate-limit";
import { sweepRevokedSessions } from "@/server/auth/revocation";
import { applyRetention } from "../services/privacy";
import { log } from "@/lib/log";
import { pushText } from "../push/texts";
import { pushDevicesOf } from "../push/devices";
import { getPushProvider } from "../push/providers";
import { env } from "@/lib/env";

const MAX_ATTEMPTS = 5;
const PLATFORM_BRAND: SchoolBrand = { name: "Drivolt", timezone: "Europe/Amsterdam", currency: "EUR", locale: "en", email: null, phone: null, address: null };
/** Payload keys that must not stay in the database after sending. */
const SECRET_KEYS = ["activation_url", "reset_url", "code"];

interface NotificationRow {
  id: string;
  school_id: string | null;
  channel: "email" | "whatsapp" | "sms" | "push";
  to_address: string;
  type: NotificationType;
  payload: Record<string, unknown>;
  attempts: number;
  recipient_student_id: string | null;
  lesson_id: string | null;
}

type Outcome = { kind: "sent"; provider: string; messageId: string } | { kind: "suppressed"; reason: string };

/** Deliver queued notifications (transactional outbox consumer). */
export async function deliverNotifications(limit = 50) {
  // Claim a batch across tenants (system job => platform role), SKIP LOCKED so several workers can run.
  const batch = await withPlatform(async (tx) => {
    await tx.query(`UPDATE notifications SET status = 'queued' WHERE status = 'sending' AND scheduled_for < now() - interval '10 minutes'`);
    return many<NotificationRow>(
      tx,
      `UPDATE notifications SET status = 'sending', attempts = attempts + 1
        WHERE id IN (SELECT id FROM notifications WHERE status = 'queued' AND scheduled_for <= now()
                      ORDER BY scheduled_for LIMIT $1 FOR UPDATE SKIP LOCKED)
        RETURNING id, school_id, channel, to_address, type, payload, attempts, recipient_student_id, lesson_id`,
      [limit],
    );
  });

  let sent = 0;
  for (const n of batch) {
    try {
      const outcome = n.channel === "email" ? await sendEmail(n) : n.channel === "whatsapp" ? await sendWhatsApp(n) : n.channel === "push" ? await sendPush(n) : null;
      if (!outcome) throw new Error(`channel ${n.channel} not supported for notifications`);
      if (outcome.kind === "suppressed") {
        await withPlatform((tx) =>
          tx.query(`UPDATE notifications SET status = 'suppressed', last_error = $2, payload = payload - $3::text[] WHERE id = $1`, [n.id, outcome.reason, SECRET_KEYS]),
        );
        continue;
      }
      await withPlatform((tx) =>
        tx.query(
          `UPDATE notifications SET status = 'sent', sent_at = now(), provider = $2, provider_message_id = $3, last_error = NULL,
                  payload = payload - $4::text[]
            WHERE id = $1`,
          [n.id, outcome.provider, outcome.messageId, SECRET_KEYS],
        ),
      );
      sent++;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const final = n.attempts >= MAX_ATTEMPTS;
      log.warn(final ? "notification.failed_permanently" : "notification.retry_scheduled", { id: n.id, type: n.type, attempt: n.attempts, err: msg });
      await withPlatform((tx) =>
        tx.query(
          `UPDATE notifications SET status = $2, last_error = $3, scheduled_for = now() + make_interval(mins => $4) WHERE id = $1`,
          [n.id, final ? "failed" : "queued", msg.slice(0, 1000), 2 ** n.attempts],
        ),
      );
    }
  }
  return { claimed: batch.length, sent };
}

async function schoolBrand(schoolId: string | null) {
  // Platform-level accounts (no school) get platform branding.
  if (!schoolId) return PLATFORM_BRAND;
  const school = await withPlatform((tx) =>
    one<SchoolBrand>(
      tx,
      `SELECT s.name, s.timezone, s.currency, s.locale, s.email, s.phone, s.address, s.brand_color,
              CASE WHEN l.school_id IS NULL THEN NULL ELSE $2 || '/api/school-logo/' || s.id || '?v=' || extract(epoch FROM l.updated_at)::bigint END AS logo_url
         FROM schools s LEFT JOIN school_logos l ON l.school_id = s.id WHERE s.id = $1`,
      [schoolId, env.appUrl],
    ),
  );
  if (!school) throw new Error("school missing");
  return school;
}

async function sendEmail(n: NotificationRow): Promise<Outcome> {
  const suppressed = await withPlatform((tx) => one<{ reason: string }>(tx, `SELECT reason FROM email_suppressions WHERE email = $1`, [n.to_address]));
  if (suppressed) return { kind: "suppressed", reason: `address ${suppressed.reason} earlier` };
  const school = await schoolBrand(n.school_id);
  const override = n.school_id
    ? await withTenant(n.school_id, (tx) =>
        one<TemplateOverride>(tx, `SELECT subject, intro FROM notification_template_overrides WHERE type = $1`, [n.type]),
      )
    : null;
  // E-mails about an invoice carry the invoice itself: a summary in the e-mail and the PDF attached.
  // Rendered at send time, so a "payment received" e-mail carries the invoice marked as paid.
  const invoiceId = typeof n.payload.invoice_id === "string" && n.school_id ? n.payload.invoice_id : null;
  const invoice = invoiceId ? await withTenant(n.school_id!, (tx) => loadInvoice(tx, invoiceId, null)) : null;
  const rendered = renderEmail(n.type, n.payload, school, override, invoice ? { rows: invoiceSummaryRows(invoiceDocument(invoice)), url: `${env.appUrl}/invoices/${invoice.id}` } : null);
  const attachments = invoice ? [{ filename: invoiceFileName(invoice.invoice_number), content: invoicePdf(invoice), contentType: "application/pdf" }] : undefined;
  const provider = getEmailProvider();
  const res = await provider.send({
    to: n.to_address,
    subject: rendered.subject,
    html: rendered.html,
    text: rendered.text,
    fromName: school.name,
    replyTo: school.email ?? undefined,
    idempotencyKey: `notification-${n.id}`,
    tags: { type: n.type },
    attachments,
  });
  if (invoice && n.type !== "invoice_copy") await withTenant(n.school_id!, (tx) => tx.query(`UPDATE invoices SET emailed_at = now() WHERE id = $1`, [invoice.id]));
  return { kind: "sent", provider: provider.name, messageId: res.id };
}

/** Push to every phone where the user has the app (to_address = user id). Dead tokens are removed. */
async function sendPush(n: NotificationRow): Promise<Outcome> {
  if (!n.school_id) return { kind: "suppressed", reason: "no school" };
  const school = await schoolBrand(n.school_id);
  const { devices, locale } = await withTenant(n.school_id, async (tx) => ({
    devices: await pushDevicesOf(tx, n.to_address),
    locale: (await one<{ locale: string | null }>(tx, `SELECT locale FROM users WHERE id = $1`, [n.to_address]))?.locale ?? school.locale,
  }));
  if (devices.length === 0) return { kind: "suppressed", reason: "no phone with the app" };
  const text = pushText(n.type, n.payload, { locale, timezone: school.timezone, school: school.name, lessonId: n.lesson_id });
  const provider = getPushProvider();
  let delivered = 0;
  for (const d of devices) {
    const r = await provider.send({ platform: d.platform, appId: d.app_id, token: d.token, apnsEnv: d.apns_env, webKeys: d.web_keys }, { ...text, tag: `${n.type}:${n.lesson_id ?? n.id}` });
    if (r === "gone") await withTenant(n.school_id, (tx) => tx.query(`DELETE FROM push_devices WHERE id = $1`, [d.id]));
    else delivered++;
  }
  if (delivered === 0) return { kind: "suppressed", reason: "app removed from every phone" };
  return { kind: "sent", provider: `push-${provider.name}`, messageId: `${delivered} device(s)` };
}

/** Proactive WhatsApp message via the school's approved template, re-checking consent at send time. */
async function sendWhatsApp(n: NotificationRow): Promise<Outcome> {
  if (!n.school_id) throw new Error("WhatsApp notifications need a school");
  const school = await schoolBrand(n.school_id);
  const ctx = await withTenant(n.school_id, async (tx) => ({
    account: await one<{ phone_number_id: string; access_token_encrypted: string; templates: Record<string, { name: string; language: string }> }>(
      tx,
      `SELECT phone_number_id, access_token_encrypted, templates FROM whatsapp_accounts WHERE status = 'active'`,
    ),
    student: n.recipient_student_id
      ? await one<{ whatsapp_opt_in_at: Date | null; whatsapp_opt_out_at: Date | null }>(
          tx,
          `SELECT whatsapp_opt_in_at, whatsapp_opt_out_at FROM students WHERE id = $1`,
          [n.recipient_student_id],
        )
      : null,
    conversationOptOut: await one(tx, `SELECT 1 FROM whatsapp_conversations WHERE wa_phone_e164 = $1 AND opted_out_at IS NOT NULL`, [n.to_address]),
  }));
  if (!ctx.student || !hasWhatsAppConsent(ctx.student.whatsapp_opt_in_at, ctx.student.whatsapp_opt_out_at) || ctx.conversationOptOut) {
    return { kind: "suppressed", reason: "no WhatsApp consent" };
  }
  const template = ctx.account?.templates?.[n.type];
  if (!ctx.account || !template) return { kind: "suppressed", reason: "no active WhatsApp account or template" };
  const res = await getWhatsAppSender().sendTemplate({
    phoneNumberId: ctx.account.phone_number_id,
    accessToken: decryptSecret(ctx.account.access_token_encrypted),
    to: n.to_address,
    name: template.name,
    language: template.language,
    params: whatsappTemplateParams(n.type, n.payload, school),
  });
  return { kind: "sent", provider: "whatsapp", messageId: res.waMessageId };
}

/** Queue "lesson tomorrow" reminders according to each school's reminder_hours_before. */
export async function scheduleLessonReminders() {
  const due = await withPlatform((tx) =>
    many<{ id: string; school_id: string; student_id: string; email: string | null }>(
      tx,
      `SELECT l.id, l.school_id, l.student_id, s.email
         FROM lessons l
         JOIN school_settings ss ON ss.school_id = l.school_id
         JOIN students s ON s.id = l.student_id
        WHERE l.status IN ('scheduled','confirmed')
          AND l.reminder_handled_at IS NULL
          AND l.start_time > now()
          AND l.start_time <= now() + make_interval(hours => ss.reminder_hours_before)
        LIMIT 500`,
    ),
  );
  for (const l of due) {
    await withTenant(l.school_id, async (tx) => {
      // Channels (e-mail / WhatsApp / none) follow the student's preferences.
      await enqueueNotification(tx, {
        schoolId: l.school_id,
        type: "lesson_reminder",
        to: l.email,
        studentId: l.student_id,
        lessonId: l.id,
        payload: { lesson: await lessonSnapshot(tx, l.id) },
        dedupeKey: `reminder:${l.id}`,
      });
      await tx.query(`UPDATE lessons SET reminder_handled_at = now() WHERE id = $1`, [l.id]);
    });
  }
  return due.length;
}

/**
 * "Your lesson starts in 30 minutes": to the student (e-mail and/or WhatsApp,
 * following their reminder preferences) and to the instructor (e-mail, which
 * they can switch off in their profile). The school sets the minutes
 * (soon_reminder_minutes, 0 = off). A lesson booked inside that window gets
 * it straight away, and then no longer gets the earlier "lesson tomorrow"
 * reminder, so nobody receives two reminders in one minute.
 */
export async function scheduleSoonReminders() {
  const due = await withPlatform((tx) =>
    many<{ id: string; school_id: string; student_id: string; student_email: string | null; instructor_user_id: string | null; instructor_email: string | null }>(
      tx,
      `SELECT l.id, l.school_id, l.student_id, s.email AS student_email,
              i.user_id AS instructor_user_id, COALESCE(u.email, i.email) AS instructor_email
         FROM lessons l
         JOIN school_settings ss ON ss.school_id = l.school_id
         JOIN students s ON s.id = l.student_id
         JOIN instructors i ON i.id = l.instructor_id
         LEFT JOIN users u ON u.id = i.user_id AND u.status = 'active'
        WHERE l.status IN ('scheduled','confirmed')
          AND l.soon_reminder_handled_at IS NULL
          AND ss.soon_reminder_minutes > 0
          AND l.start_time > now()
          AND l.start_time <= now() + make_interval(mins => ss.soon_reminder_minutes)
        LIMIT 500`,
    ),
  );
  for (const l of due) {
    await withTenant(l.school_id, async (tx) => {
      const snap = await lessonSnapshot(tx, l.id);
      const student = await one<{ name: string; phone: string | null }>(tx, `SELECT first_name || ' ' || last_name AS name, phone_e164 AS phone FROM students WHERE id = $1`, [l.student_id]);
      await enqueueNotification(tx, {
        schoolId: l.school_id,
        type: "lesson_starting_soon",
        to: l.student_email,
        studentId: l.student_id,
        lessonId: l.id,
        payload: { lesson: snap },
        dedupeKey: `soon:${l.id}`,
      });
      await enqueueNotification(tx, {
        schoolId: l.school_id,
        type: "instructor_lesson_soon",
        channel: "email",
        to: l.instructor_email,
        userId: l.instructor_user_id,
        lessonId: l.id,
        payload: { lesson: snap, student_name: student?.name, student_phone: student?.phone },
        dedupeKey: `soon-instructor:${l.id}`,
      });
      await tx.query(`UPDATE lessons SET soon_reminder_handled_at = now(), reminder_handled_at = COALESCE(reminder_handled_at, now()) WHERE id = $1`, [l.id]);
    });
  }
  return due.length;
}

/** Mark pending payments overdue once their due date has passed in the school's timezone, and remind once. */
export async function markOverduePayments() {
  const schools = await withPlatform((tx) => many<{ id: string; timezone: string }>(tx, `SELECT id, timezone FROM schools WHERE status IN ('trial','active')`));
  let count = 0;
  for (const s of schools) {
    const today = DateTime.now().setZone(s.timezone).toISODate()!;
    count += await withTenant(s.id, async (tx) => {
      const rows = await many<{ id: string; student_id: string; lesson_id: string | null; amount_cents: number; currency: string; due_date: string; pay_token: string; email: string | null; first_name: string }>(
        tx,
        `UPDATE payments p SET status = 'overdue'
           FROM students st
          WHERE p.student_id = st.id AND p.status = 'pending' AND p.due_date < $1::date
          RETURNING p.id, p.student_id, p.lesson_id, p.amount_cents, p.currency, p.due_date, p.pay_token, st.email, st.first_name`,
        [today],
      );
      for (const r of rows) {
        await tx.query(`UPDATE invoices SET status = 'overdue' WHERE id = (SELECT invoice_id FROM payments WHERE id = $1) AND status = 'open'`, [r.id]);
        if (r.lesson_id) await tx.query(`UPDATE lessons SET payment_status = 'overdue' WHERE id = $1 AND payment_status = 'pending'`, [r.lesson_id]);
        await enqueueNotification(tx, {
          schoolId: s.id,
          type: "payment_overdue",
          to: r.email,
          studentId: r.student_id,
          paymentId: r.id,
          payload: { name: r.first_name, amount_cents: r.amount_cents, currency: r.currency, due_date: r.due_date, pay_url: payUrl(r.pay_token) },
          dedupeKey: `overdue:${r.id}`,
        });
      }
      return rows.length;
    });
  }
  return count;
}

/** Upcoming lessons without a start or end place get one (see fillMissingLessonPlaces). */
export async function fillLessonPlaces() {
  const schools = await withPlatform((tx) =>
    many<{ id: string }>(
      tx,
      `SELECT DISTINCT l.school_id AS id FROM lessons l JOIN schools s ON s.id = l.school_id
        WHERE s.status IN ('trial','active') AND l.status IN ('scheduled','confirmed') AND l.start_time > now()
          AND (l.pickup_address IS NULL OR l.dropoff_address IS NULL)
          AND (EXISTS (SELECT 1 FROM students st WHERE st.id = l.student_id AND st.pickup_address IS NOT NULL)
               OR l.pickup_address IS NOT NULL OR nullif(trim(s.address), '') IS NOT NULL
               OR EXISTS (SELECT 1 FROM lessons p WHERE p.instructor_id = l.instructor_id AND p.status NOT IN ('cancelled','rescheduled')
                           AND p.end_time <= l.start_time AND p.end_time > l.start_time - interval '12 hours' AND p.pickup_address IS NOT NULL))`,
    ),
  );
  let n = 0;
  for (const s of schools) n += await withTenant(s.id, (tx) => fillMissingLessonPlaces(tx));
  return n;
}

/**
 * Run every job, each isolated: one failing job (e.g. a provider outage) is
 * logged and reported but never stops the others. Failed work stays queued in
 * the database and is retried on the next tick.
 */
export async function runAllJobs() {
  const jobs: Record<string, () => Promise<unknown>> = {
    // Before the day-ahead reminders, so a lesson booked at short notice only gets this one.
    soonReminders: scheduleSoonReminders,
    reminders: scheduleLessonReminders,
    places: fillLessonPlaces,
    overdue: markOverduePayments,
    whatsapp: processPendingConversations,
    notifications: () => deliverNotifications(),
    rateLimits: sweepRateLimits,
    revokedSessions: sweepRevokedSessions,
    // Cheap when nothing is due; runs every tick so no separate nightly scheduler is needed.
    retention: applyRetention,
  };
  const results: Record<string, unknown> = {};
  let failed = 0;
  for (const [name, job] of Object.entries(jobs)) {
    const started = Date.now();
    try {
      results[name] = await job();
    } catch (err) {
      failed++;
      results[name] = { error: err instanceof Error ? err.message : String(err) };
      log.error("job.failed", { job: name, err });
    }
    log.debug("job.done", { job: name, ms: Date.now() - started });
    const r = results[name] as { error?: string } | undefined;
    await recordHeartbeat(name, Date.now() - started, r && typeof r === "object" && "error" in r ? String(r.error) : null);
  }
  return { ok: failed === 0, ...results };
}

/** Last run of each job, for the platform health page. Never lets a bookkeeping failure stop the jobs. */
async function recordHeartbeat(name: string, ms: number, error: string | null) {
  try {
    await withPlatform((tx) =>
      tx.query(
        `INSERT INTO job_heartbeats (name, last_run_at, last_ok_at, last_error, last_ms, runs, failures)
         VALUES ($1, now(), CASE WHEN $3::text IS NULL THEN now() END, $3, $2, 1, CASE WHEN $3::text IS NULL THEN 0 ELSE 1 END)
         ON CONFLICT (name) DO UPDATE SET last_run_at = now(),
           last_ok_at = CASE WHEN $3::text IS NULL THEN now() ELSE job_heartbeats.last_ok_at END,
           last_error = $3, last_ms = $2, runs = job_heartbeats.runs + 1,
           failures = job_heartbeats.failures + CASE WHEN $3::text IS NULL THEN 0 ELSE 1 END`,
        [name, ms, error?.slice(0, 500) ?? null],
      ),
    );
  } catch (err) {
    log.warn("job.heartbeat_failed", { job: name, err });
  }
}
