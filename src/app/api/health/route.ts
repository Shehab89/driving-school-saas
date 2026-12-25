import { NextResponse } from "next/server";
import { withPlatform } from "@/lib/db";

export const dynamic = "force-dynamic";

// `commit` and `stage` let the release pipeline check that the dev and
// production servers really run the commit that passed the earlier stages.
// Railway sets RAILWAY_GIT_COMMIT_SHA on every GitHub deploy.
function release() {
  return {
    commit: process.env.RAILWAY_GIT_COMMIT_SHA || process.env.GIT_COMMIT_SHA || null,
    stage: process.env.APP_STAGE || null,
  };
}

export async function GET() {
  try {
    await withPlatform((tx) => tx.query("SELECT 1"));
    return NextResponse.json({ ok: true, ...release() });
  } catch {
    return NextResponse.json({ ok: false, ...release() }, { status: 503 });
  }
}
