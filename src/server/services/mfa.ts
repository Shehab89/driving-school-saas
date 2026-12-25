/**
 * Two-factor sign-in with an authenticator app (TOTP).
 *
 * Set-up: a secret is created and kept (encrypted) but not yet active; the
 * user scans the QR code and types a code to prove it works. Only then is
 * two-factor switched on and ten single-use recovery codes are shown, once.
 *
 * Sign-in: after the password is right, the session is only created once a
 * fresh code (or a recovery code) is accepted. A code works only once.
 */
import { one, withPlatform, type Tx } from "@/lib/db";
import { decryptSecret, encryptSecret, sha256Hex, verifyPassword } from "@/lib/crypto";
import { ValidationError, NotFoundError } from "@/lib/errors";
import { newRecoveryCodes, newTotpSecret, normalizeRecoveryCode, otpauthUri, verifyTotp } from "@/lib/totp";
import type { Role } from "@/lib/rbac";
import { platformSettings } from "./platform-settings";

interface MfaRow {
  id: string;
  school_id: string | null;
  email: string;
  role: Role;
  mfa_secret_enc: string | null;
  mfa_enabled_at: Date | null;
  mfa_last_step: string | null;
  mfa_recovery: string[];
}

async function lockUser(tx: Tx, userId: string) {
  const u = await one<MfaRow>(
    tx,
    `SELECT id, school_id, email, role, mfa_secret_enc, mfa_enabled_at, mfa_last_step, mfa_recovery FROM users WHERE id = $1 AND status = 'active' FOR UPDATE`,
    [userId],
  );
  if (!u) throw new NotFoundError("User");
  return u;
}

async function auditUser(tx: Tx, u: { id: string; school_id: string | null }, action: string, actorId = u.id, changes?: Record<string, unknown>) {
  await tx.query(
    `INSERT INTO audit_logs (school_id, actor_type, actor_user_id, action, entity_type, entity_id, changes) VALUES ($1,'user',$2,$3,'user',$4,$5)`,
    [u.school_id, actorId, action, u.id, changes ? JSON.stringify(changes) : null],
  );
}

export async function mfaStatus(userId: string) {
  const r = await withPlatform((tx) =>
    one<{ enabled_at: Date | null; recovery_left: number }>(
      tx,
      `SELECT mfa_enabled_at AS enabled_at, cardinality(mfa_recovery)::int AS recovery_left FROM users WHERE id = $1`,
      [userId],
    ),
  );
  return { enabled: !!r?.enabled_at, enabledAt: r?.enabled_at ?? null, recoveryLeft: r?.recovery_left ?? 0 };
}

/** Whether this role must use two-factor before it can work (platform settings). */
export async function mfaRequiredFor(role: Role): Promise<boolean> {
  if (role !== "saas_admin" && role !== "school_owner") return false;
  const s = await platformSettings();
  return role === "saas_admin" ? s.require_mfa_platform : s.require_mfa_owners;
}

/** Step 1: a new (inactive) secret. Calling it again replaces an unfinished one. */
export async function startMfaSetup(userId: string): Promise<{ secret: string; uri: string }> {
  return withPlatform(async (tx) => {
    const u = await lockUser(tx, userId);
    if (u.mfa_enabled_at) throw new ValidationError("Two-factor sign-in is already on.");
    const secret = newTotpSecret();
    await tx.query(`UPDATE users SET mfa_secret_enc = $2, mfa_last_step = NULL WHERE id = $1`, [userId, encryptSecret(secret)]);
    return { secret, uri: otpauthUri(secret, u.email) };
  });
}

/** The unfinished set-up, so the QR code survives a page reload. */
export async function pendingMfaSetup(userId: string): Promise<{ secret: string; uri: string } | null> {
  const u = await withPlatform((tx) => one<{ email: string; mfa_secret_enc: string | null; mfa_enabled_at: Date | null }>(tx, `SELECT email, mfa_secret_enc, mfa_enabled_at FROM users WHERE id = $1`, [userId]));
  if (!u || u.mfa_enabled_at || !u.mfa_secret_enc) return null;
  const secret = decryptSecret(u.mfa_secret_enc);
  return { secret, uri: otpauthUri(secret, u.email) };
}

function hashCodes(codes: string[]) {
  return codes.map((c) => sha256Hex(normalizeRecoveryCode(c)));
}

/** Step 2: the first code proves the app works; two-factor goes on and the recovery codes are returned (shown once). */
export async function confirmMfaSetup(userId: string, code: string): Promise<string[]> {
  return withPlatform(async (tx) => {
    const u = await lockUser(tx, userId);
    if (u.mfa_enabled_at) throw new ValidationError("Two-factor sign-in is already on.");
    if (!u.mfa_secret_enc) throw new ValidationError("Start the set-up again.");
    const step = verifyTotp(decryptSecret(u.mfa_secret_enc), code);
    if (step === null) throw new ValidationError("That code is not right. Check the time on your phone and try the newest code.");
    const codes = newRecoveryCodes();
    await tx.query(`UPDATE users SET mfa_enabled_at = now(), mfa_last_step = $2, mfa_recovery = $3 WHERE id = $1`, [userId, step, hashCodes(codes)]);
    await auditUser(tx, u, "user.mfa_enabled");
    return codes;
  });
}

/**
 * Check a sign-in code: an app code (each works once) or a recovery code
 * (removed when used). Returns false for a wrong code.
 */
export async function verifyMfaCode(tx: Tx, userId: string, code: string): Promise<{ ok: boolean; usedRecovery: boolean }> {
  const u = await lockUser(tx, userId);
  if (!u.mfa_enabled_at || !u.mfa_secret_enc) return { ok: false, usedRecovery: false };
  const trimmed = code.trim();
  if (/^\d[\d ]{5,7}$/.test(trimmed)) {
    const step = verifyTotp(decryptSecret(u.mfa_secret_enc), trimmed, { afterStep: u.mfa_last_step === null ? null : Number(u.mfa_last_step) });
    if (step === null) return { ok: false, usedRecovery: false };
    await tx.query(`UPDATE users SET mfa_last_step = $2 WHERE id = $1`, [userId, step]);
    return { ok: true, usedRecovery: false };
  }
  const h = sha256Hex(normalizeRecoveryCode(trimmed));
  if (!u.mfa_recovery.includes(h)) return { ok: false, usedRecovery: false };
  await tx.query(`UPDATE users SET mfa_recovery = array_remove(mfa_recovery, $2) WHERE id = $1`, [userId, h]);
  await auditUser(tx, u, "user.mfa_recovery_code_used", u.id, { left: u.mfa_recovery.length - 1 });
  return { ok: true, usedRecovery: true };
}

export async function checkSignInCode(userId: string, code: string) {
  return withPlatform((tx) => verifyMfaCode(tx, userId, code));
}

/** Turn two-factor off yourself: needs the password and a current code. */
export async function disableMfa(userId: string, password: string, code: string) {
  await withPlatform(async (tx) => {
    const pw = await one<{ password_hash: string | null }>(tx, `SELECT password_hash FROM users WHERE id = $1`, [userId]);
    if (!pw || !(await verifyPassword(password, pw.password_hash))) throw new ValidationError("Your current password is not correct.");
    if (await mfaRequiredFor((await lockUser(tx, userId)).role)) throw new ValidationError("Two-factor sign-in is required for your role and cannot be turned off.");
    const r = await verifyMfaCode(tx, userId, code);
    if (!r.ok) throw new ValidationError("That code is not right.");
    const u = await lockUser(tx, userId);
    await tx.query(`UPDATE users SET mfa_secret_enc = NULL, mfa_enabled_at = NULL, mfa_last_step = NULL, mfa_recovery = '{}', token_version = token_version + 1 WHERE id = $1`, [userId]);
    await auditUser(tx, u, "user.mfa_disabled");
  });
}

/** New recovery codes (the old ones stop working); needs a current code. */
export async function regenerateRecoveryCodes(userId: string, code: string): Promise<string[]> {
  return withPlatform(async (tx) => {
    const r = await verifyMfaCode(tx, userId, code);
    if (!r.ok) throw new ValidationError("That code is not right.");
    const u = await lockUser(tx, userId);
    const codes = newRecoveryCodes();
    await tx.query(`UPDATE users SET mfa_recovery = $2 WHERE id = $1`, [userId, hashCodes(codes)]);
    await auditUser(tx, u, "user.mfa_recovery_codes_renewed");
    return codes;
  });
}

/**
 * Support: a platform admin switches two-factor off for someone who lost their
 * phone and their recovery codes (after checking who they are by phone).
 * Their sessions end; they set it up again at the next sign-in when required.
 */
export async function resetMfaByAdmin(tx: Tx, targetUserId: string, adminUserId: string, reason: string) {
  if (reason.trim().length < 3) throw new ValidationError("Write down why (for example how you checked who they are).");
  if (targetUserId === adminUserId) throw new ValidationError("You cannot reset your own two-factor sign-in here.");
  const u = await one<{ id: string; school_id: string | null }>(tx, `SELECT id, school_id FROM users WHERE id = $1 AND role IN ('saas_admin','school_owner','school_admin') FOR UPDATE`, [targetUserId]);
  if (!u) throw new NotFoundError("User");
  await tx.query(`UPDATE users SET mfa_secret_enc = NULL, mfa_enabled_at = NULL, mfa_last_step = NULL, mfa_recovery = '{}', token_version = token_version + 1 WHERE id = $1`, [u.id]);
  await auditUser(tx, u, "support.mfa_reset", adminUserId, { reason: reason.trim().slice(0, 300) });
}
