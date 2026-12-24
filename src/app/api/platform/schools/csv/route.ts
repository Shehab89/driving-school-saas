import { jsonRoute } from "@/server/api";
import { requireActor } from "@/server/auth/session";
import { listSchools } from "@/server/services/platform";
import { toCsv } from "@/server/services/school-data";

export const dynamic = "force-dynamic";

/** GET /api/platform/schools/csv?q=&status=&plan= — the school list as a spreadsheet (no personal data beyond the owner's e-mail). */
export async function GET(req: Request) {
  let body: string | null = null;
  const err = await jsonRoute(async () => {
    await requireActor("platform:view_stats");
    const u = new URL(req.url);
    const rows = await listSchools({ q: u.searchParams.get("q") ?? "", status: (u.searchParams.get("status") ?? "") as "", plan: u.searchParams.get("plan") ?? "" });
    const cols = ["name", "slug", "status", "plan", "subscription_status", "plan_price_eur", "trial_ends_at", "owner_email", "owner_last_login", "students", "instructors", "lessons_30d", "health", "created_at"];
    body = toCsv(cols, rows.map((r) => ({ ...r, plan_price_eur: r.plan_price_cents === null ? "" : (r.plan_price_cents / 100).toFixed(2) })));
    return {};
  });
  if (body === null) return err;
  return new Response(body, {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="drivolt-schools-${new Date().toISOString().slice(0, 10)}.csv"`, "cache-control": "private, no-store" },
  });
}
