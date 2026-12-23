import { z } from "zod";
import { many, one, type Tx } from "@/lib/db";
import type { SchoolActor } from "@/lib/rbac";

export const pushDeviceInput = z.object({
  platform: z.enum(["android", "ios"]),
  appId: z.string().regex(/^[A-Za-z0-9._-]{3,100}$/),
  token: z.string().min(10).max(4096).regex(/^[A-Za-z0-9:_\-.]+$/),
  apnsEnv: z.enum(["sandbox", "production"]).nullish(),
});
export type PushDeviceInput = z.infer<typeof pushDeviceInput>;

/**
 * The phone app tells the server where to send push messages for the signed-in user.
 * Same token again (every app start) just refreshes it; a phone that changes hands
 * (someone else signs in) moves the token to the new user.
 */
export async function registerPushDevice(tx: Tx, actor: SchoolActor, input: PushDeviceInput) {
  await tx.query(
    `INSERT INTO push_devices (school_id, user_id, platform, app_id, token, apns_env)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (school_id, token) DO UPDATE
       SET user_id = EXCLUDED.user_id, platform = EXCLUDED.platform, app_id = EXCLUDED.app_id,
           apns_env = EXCLUDED.apns_env, last_seen_at = now()`,
    [actor.schoolId, actor.userId, input.platform, input.appId, input.token, input.platform === "ios" ? (input.apnsEnv ?? "production") : null],
  );
  // A user rarely has more than a few phones; keep the 5 most recent.
  await tx.query(
    `DELETE FROM push_devices WHERE user_id = $1 AND id NOT IN (SELECT id FROM push_devices WHERE user_id = $1 ORDER BY last_seen_at DESC LIMIT 5)`,
    [actor.userId],
  );
}

/** Signing out in the app: stop sending to this phone. */
export async function removePushDevice(tx: Tx, actor: SchoolActor, token: string) {
  await tx.query(`DELETE FROM push_devices WHERE user_id = $1 AND token = $2`, [actor.userId, token]);
}

export async function hasPushDevice(tx: Tx, userId: string) {
  return Boolean(await one(tx, `SELECT 1 FROM push_devices WHERE user_id = $1 LIMIT 1`, [userId]));
}

export async function pushDevicesOf(tx: Tx, userId: string) {
  return many<{ id: string; platform: "android" | "ios"; app_id: string; token: string; apns_env: "sandbox" | "production" | null }>(
    tx,
    `SELECT id, platform, app_id, token, apns_env FROM push_devices WHERE user_id = $1`,
    [userId],
  );
}
