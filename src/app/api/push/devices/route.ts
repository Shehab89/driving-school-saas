import { z } from "zod";
import { withTenant } from "@/lib/db";
import { jsonRoute } from "@/server/api";
import { requireSchoolActor } from "@/server/auth/session";
import { pushDeviceInput, registerPushDevice, removePushDevice } from "@/server/push/devices";

/**
 * POST /api/push/devices — the Android/iPhone app registers its push token for the
 * signed-in user (called by the app itself after sign-in and on every start).
 * DELETE /api/push/devices — { token }: stop push to this phone.
 */
export async function POST(req: Request) {
  return jsonRoute(async () => {
    const input = pushDeviceInput.parse(await req.json());
    const actor = await requireSchoolActor();
    await withTenant(actor.schoolId, (tx) => registerPushDevice(tx, actor, input));
    return { ok: true };
  });
}

export async function DELETE(req: Request) {
  return jsonRoute(async () => {
    const { token } = z.object({ token: z.string().min(10).max(4096) }).parse(await req.json());
    const actor = await requireSchoolActor();
    await withTenant(actor.schoolId, (tx) => removePushDevice(tx, actor, token));
    return { ok: true };
  });
}
