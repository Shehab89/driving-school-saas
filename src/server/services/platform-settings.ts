/** Platform-wide settings (one row), read often and changed rarely, so reads are cached for a short time. */
import { z } from "zod";
import { many, one, withPlatform } from "@/lib/db";
import { ValidationError } from "@/lib/errors";

export interface PlatformSettings {
  notice_text: string | null;
  notice_tone: "info" | "warning";
  notice_until: Date | null;
  default_plan_code: string;
  default_trial_days: number;
  require_mfa_platform: boolean;
  require_mfa_owners: boolean;
  support_email: string | null;
  updated_at: Date;
}

const TTL_MS = 15_000;
const g = globalThis as unknown as { __dsaPlatformSettings?: { at: number; value: PlatformSettings } };

const FALLBACK: PlatformSettings = {
  notice_text: null,
  notice_tone: "info",
  notice_until: null,
  default_plan_code: "starter",
  default_trial_days: 30,
  require_mfa_platform: true,
  require_mfa_owners: false,
  support_email: null,
  updated_at: new Date(0),
};

export async function platformSettings(fresh = false): Promise<PlatformSettings> {
  const c = g.__dsaPlatformSettings;
  if (!fresh && c && Date.now() - c.at < TTL_MS) return c.value;
  const row = await withPlatform((tx) => one<PlatformSettings>(tx, `SELECT notice_text, notice_tone, notice_until, default_plan_code, default_trial_days, require_mfa_platform, require_mfa_owners, support_email, updated_at FROM platform_settings WHERE id = 1`));
  const value = row ?? FALLBACK;
  g.__dsaPlatformSettings = { at: Date.now(), value };
  return value;
}

export function clearPlatformSettingsCache() {
  g.__dsaPlatformSettings = undefined;
}

/** The notice the school portal shows now, if any. */
export async function activeNotice(): Promise<{ text: string; tone: "info" | "warning" } | null> {
  const s = await platformSettings();
  if (!s.notice_text) return null;
  if (s.notice_until && new Date(s.notice_until).getTime() < Date.now()) return null;
  return { text: s.notice_text, tone: s.notice_tone };
}

export const settingsSchema = z.object({
  notice_text: z.string().trim().max(500).transform((s) => s || null),
  notice_tone: z.enum(["info", "warning"]),
  notice_until: z.date().nullable(),
  default_plan_code: z.string().trim().min(1),
  default_trial_days: z.coerce.number().int().min(0).max(365),
  require_mfa_platform: z.boolean(),
  require_mfa_owners: z.boolean(),
  support_email: z.string().trim().max(200).transform((s) => s || null).refine((s) => s === null || z.email().safeParse(s).success, "Not a valid e-mail address"),
});

export async function updatePlatformSettings(raw: z.input<typeof settingsSchema>, adminUserId: string) {
  const s = settingsSchema.parse(raw);
  await withPlatform(async (tx) => {
    const plans = await many<{ code: string }>(tx, `SELECT code FROM plans WHERE is_active`);
    if (!plans.some((p) => p.code === s.default_plan_code)) throw new ValidationError("Choose an active plan as the default.");
    const before = await one(tx, `SELECT notice_text, notice_tone, notice_until, default_plan_code, default_trial_days, require_mfa_platform, require_mfa_owners, support_email FROM platform_settings WHERE id = 1 FOR UPDATE`);
    await tx.query(
      `UPDATE platform_settings SET notice_text = $1, notice_tone = $2, notice_until = $3, default_plan_code = $4, default_trial_days = $5,
              require_mfa_platform = $6, require_mfa_owners = $7, support_email = $8, updated_at = now(), updated_by = $9 WHERE id = 1`,
      [s.notice_text, s.notice_tone, s.notice_until, s.default_plan_code, s.default_trial_days, s.require_mfa_platform, s.require_mfa_owners, s.support_email, adminUserId],
    );
    await tx.query(
      `INSERT INTO audit_logs (school_id, actor_type, actor_user_id, action, entity_type, entity_id, changes) VALUES (NULL,'user',$1,'platform.settings_updated','platform_settings',NULL,$2)`,
      [adminUserId, JSON.stringify({ before, after: s })],
    );
  });
  clearPlatformSettingsCache();
}
