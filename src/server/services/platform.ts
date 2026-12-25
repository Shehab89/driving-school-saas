/**
 * The platform owner's console: everything the people who run Drivolt use to
 * manage the service as a whole (schools, plans, the platform team, health).
 *
 * Privacy rule (unchanged): the console sees counts and the business contact
 * (the owner) of every school, never students' personal data. Detail inside a
 * school is only shown under the owner's time-boxed support grant
 * (services/support.ts). Every change made here is written to the audit log.
 */
import { z } from "zod";
import { many, one, withPlatform, type Tx } from "@/lib/db";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { isValidTimezone } from "@/lib/time";
import { randomToken, sha256Hex } from "@/lib/crypto";
import { env } from "@/lib/env";
import { enqueueNotification } from "./notifications";
import { resetMfaByAdmin } from "./mfa";

async function platformAudit(tx: Tx, adminUserId: string, action: string, entityType: string, entityId: string | null, schoolId: string | null, changes?: Record<string, unknown>) {
  await tx.query(
    `INSERT INTO audit_logs (school_id, actor_type, actor_user_id, action, entity_type, entity_id, changes) VALUES ($1,'user',$2,$3,$4,$5,$6)`,
    [schoolId, adminUserId, action, entityType, entityId, changes ? JSON.stringify(changes) : null],
  );
}

// ---------------------------------------------------------------------------
// Overview
// ---------------------------------------------------------------------------

export interface AttentionItem {
  kind: "trial_ending" | "trial_ended" | "past_due" | "owner_not_activated" | "failed_emails" | "deletion_due" | "suspended";
  schoolId: string;
  schoolName: string;
  date: Date | null;
  count?: number;
}

export async function platformDashboard() {
  return withPlatform(async (tx) => {
    const k = (await one<{
      schools_live: number;
      schools_trial: number;
      schools_active: number;
      schools_suspended: number;
      schools_closed: number;
      new_schools_30d: number;
      paying: number;
      mrr_cents: number;
      past_due: number;
      active_students: number;
      instructors: number;
      lessons_30d: number;
      lessons_prev_30d: number;
      upcoming_7d: number;
      emails_sent_24h: number;
      emails_failed_24h: number;
      queue: number;
      churned_30d: number;
      cohort: number;
      cohort_paying: number;
    }>(
      tx,
      `SELECT (SELECT count(*)::int FROM schools WHERE status IN ('trial','active')) AS schools_live,
              (SELECT count(*)::int FROM schools WHERE status = 'trial') AS schools_trial,
              (SELECT count(*)::int FROM schools WHERE status = 'active') AS schools_active,
              (SELECT count(*)::int FROM schools WHERE status = 'suspended') AS schools_suspended,
              (SELECT count(*)::int FROM schools WHERE status = 'closed') AS schools_closed,
              (SELECT count(*)::int FROM schools WHERE created_at > now() - interval '30 days') AS new_schools_30d,
              (SELECT count(*)::int FROM school_subscriptions WHERE status = 'active') AS paying,
              (SELECT COALESCE(sum(pl.monthly_price_cents),0)::int FROM school_subscriptions sub JOIN plans pl ON pl.id = sub.plan_id
                 JOIN schools s ON s.id = sub.school_id WHERE sub.status = 'active' AND s.status IN ('trial','active')) AS mrr_cents,
              (SELECT count(*)::int FROM school_subscriptions WHERE status = 'past_due') AS past_due,
              (SELECT count(*)::int FROM students WHERE status = 'active') AS active_students,
              (SELECT count(*)::int FROM instructors WHERE status = 'active') AS instructors,
              (SELECT count(*)::int FROM lessons WHERE status = 'completed' AND start_time > now() - interval '30 days') AS lessons_30d,
              (SELECT count(*)::int FROM lessons WHERE status = 'completed' AND start_time BETWEEN now() - interval '60 days' AND now() - interval '30 days') AS lessons_prev_30d,
              (SELECT count(*)::int FROM lessons WHERE status IN ('scheduled','confirmed') AND start_time BETWEEN now() AND now() + interval '7 days') AS upcoming_7d,
              (SELECT count(*)::int FROM notifications WHERE status = 'sent' AND created_at > now() - interval '24 hours') AS emails_sent_24h,
              (SELECT count(*)::int FROM notifications WHERE status = 'failed' AND created_at > now() - interval '24 hours') AS emails_failed_24h,
              (SELECT count(*)::int FROM notifications WHERE status IN ('queued','sending') AND scheduled_for <= now()) AS queue,
              (SELECT count(*)::int FROM schools WHERE status = 'closed' AND closed_at > now() - interval '30 days') AS churned_30d,
              -- Trial-to-paid: of the schools older than their first 30 days, how many pay now.
              (SELECT count(*)::int FROM schools WHERE created_at < now() - interval '30 days') AS cohort,
              (SELECT count(DISTINCT s.id)::int FROM schools s JOIN school_subscriptions sub ON sub.school_id = s.id AND sub.status = 'active'
                WHERE s.created_at < now() - interval '30 days') AS cohort_paying`,
    ))!;
    const attention: AttentionItem[] = [];
    const push = (kind: AttentionItem["kind"], rows: Array<{ id: string; name: string; d: Date | null; n?: number }>) =>
      rows.forEach((r) => attention.push({ kind, schoolId: r.id, schoolName: r.name, date: r.d, count: r.n }));
    push("trial_ended", await many(tx, `SELECT s.id, s.name, sub.trial_ends_at AS d FROM schools s JOIN school_subscriptions sub ON sub.school_id = s.id AND sub.status = 'trialing' WHERE s.status IN ('trial','active') AND sub.trial_ends_at < now() ORDER BY sub.trial_ends_at`));
    push("trial_ending", await many(tx, `SELECT s.id, s.name, sub.trial_ends_at AS d FROM schools s JOIN school_subscriptions sub ON sub.school_id = s.id AND sub.status = 'trialing' WHERE s.status IN ('trial','active') AND sub.trial_ends_at BETWEEN now() AND now() + interval '7 days' ORDER BY sub.trial_ends_at`));
    push("past_due", await many(tx, `SELECT s.id, s.name, sub.current_period_end AS d FROM schools s JOIN school_subscriptions sub ON sub.school_id = s.id AND sub.status = 'past_due' WHERE s.status <> 'closed' ORDER BY s.name`));
    // Closed schools must be deleted within 30 days (processing agreement); warn from day 23.
    push("deletion_due", await many(tx, `SELECT id, name, closed_at + interval '30 days' AS d FROM schools WHERE status = 'closed' AND closed_at < now() - interval '23 days' ORDER BY closed_at`));
    push("owner_not_activated", await many(tx, `SELECT s.id, s.name, u.created_at AS d FROM schools s JOIN users u ON u.school_id = s.id AND u.role = 'school_owner' AND u.status = 'invited' WHERE s.status IN ('trial','active') AND u.created_at < now() - interval '2 days' ORDER BY u.created_at`));
    push("failed_emails", await many(tx, `SELECT s.id, s.name, max(n.created_at) AS d, count(*)::int AS n FROM notifications n JOIN schools s ON s.id = n.school_id WHERE n.status = 'failed' AND n.created_at > now() - interval '7 days' GROUP BY s.id, s.name ORDER BY n DESC LIMIT 10`));
    push("suspended", await many(tx, `SELECT id, name, updated_at AS d FROM schools WHERE status = 'suspended' ORDER BY updated_at DESC`));
    const growth = await many<{ month: string; schools: number; lessons: number }>(
      tx,
      `SELECT to_char(m, 'YYYY-MM') AS month,
              (SELECT count(*)::int FROM schools WHERE created_at < m + interval '1 month' AND (closed_at IS NULL OR closed_at >= m + interval '1 month')) AS schools,
              (SELECT count(*)::int FROM lessons WHERE status = 'completed' AND start_time >= m AND start_time < m + interval '1 month') AS lessons
         FROM generate_series(date_trunc('month', now()) - interval '5 months', date_trunc('month', now()), interval '1 month') m
        ORDER BY m`,
    );
    const recent = await many<{ created_at: Date; action: string; admin_email: string | null; school_name: string | null }>(
      tx,
      `SELECT a.created_at, a.action, u.email AS admin_email, s.name AS school_name
         FROM audit_logs a JOIN users u ON u.id = a.actor_user_id AND u.role = 'saas_admin' LEFT JOIN schools s ON s.id = a.school_id
        ORDER BY a.created_at DESC LIMIT 8`,
    );
    return { kpis: k, attention, growth, recent };
  });
}

// ---------------------------------------------------------------------------
// Schools
// ---------------------------------------------------------------------------

export const SCHOOL_STATUSES = ["trial", "active", "suspended", "closed"] as const;
export const SUB_STATUSES = ["trialing", "active", "past_due", "cancelled"] as const;

export interface SchoolListRow {
  id: string;
  name: string;
  slug: string;
  status: string;
  status_reason: string | null;
  created_at: Date;
  currency: string;
  plan_id: string | null;
  plan: string | null;
  plan_price_cents: number | null;
  subscription_status: string | null;
  trial_ends_at: Date | null;
  owner_email: string | null;
  owner_status: string | null;
  owner_last_login: Date | null;
  students: number;
  instructors: number;
  lessons_30d: number;
  revenue_30d_cents: number;
  failed_emails_7d: number;
  health: number;
}

/**
 * Customer health, 0–100, the way customer-success tools score accounts:
 * is the school using Drivolt (lessons), is the owner around (last sign-in),
 * is it paying, and are its e-mails arriving.
 */
export function healthScore(r: { lessons_30d: number; owner_last_login: Date | null; subscription_status: string | null; failed_emails_7d: number; status: string }, now = Date.now()): number {
  if (r.status === "closed") return 0;
  let score = Math.min(r.lessons_30d, 20) * 2; // up to 40
  const days = r.owner_last_login ? (now - new Date(r.owner_last_login).getTime()) / 86_400_000 : Infinity;
  score += days <= 7 ? 30 : days <= 30 ? 15 : 0;
  score += r.subscription_status === "active" ? 20 : r.subscription_status === "trialing" ? 12 : 0;
  score += r.failed_emails_7d === 0 ? 10 : 0;
  if (r.status === "suspended") score = Math.min(score, 20);
  return score;
}

export function healthBand(score: number): "good" | "watch" | "risk" {
  return score >= 70 ? "good" : score >= 40 ? "watch" : "risk";
}

export const schoolFilterSchema = z.object({
  q: z.string().trim().max(100).optional().default(""),
  status: z.enum(["", "live", ...SCHOOL_STATUSES]).optional().default(""),
  plan: z.string().max(40).optional().default(""),
  sort: z.enum(["newest", "name", "students", "lessons", "revenue", "health"]).optional().default("newest"),
});

export async function listSchools(raw: z.input<typeof schoolFilterSchema> = {}) {
  const f = schoolFilterSchema.parse(raw);
  const order = { newest: "s.created_at DESC", name: "lower(s.name)", students: "students DESC", lessons: "lessons_30d DESC", revenue: "revenue_30d_cents DESC", health: "s.created_at DESC" }[f.sort];
  const rows = await withPlatform((tx) =>
    many<Omit<SchoolListRow, "health">>(
      tx,
      `SELECT s.id, s.name, s.slug, s.status, s.status_reason, s.created_at, s.currency,
              pl.id AS plan_id, pl.name AS plan, pl.monthly_price_cents AS plan_price_cents, sub.status AS subscription_status, sub.trial_ends_at,
              o.email AS owner_email, o.status AS owner_status, o.last_login_at AS owner_last_login,
              (SELECT count(*)::int FROM students st WHERE st.school_id = s.id AND st.status IN ('active','lead')) AS students,
              (SELECT count(*)::int FROM instructors i WHERE i.school_id = s.id AND i.status = 'active') AS instructors,
              (SELECT count(*)::int FROM lessons l WHERE l.school_id = s.id AND l.status = 'completed' AND l.start_time > now() - interval '30 days') AS lessons_30d,
              (SELECT COALESCE(sum(amount_cents),0)::int FROM payments p WHERE p.school_id = s.id AND p.status = 'paid' AND p.paid_at > now() - interval '30 days') AS revenue_30d_cents,
              (SELECT count(*)::int FROM notifications n WHERE n.school_id = s.id AND n.status = 'failed' AND n.created_at > now() - interval '7 days') AS failed_emails_7d
         FROM schools s
         LEFT JOIN school_subscriptions sub ON sub.school_id = s.id AND sub.status <> 'cancelled'
         LEFT JOIN plans pl ON pl.id = sub.plan_id
         LEFT JOIN LATERAL (SELECT email, status, last_login_at FROM users WHERE school_id = s.id AND role = 'school_owner' ORDER BY status, created_at LIMIT 1) o ON true
        WHERE ($1 = '' OR s.name ILIKE '%' || $1 || '%' OR s.slug ILIKE '%' || $1 || '%' OR o.email ILIKE '%' || $1 || '%')
          AND ($2 = '' OR ($2 = 'live' AND s.status IN ('trial','active')) OR s.status = $2)
          AND ($3 = '' OR pl.code = $3 OR ($3 = 'none' AND pl.id IS NULL))
        ORDER BY ${order}, s.created_at DESC
        LIMIT 500`,
      [f.q.replace(/[%_\\]/g, (c) => `\\${c}`), f.status, f.plan],
    ),
  );
  const out = rows.map((r) => ({ ...r, health: healthScore(r) }));
  if (f.sort === "health") out.sort((a, b) => a.health - b.health);
  return out;
}

const profileSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().max(200).transform((s) => s || null).refine((s) => s === null || z.email().safeParse(s).success, "Not a valid e-mail address"),
  phone: z.string().trim().max(40).transform((s) => s || null),
  address: z.string().trim().max(300).transform((s) => s || null),
  timezone: z.string().refine(isValidTimezone, "Unknown timezone"),
  locale: z.enum(["en", "nl", "ar"]),
});

export async function updateSchoolProfile(schoolId: string, raw: z.input<typeof profileSchema>, adminUserId: string) {
  const p = profileSchema.parse(raw);
  await withPlatform(async (tx) => {
    const before = await one(tx, `SELECT name, email, phone, address, timezone, locale FROM schools WHERE id = $1 FOR UPDATE`, [schoolId]);
    if (!before) throw new NotFoundError("School");
    await tx.query(`UPDATE schools SET name = $2, email = $3, phone = $4, address = $5, timezone = $6, locale = $7 WHERE id = $1`, [schoolId, p.name, p.email, p.phone, p.address, p.timezone, p.locale]);
    await platformAudit(tx, adminUserId, "school.profile_updated", "school", schoolId, schoolId, { before, after: p });
  });
}

/** Change a school's status. Pausing or closing needs a reason, which the next admin sees. */
export async function changeSchoolStatus(schoolId: string, status: (typeof SCHOOL_STATUSES)[number], reason: string, adminUserId: string) {
  if (!SCHOOL_STATUSES.includes(status)) throw new ValidationError("Unknown status");
  const why = reason.trim().slice(0, 300);
  if ((status === "suspended" || status === "closed") && why.length < 3) throw new ValidationError("Write a short reason for pausing or closing the school.");
  await withPlatform(async (tx) => {
    const before = await one<{ status: string }>(tx, `SELECT status FROM schools WHERE id = $1 FOR UPDATE`, [schoolId]);
    if (!before) throw new NotFoundError("School");
    await tx.query(
      `UPDATE schools SET status = $2, status_reason = $3, closed_at = CASE WHEN $2::text = 'closed' THEN COALESCE(closed_at, now()) ELSE NULL END WHERE id = $1`,
      [schoolId, status, why || null],
    );
    await platformAudit(tx, adminUserId, "school.status_changed", "school", schoolId, schoolId, { from: before.status, status, reason: why || undefined });
  });
}

export async function extendTrial(schoolId: string, days: number, adminUserId: string) {
  if (!Number.isInteger(days) || days < 1 || days > 180) throw new ValidationError("Choose 1 to 180 days.");
  await withPlatform(async (tx) => {
    const sub = await one<{ id: string; trial_ends_at: Date | null }>(tx, `SELECT id, trial_ends_at FROM school_subscriptions WHERE school_id = $1 AND status = 'trialing' FOR UPDATE`, [schoolId]);
    if (!sub) throw new ValidationError("This school is not on a trial.");
    const r = (await one<{ trial_ends_at: Date }>(
      tx,
      `UPDATE school_subscriptions SET trial_ends_at = GREATEST(COALESCE(trial_ends_at, now()), now()) + make_interval(days => $2) WHERE id = $1 RETURNING trial_ends_at`,
      [sub.id, days],
    ))!;
    await platformAudit(tx, adminUserId, "subscription.trial_extended", "school", schoolId, schoolId, { days, from: sub.trial_ends_at, to: r.trial_ends_at });
  });
}

/** Paid until: the end of the current paid period, set by hand while billing is manual. */
export async function setPaidUntil(schoolId: string, until: Date, adminUserId: string) {
  await withPlatform(async (tx) => {
    const sub = await one<{ id: string; current_period_end: Date | null }>(tx, `SELECT id, current_period_end FROM school_subscriptions WHERE school_id = $1 AND status <> 'cancelled' FOR UPDATE`, [schoolId]);
    if (!sub) throw new ValidationError("This school has no subscription. Choose a plan first.");
    await tx.query(`UPDATE school_subscriptions SET current_period_end = $2, current_period_start = COALESCE(current_period_start, now()) WHERE id = $1`, [sub.id, until]);
    await platformAudit(tx, adminUserId, "subscription.paid_until_set", "school", schoolId, schoolId, { from: sub.current_period_end, to: until });
  });
}

export async function schoolSubscription(schoolId: string) {
  return withPlatform((tx) =>
    one<{ plan_id: string; status: string; trial_ends_at: Date | null; current_period_end: Date | null; created_at: Date }>(
      tx,
      `SELECT plan_id, status, trial_ends_at, current_period_end, created_at FROM school_subscriptions WHERE school_id = $1 AND status <> 'cancelled'`,
      [schoolId],
    ),
  );
}

export async function schoolProfile(schoolId: string) {
  return withPlatform((tx) =>
    one<{ name: string; email: string | null; phone: string | null; address: string | null; timezone: string; locale: string; status_reason: string | null }>(
      tx,
      `SELECT name, email, phone, address, timezone, locale, status_reason FROM schools WHERE id = $1`,
      [schoolId],
    ),
  );
}

// Internal notes -------------------------------------------------------------

export async function schoolNotes(schoolId: string) {
  return withPlatform((tx) =>
    many<{ id: string; body: string; pinned: boolean; created_at: Date; author_email: string | null }>(
      tx,
      `SELECT n.id, n.body, n.pinned, n.created_at, u.email AS author_email FROM platform_school_notes n LEFT JOIN users u ON u.id = n.author_id
        WHERE n.school_id = $1 ORDER BY n.pinned DESC, n.created_at DESC LIMIT 100`,
      [schoolId],
    ),
  );
}

export async function addSchoolNote(schoolId: string, body: string, adminUserId: string) {
  const text = body.trim();
  if (!text) throw new ValidationError("Write a note first.");
  if (text.length > 2000) throw new ValidationError("A note can be at most 2000 characters.");
  await withPlatform(async (tx) => {
    const n = (await one<{ id: string }>(tx, `INSERT INTO platform_school_notes (school_id, author_id, body) VALUES ($1,$2,$3) RETURNING id`, [schoolId, adminUserId, text]))!;
    await platformAudit(tx, adminUserId, "platform.note_added", "platform_school_note", n.id, schoolId);
  });
}

export async function toggleNotePin(noteId: string, adminUserId: string) {
  await withPlatform(async (tx) => {
    const n = await one<{ school_id: string }>(tx, `UPDATE platform_school_notes SET pinned = NOT pinned WHERE id = $1 RETURNING school_id`, [noteId]);
    if (!n) throw new NotFoundError("Note");
    await platformAudit(tx, adminUserId, "platform.note_pinned", "platform_school_note", noteId, n.school_id);
  });
}

export async function deleteSchoolNote(noteId: string, adminUserId: string) {
  await withPlatform(async (tx) => {
    const n = await one<{ school_id: string }>(tx, `DELETE FROM platform_school_notes WHERE id = $1 RETURNING school_id`, [noteId]);
    if (!n) throw new NotFoundError("Note");
    await platformAudit(tx, adminUserId, "platform.note_deleted", "platform_school_note", noteId, n.school_id);
  });
}

/** School staff accounts (owners and office), for support: name of the role, sign-in state, 2FA. No students. */
export async function schoolStaffAccounts(schoolId: string) {
  return withPlatform((tx) =>
    many<{ id: string; email: string; role: string; status: string; last_login_at: Date | null; mfa: boolean }>(
      tx,
      `SELECT id, email, role, status, last_login_at, mfa_enabled_at IS NOT NULL AS mfa FROM users
        WHERE school_id = $1 AND role IN ('school_owner','school_admin') ORDER BY role DESC, email`,
      [schoolId],
    ),
  );
}

export async function resetSchoolUserMfa(schoolId: string, userId: string, reason: string, adminUserId: string) {
  await withPlatform(async (tx) => {
    const u = await one(tx, `SELECT 1 FROM users WHERE id = $1 AND school_id = $2`, [userId, schoolId]);
    if (!u) throw new NotFoundError("User");
    await resetMfaByAdmin(tx, userId, adminUserId, reason);
  });
}

// ---------------------------------------------------------------------------
// Plans
// ---------------------------------------------------------------------------

export interface PlanRow {
  id: string;
  code: string;
  name: string;
  monthly_price_cents: number;
  currency: string;
  max_instructors: number | null;
  max_active_students: number | null;
  features: Record<string, boolean>;
  is_active: boolean;
  schools: number;
  paying: number;
}

export async function listPlans() {
  return withPlatform((tx) =>
    many<PlanRow>(
      tx,
      `SELECT p.id, p.code, p.name, p.monthly_price_cents, p.currency, p.max_instructors, p.max_active_students, p.features, p.is_active,
              (SELECT count(*)::int FROM school_subscriptions s WHERE s.plan_id = p.id AND s.status <> 'cancelled') AS schools,
              (SELECT count(*)::int FROM school_subscriptions s WHERE s.plan_id = p.id AND s.status = 'active') AS paying
         FROM plans p ORDER BY p.is_active DESC, p.monthly_price_cents`,
    ),
  );
}

export const PLAN_FEATURES = ["solo_app", "reports", "stripe", "whatsapp_ai", "priority_support"] as const;

const limit = z.union([z.literal(""), z.coerce.number().int().min(1).max(100000)]).transform((v) => (v === "" ? null : v));
export const planSchema = z.object({
  code: z.string().trim().toLowerCase().regex(/^[a-z0-9][a-z0-9_-]{1,30}$/, "Use 2–31 letters, digits, - or _"),
  name: z.string().trim().min(2).max(80),
  monthly_price_cents: z.coerce.number().int().min(0).max(10_000_000),
  max_instructors: limit,
  max_active_students: limit,
  features: z.record(z.string(), z.boolean()),
  is_active: z.boolean(),
});

export async function createPlan(raw: z.input<typeof planSchema>, adminUserId: string) {
  const p = planSchema.parse(raw);
  await withPlatform(async (tx) => {
    if (await one(tx, `SELECT 1 FROM plans WHERE code = $1`, [p.code])) throw new ConflictError("A plan with this code already exists.", "plan_code_taken");
    const r = (await one<{ id: string }>(
      tx,
      `INSERT INTO plans (code, name, monthly_price_cents, currency, max_instructors, max_active_students, features, is_active) VALUES ($1,$2,$3,'EUR',$4,$5,$6,$7) RETURNING id`,
      [p.code, p.name, p.monthly_price_cents, p.max_instructors, p.max_active_students, JSON.stringify(p.features), p.is_active],
    ))!;
    await platformAudit(tx, adminUserId, "plan.created", "plan", r.id, null, p);
  });
}

export async function updatePlan(planId: string, raw: Omit<z.input<typeof planSchema>, "code">, adminUserId: string) {
  const p = planSchema.omit({ code: true }).parse(raw);
  await withPlatform(async (tx) => {
    const before = await one<{ code: string }>(tx, `SELECT code, name, monthly_price_cents, max_instructors, max_active_students, features, is_active FROM plans WHERE id = $1 FOR UPDATE`, [planId]);
    if (!before) throw new NotFoundError("Plan");
    if (!p.is_active) {
      const def = await one<{ default_plan_code: string }>(tx, `SELECT default_plan_code FROM platform_settings WHERE id = 1`);
      if (def?.default_plan_code === before.code) throw new ValidationError("This is the default plan for new schools. Choose another default in Settings first.");
    }
    await tx.query(
      `UPDATE plans SET name = $2, monthly_price_cents = $3, max_instructors = $4, max_active_students = $5, features = $6, is_active = $7 WHERE id = $1`,
      [planId, p.name, p.monthly_price_cents, p.max_instructors, p.max_active_students, JSON.stringify(p.features), p.is_active],
    );
    await platformAudit(tx, adminUserId, "plan.updated", "plan", planId, null, { before, after: p });
  });
}

// ---------------------------------------------------------------------------
// Platform team
// ---------------------------------------------------------------------------

export async function platformTeam() {
  return withPlatform((tx) =>
    many<{ id: string; email: string; status: string; last_login_at: Date | null; created_at: Date; mfa: boolean }>(
      tx,
      `SELECT id, email, status, last_login_at, created_at, mfa_enabled_at IS NOT NULL AS mfa FROM users WHERE role = 'saas_admin' ORDER BY status, email`,
    ),
  );
}

export async function invitePlatformAdmin(email: string, adminUserId: string) {
  const addr = z.email().safeParse(email.trim().toLowerCase());
  if (!addr.success) throw new ValidationError("Not a valid e-mail address");
  await withPlatform(async (tx) => {
    if (await one(tx, `SELECT 1 FROM users WHERE school_id IS NULL AND email = $1`, [addr.data])) throw new ConflictError("This person is already on the platform team.", "already_member");
    const u = (await one<{ id: string }>(tx, `INSERT INTO users (school_id, role, email, status) VALUES (NULL,'saas_admin',$1,'invited') RETURNING id`, [addr.data]))!;
    const token = randomToken();
    await tx.query(`INSERT INTO user_invites (school_id, user_id, token_hash, purpose, expires_at) VALUES (NULL,$1,$2,'activate', now() + interval '7 days')`, [u.id, sha256Hex(token)]);
    await enqueueNotification(tx, {
      schoolId: null,
      type: "user_invite",
      to: addr.data,
      userId: u.id,
      payload: { name: addr.data.split("@")[0], role: "platform_admin", activation_url: `${env.appUrl}/activate/${token}` },
    });
    await platformAudit(tx, adminUserId, "platform.admin_invited", "user", u.id, null, { email: addr.data });
  });
}

/** Turn a platform admin's access off or on. Never yourself, never the last active admin. */
export async function setPlatformAdminStatus(userId: string, status: "active" | "disabled", adminUserId: string) {
  if (userId === adminUserId) throw new ValidationError("You cannot change your own access.");
  await withPlatform(async (tx) => {
    const u = await one<{ status: string; password_hash: string | null }>(tx, `SELECT status, password_hash FROM users WHERE id = $1 AND role = 'saas_admin' FOR UPDATE`, [userId]);
    if (!u) throw new NotFoundError("User");
    if (status === "active" && !u.password_hash) throw new ValidationError("This person has not accepted the invitation yet.");
    if (status === "disabled") {
      const left = await one<{ n: number }>(tx, `SELECT count(*)::int AS n FROM users WHERE role = 'saas_admin' AND status = 'active' AND id <> $1`, [userId]);
      if (!left?.n) throw new ValidationError("The platform needs at least one active admin.");
    }
    await tx.query(`UPDATE users SET status = $2, token_version = token_version + 1 WHERE id = $1`, [userId, status]);
    await platformAudit(tx, adminUserId, status === "disabled" ? "platform.admin_disabled" : "platform.admin_enabled", "user", userId, null);
  });
}

export async function signOutPlatformAdmin(userId: string, adminUserId: string) {
  await withPlatform(async (tx) => {
    const r = await tx.query(`UPDATE users SET token_version = token_version + 1 WHERE id = $1 AND role = 'saas_admin'`, [userId]);
    if (!r.rowCount) throw new NotFoundError("User");
    await platformAudit(tx, adminUserId, "platform.admin_signed_out", "user", userId, null);
  });
}

export async function resetPlatformAdminMfa(userId: string, reason: string, adminUserId: string) {
  await withPlatform(async (tx) => {
    const u = await one(tx, `SELECT 1 FROM users WHERE id = $1 AND role = 'saas_admin'`, [userId]);
    if (!u) throw new NotFoundError("User");
    await resetMfaByAdmin(tx, userId, adminUserId, reason);
  });
}

// ---------------------------------------------------------------------------
// Health
// ---------------------------------------------------------------------------

const startedAt = Date.now();

export async function platformHealth() {
  const t0 = Date.now();
  return withPlatform(async (tx) => {
    await tx.query(`SELECT 1`);
    const dbMs = Date.now() - t0;
    const db = (await one<{ size_bytes: string; version: string; connections: number; migrations: number; last_migration: string | null; last_migration_at: Date | null }>(
      tx,
      `SELECT pg_database_size(current_database())::text AS size_bytes, current_setting('server_version') AS version,
              (SELECT count(*)::int FROM pg_stat_activity WHERE datname = current_database()) AS connections,
              (SELECT count(*)::int FROM schema_migrations) AS migrations,
              (SELECT name FROM schema_migrations ORDER BY name DESC LIMIT 1) AS last_migration,
              (SELECT max(applied_at) FROM schema_migrations) AS last_migration_at`,
    ))!;
    const jobs = await many<{ name: string; last_run_at: Date; last_ok_at: Date | null; last_error: string | null; last_ms: number | null; runs: string; failures: string }>(
      tx,
      `SELECT name, last_run_at, last_ok_at, last_error, last_ms, runs::text, failures::text FROM job_heartbeats ORDER BY name`,
    );
    const outbox = await many<{ status: string; channel: string; n: number }>(
      tx,
      `SELECT status, channel, count(*)::int AS n FROM notifications WHERE created_at > now() - interval '24 hours' GROUP BY status, channel ORDER BY channel, status`,
    );
    const queue = (await one<{ due: number; oldest: Date | null }>(
      tx,
      `SELECT count(*)::int AS due, min(scheduled_for) AS oldest FROM notifications WHERE status IN ('queued','sending') AND scheduled_for <= now()`,
    ))!;
    const failures = await many<{ created_at: Date; type: string; channel: string; last_error: string | null; school_name: string | null }>(
      tx,
      `SELECT n.created_at, n.type, n.channel, left(n.last_error, 200) AS last_error, s.name AS school_name
         FROM notifications n LEFT JOIN schools s ON s.id = n.school_id WHERE n.status = 'failed' ORDER BY n.created_at DESC LIMIT 15`,
    );
    const tables = await many<{ name: string; rows: string; size_bytes: string }>(
      tx,
      `SELECT c.relname AS name, c.reltuples::bigint::text AS rows, pg_total_relation_size(c.oid)::text AS size_bytes
         FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public' AND c.relkind = 'r' ORDER BY pg_total_relation_size(c.oid) DESC LIMIT 8`,
    );
    const lastBeat = jobs.reduce<Date | null>((m, j) => (!m || j.last_run_at > m ? j.last_run_at : m), null);
    return {
      dbMs,
      db,
      jobs,
      schedulerAlive: !!lastBeat && Date.now() - new Date(lastBeat).getTime() < 5 * 60_000,
      lastBeat,
      outbox,
      queue,
      failures,
      tables,
      app: {
        version: process.env.RAILWAY_GIT_COMMIT_SHA?.slice(0, 7) ?? process.env.GIT_COMMIT?.slice(0, 7) ?? null,
        branch: process.env.RAILWAY_GIT_BRANCH ?? null,
        environment: process.env.RAILWAY_ENVIRONMENT_NAME ?? process.env.NODE_ENV ?? null,
        node: process.version,
        uptimeS: Math.round((Date.now() - startedAt) / 1000),
        memoryMb: Math.round(process.memoryUsage().rss / 1024 / 1024),
      },
      config: configChecks(),
    };
  });
}

/** Which outside services are set up, without showing any secret. */
export function configChecks() {
  const set = (k: string) => !!process.env[k]?.trim();
  return [
    { key: "app_url", ok: /^https:\/\//.test(env.appUrl), detail: env.appUrl },
    { key: "email", ok: env.emailProvider === "resend" && set("RESEND_API_KEY"), detail: env.emailProvider },
    { key: "email_from", ok: !/example\.com/.test(env.emailFrom), detail: env.emailFrom },
    { key: "operator", ok: !!env.operator.name && !!env.operator.privacyEmail, detail: env.operator.name ?? "" },
    { key: "stripe", ok: set("STRIPE_SECRET_KEY") && set("STRIPE_WEBHOOK_SECRET"), detail: set("STRIPE_SECRET_KEY") ? (process.env.STRIPE_SECRET_KEY!.startsWith("sk_live") ? "live" : "test") : "" },
    { key: "push", ok: set("FCM_SERVICE_ACCOUNT") || set("APNS_KEY"), detail: "" },
    { key: "whatsapp", ok: set("META_APP_SECRET"), detail: "" },
    { key: "scheduler", ok: (process.env.INTERNAL_SCHEDULER ?? (process.env.NODE_ENV === "production" ? "1" : "0")) === "1", detail: process.env.INTERNAL_SCHEDULER ?? "" },
  ];
}

// ---------------------------------------------------------------------------
// Audit log
// ---------------------------------------------------------------------------

export const auditFilterSchema = z.object({
  q: z.string().trim().max(100).optional().default(""),
  school: z.string().trim().max(100).optional().default(""),
  scope: z.enum(["platform", "all"]).optional().default("platform"),
  days: z.coerce.number().int().min(1).max(3650).optional().default(30),
  page: z.coerce.number().int().min(1).max(1000).optional().default(1),
});

export async function auditLog(raw: z.input<typeof auditFilterSchema> = {}, pageSize = 100) {
  const f = auditFilterSchema.parse(raw);
  const rows = await withPlatform((tx) =>
    many<{ id: string; created_at: Date; action: string; entity_type: string; actor_email: string | null; actor_role: string | null; actor_type: string; school_id: string | null; school_name: string | null; changes: unknown }>(
      tx,
      `SELECT a.id::text, a.created_at, a.action, a.entity_type,
              CASE WHEN u.role IN ('saas_admin','school_owner','school_admin') THEN u.email END AS actor_email, u.role AS actor_role, a.actor_type, a.school_id, s.name AS school_name,
              CASE WHEN u.role = 'saas_admin' OR a.school_id IS NULL THEN a.changes END AS changes
         FROM audit_logs a
         LEFT JOIN users u ON u.id = a.actor_user_id
         LEFT JOIN schools s ON s.id = a.school_id
        WHERE a.created_at > now() - make_interval(days => $1)
          AND ($2 = 'all' OR u.role = 'saas_admin')
          AND ($3 = '' OR a.action ILIKE '%' || $3 || '%' OR u.email ILIKE '%' || $3 || '%')
          AND ($4 = '' OR s.name ILIKE '%' || $4 || '%' OR s.slug = $4)
        ORDER BY a.created_at DESC, a.id DESC
        LIMIT $5 OFFSET $6`,
      [f.days, f.scope, f.q.replace(/[%_\\]/g, (c) => `\\${c}`), f.school.replace(/[%_\\]/g, (c) => `\\${c}`), pageSize + 1, (f.page - 1) * pageSize],
    ),
  );
  return { rows: rows.slice(0, pageSize), hasNext: rows.length > pageSize, filter: f };
}
