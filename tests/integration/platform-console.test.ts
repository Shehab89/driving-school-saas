import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closePools, many, one, withPlatform, withTenant } from "@/lib/db";
import { hashPassword } from "@/lib/crypto";
import { stepAt, totpCode } from "@/lib/totp";
import { runAllJobs } from "@/server/jobs";
import {
  addSchoolNote,
  auditLog,
  changeSchoolStatus,
  createPlan,
  extendTrial,
  healthScore,
  invitePlatformAdmin,
  listPlans,
  listSchools,
  platformDashboard,
  platformHealth,
  schoolNotes,
  setPlatformAdminStatus,
  updatePlan,
  updateSchoolProfile,
} from "@/server/services/platform";
import { activeNotice, platformSettings, updatePlatformSettings } from "@/server/services/platform-settings";
import { checkSignInCode, confirmMfaSetup, disableMfa, mfaRequiredFor, mfaStatus, pendingMfaSetup, regenerateRecoveryCodes, resetMfaByAdmin, startMfaSetup } from "@/server/services/mfa";
import { createFixture, type Fixture } from "./helpers";

let f: Fixture;
let adminId: string;
let admin2Id: string;
const PW = "a-long-test-password-1";

beforeAll(async () => {
  f = await createFixture();
  const hash = await hashPassword(PW);
  const mk = async (email: string) =>
    (await withPlatform((tx) => one<{ id: string }>(tx, `INSERT INTO users (role, email, status, password_hash) VALUES ('saas_admin', $1, 'active', $2) RETURNING id`, [email, hash])))!.id;
  adminId = await mk(`boss-${Date.now()}@platform.test`);
  admin2Id = await mk(`helper-${Date.now()}@platform.test`);
});
afterAll(closePools);

const settingsInput = async (over: Record<string, unknown> = {}) => {
  const s = await platformSettings(true);
  return { notice_text: s.notice_text ?? "", notice_tone: s.notice_tone, notice_until: s.notice_until, default_plan_code: s.default_plan_code, default_trial_days: s.default_trial_days, require_mfa_platform: s.require_mfa_platform, require_mfa_owners: s.require_mfa_owners, support_email: s.support_email ?? "", ...over };
};

describe("platform console", () => {
  it("overview counts revenue from paying schools and lists what needs attention", async () => {
    await withPlatform((tx) => tx.query(`UPDATE school_subscriptions SET status = 'trialing', trial_ends_at = now() + interval '3 days' WHERE school_id = $1 AND status <> 'cancelled'`, [f.schoolId]));
    const d = await platformDashboard();
    expect(d.kpis.schools_live).toBeGreaterThan(0);
    expect(d.attention.some((a) => a.kind === "trial_ending" && a.schoolId === f.schoolId)).toBe(true);
    expect(d.growth).toHaveLength(6);
  });

  it("extends a trial, records it, and filters the school list", async () => {
    const before = (await withPlatform((tx) => one<{ t: Date }>(tx, `SELECT trial_ends_at AS t FROM school_subscriptions WHERE school_id = $1 AND status = 'trialing'`, [f.schoolId])))!.t;
    await extendTrial(f.schoolId, 14, adminId);
    const after = (await withPlatform((tx) => one<{ t: Date }>(tx, `SELECT trial_ends_at AS t FROM school_subscriptions WHERE school_id = $1 AND status = 'trialing'`, [f.schoolId])))!.t;
    expect(after.getTime() - before.getTime()).toBeGreaterThan(13 * 86_400_000);
    await expect(extendTrial(f.schoolId, 500, adminId)).rejects.toThrow();
    const slug = (await withPlatform((tx) => one<{ slug: string }>(tx, `SELECT slug FROM schools WHERE id = $1`, [f.schoolId])))!.slug;
    const rows = await listSchools({ q: slug, status: "live" });
    expect(rows.map((r) => r.id)).toEqual([f.schoolId]);
    expect(rows[0]!.health).toBeGreaterThanOrEqual(0);
    expect(await listSchools({ q: slug, status: "closed" })).toEqual([]);
    // Wildcards in the search are literal.
    expect(await listSchools({ q: "%" })).toEqual([]);
  });

  it("pausing needs a reason; a paused school is signed out", async () => {
    await expect(changeSchoolStatus(f.schoolId, "suspended", "", adminId)).rejects.toThrow(/reason/);
    await changeSchoolStatus(f.schoolId, "suspended", "Invoice not paid", adminId);
    const s = (await withPlatform((tx) => one<{ status: string; status_reason: string }>(tx, `SELECT status, status_reason FROM schools WHERE id = $1`, [f.schoolId])))!;
    expect(s).toEqual({ status: "suspended", status_reason: "Invoice not paid" });
    await changeSchoolStatus(f.schoolId, "active", "", adminId);
  });

  it("edits school details and keeps internal notes away from the school", async () => {
    await updateSchoolProfile(f.schoolId, { name: "Renamed School", email: "info@renamed.nl", phone: "", address: "", timezone: "Europe/Amsterdam", locale: "nl" }, adminId);
    expect((await withPlatform((tx) => one<{ name: string }>(tx, `SELECT name FROM schools WHERE id = $1`, [f.schoolId])))!.name).toBe("Renamed School");
    await addSchoolNote(f.schoolId, "Wants to pay from February", adminId);
    expect((await schoolNotes(f.schoolId))[0]!.body).toBe("Wants to pay from February");
    // The school's own database role cannot read the notes at all.
    await expect(withTenant(f.schoolId, (tx) => tx.query(`SELECT * FROM platform_school_notes`))).rejects.toThrow(/permission denied/);
  });

  it("creates and edits plans; the default plan cannot be withdrawn", async () => {
    const code = `p${Date.now().toString(36)}`;
    await createPlan({ code, name: "Test plan", monthly_price_cents: 4500, max_instructors: "3", max_active_students: "", features: { reports: true }, is_active: true }, adminId);
    const p = (await listPlans()).find((x) => x.code === code)!;
    expect(p).toMatchObject({ monthly_price_cents: 4500, max_instructors: 3, max_active_students: null });
    await expect(createPlan({ code, name: "Again", monthly_price_cents: 1, max_instructors: "", max_active_students: "", features: {}, is_active: true }, adminId)).rejects.toThrow(/already exists/);
    await updatePlan(p.id, { name: "Test plan 2", monthly_price_cents: 5000, max_instructors: "", max_active_students: "", features: {}, is_active: false }, adminId);
    const def = (await listPlans()).find((x) => x.code === (/* default */ "starter"))!;
    await expect(updatePlan(def.id, { name: def.name, monthly_price_cents: def.monthly_price_cents, max_instructors: "", max_active_students: "", features: {}, is_active: false }, adminId)).rejects.toThrow(/default plan/);
  });

  it("settings: a notice for schools and a default trial length used for new schools", async () => {
    await updatePlatformSettings(await settingsInput({ notice_text: "Maintenance Sunday", notice_tone: "warning", default_trial_days: 10 }), adminId);
    expect(await activeNotice()).toEqual({ text: "Maintenance Sunday", tone: "warning" });
    await updatePlatformSettings(await settingsInput({ notice_until: new Date(Date.now() - 1000) }), adminId);
    expect(await activeNotice()).toBeNull();
    await expect(updatePlatformSettings(await settingsInput({ default_plan_code: "does-not-exist" }), adminId)).rejects.toThrow(/active plan/);
    const g = await createFixture();
    const days = (await withPlatform((tx) => one<{ d: number }>(tx, `SELECT round(extract(epoch FROM trial_ends_at - created_at) / 86400)::int AS d FROM school_subscriptions WHERE school_id = $1`, [g.schoolId])))!.d;
    expect(days).toBe(10);
    await updatePlatformSettings(await settingsInput({ notice_text: "", notice_until: null, default_trial_days: 30 }), adminId);
  });

  it("platform team: invite, never disable yourself or the last admin", async () => {
    const email = `new-${Date.now()}@platform.test`;
    await invitePlatformAdmin(email, adminId);
    await expect(invitePlatformAdmin(email, adminId)).rejects.toThrow(/already/);
    const n = await withPlatform((tx) => one(tx, `SELECT 1 FROM notifications WHERE to_address = $1 AND type = 'user_invite'`, [email]));
    expect(n).toBeTruthy();
    await expect(setPlatformAdminStatus(adminId, "disabled", adminId)).rejects.toThrow(/own/);
    await setPlatformAdminStatus(admin2Id, "disabled", adminId);
    await setPlatformAdminStatus(admin2Id, "active", adminId);
  });

  it("health page data and job heartbeats", async () => {
    await runAllJobs();
    const h = await platformHealth();
    expect(h.jobs.map((j) => j.name)).toContain("notifications");
    expect(h.schedulerAlive).toBe(true);
    expect(h.db.migrations).toBeGreaterThan(20);
    expect(h.config.find((c) => c.key === "email")!.ok).toBe(false);
  });

  it("audit log: platform actions by default, school actions without their details", async () => {
    const mine = await auditLog({ scope: "platform", q: "trial_extended" });
    expect(mine.rows.length).toBeGreaterThan(0);
    const all = await auditLog({ scope: "all", days: 1 });
    const schoolRow = all.rows.find((r) => r.actor_role === "student" || r.actor_role === "instructor");
    if (schoolRow) expect(schoolRow.actor_email).toBeNull();
    expect(all.rows.filter((r) => r.actor_role && r.actor_role !== "saas_admin" && r.school_id).every((r) => r.changes === null)).toBe(true);
  });

  it("health score rewards use, an active owner and payment", () => {
    const now = Date.now();
    expect(healthScore({ lessons_30d: 25, owner_last_login: new Date(now - 86_400_000), subscription_status: "active", failed_emails_7d: 0, status: "active" }, now)).toBe(100);
    expect(healthScore({ lessons_30d: 0, owner_last_login: null, subscription_status: "past_due", failed_emails_7d: 3, status: "active" }, now)).toBe(0);
    expect(healthScore({ lessons_30d: 25, owner_last_login: new Date(now), subscription_status: "active", failed_emails_7d: 0, status: "closed" }, now)).toBe(0);
  });
});

describe("two-step sign-in", () => {
  const codeNow = (secret: string, offset = 0) => totpCode(secret, stepAt() + offset);

  it("sets up with a QR secret, needs a correct code, and returns ten recovery codes", async () => {
    const { secret, uri } = await startMfaSetup(f.ownerActor.userId);
    expect(uri).toContain(`secret=${secret}`);
    expect((await pendingMfaSetup(f.ownerActor.userId))!.secret).toBe(secret);
    expect((await mfaStatus(f.ownerActor.userId)).enabled).toBe(false);
    await expect(confirmMfaSetup(f.ownerActor.userId, "000000")).rejects.toThrow(/not right/);
    const codes = await confirmMfaSetup(f.ownerActor.userId, codeNow(secret));
    expect(codes).toHaveLength(10);
    expect(await mfaStatus(f.ownerActor.userId)).toMatchObject({ enabled: true, recoveryLeft: 10 });
    // The secret is stored encrypted, never in plain text.
    const row = (await withPlatform((tx) => one<{ mfa_secret_enc: string }>(tx, `SELECT mfa_secret_enc FROM users WHERE id = $1`, [f.ownerActor.userId])))!;
    expect(row.mfa_secret_enc).not.toContain(secret);

    // Sign-in: the code used for set-up cannot be used again; the next one can.
    expect((await checkSignInCode(f.ownerActor.userId, codeNow(secret))).ok).toBe(false);
    expect((await checkSignInCode(f.ownerActor.userId, codeNow(secret, 1))).ok).toBe(true);
    expect((await checkSignInCode(f.ownerActor.userId, codeNow(secret, 1))).ok).toBe(false);

    // A recovery code works once.
    const r = await checkSignInCode(f.ownerActor.userId, codes[0]!.toUpperCase().replace(/-/g, " "));
    expect(r).toEqual({ ok: true, usedRecovery: true });
    expect((await checkSignInCode(f.ownerActor.userId, codes[0]!)).ok).toBe(false);
    expect((await mfaStatus(f.ownerActor.userId)).recoveryLeft).toBe(9);

    await expect(regenerateRecoveryCodes(f.ownerActor.userId, "123456")).rejects.toThrow();
    expect(await regenerateRecoveryCodes(f.ownerActor.userId, codes[1]!)).toHaveLength(10);
    expect((await checkSignInCode(f.ownerActor.userId, codes[2]!)).ok).toBe(false);
  });

  it("turning off needs the password and a code, and is refused when the role must use it", async () => {
    const secret = (await (async () => {
      await startMfaSetup(admin2Id);
      return (await pendingMfaSetup(admin2Id))!.secret;
    })());
    await confirmMfaSetup(admin2Id, codeNow(secret));
    await updatePlatformSettings(await settingsInput({ require_mfa_platform: true }), adminId);
    expect(await mfaRequiredFor("saas_admin")).toBe(true);
    expect(await mfaRequiredFor("instructor")).toBe(false);
    await expect(disableMfa(admin2Id, PW, codeNow(secret, 1))).rejects.toThrow(/required/);
    await updatePlatformSettings(await settingsInput({ require_mfa_platform: false }), adminId);
    await expect(disableMfa(admin2Id, "wrong-password-xx", codeNow(secret, 1))).rejects.toThrow(/password/);
    const tv = (await withPlatform((tx) => one<{ token_version: number }>(tx, `SELECT token_version FROM users WHERE id = $1`, [admin2Id])))!.token_version;
    await disableMfa(admin2Id, PW, codeNow(secret, 1));
    expect((await mfaStatus(admin2Id)).enabled).toBe(false);
    // Every session ends when two-step is turned off.
    expect((await withPlatform((tx) => one<{ token_version: number }>(tx, `SELECT token_version FROM users WHERE id = $1`, [admin2Id])))!.token_version).toBe(tv + 1);
  });

  it("a platform admin can reset someone's two-step sign-in, with a reason, never their own", async () => {
    await expect(withPlatform((tx) => resetMfaByAdmin(tx, f.ownerActor.userId, adminId, ""))).rejects.toThrow(/why/);
    await expect(withPlatform((tx) => resetMfaByAdmin(tx, adminId, adminId, "lost phone"))).rejects.toThrow(/own/);
    await withPlatform((tx) => resetMfaByAdmin(tx, f.ownerActor.userId, adminId, "Called the owner"));
    expect((await mfaStatus(f.ownerActor.userId)).enabled).toBe(false);
    const logged = await withTenant(f.schoolId, (tx) => many(tx, `SELECT 1 FROM audit_logs WHERE action = 'support.mfa_reset'`));
    expect(logged.length).toBe(1);
  });
});
