import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { withTenant } from "@/lib/db";
import { destroySession, getActor } from "@/server/auth/session";
import { removePushDevice } from "@/server/push/devices";
import { env } from "@/lib/env";
import { log } from "@/lib/log";

/** Log out and return to the sign-in page of the app the user came from. */
export async function POST(req: Request) {
  // The phone apps keep their push address in the "push_token" cookie: stop push
  // messages to this phone for the user who signs out.
  const pushToken = (await cookies()).get("push_token")?.value;
  if (pushToken) {
    const actor = await getActor().catch(() => null);
    if (actor?.schoolId) await withTenant(actor.schoolId, (tx) => removePushDevice(tx, { ...actor, schoolId: actor.schoolId! }, pushToken)).catch((err) => log.warn("push.logout_cleanup_failed", { err: String(err) }));
  }
  await destroySession();
  let path = "";
  try {
    path = new URL(req.headers.get("referer") ?? "").pathname;
  } catch {}
  const target = path.startsWith("/student") ? "/login/student" : path.startsWith("/instructor") || path.startsWith("/lessons") ? "/login/instructor" : "/login";
  return NextResponse.redirect(`${env.appUrl}${target}`, 303);
}
