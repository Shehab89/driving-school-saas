import { jsonRoute } from "@/server/api";
import { requireActor } from "@/server/auth/session";
import { auditLog } from "@/server/services/platform";
import { toCsv } from "@/server/services/school-data";

export const dynamic = "force-dynamic";

/** GET /api/platform/audit/csv — the filtered audit log as a spreadsheet (up to 5,000 rows). */
export async function GET(req: Request) {
  let body: string | null = null;
  const err = await jsonRoute(async () => {
    await requireActor("platform:view_stats");
    const u = new URL(req.url);
    const { rows } = await auditLog({ q: u.searchParams.get("q") ?? "", school: u.searchParams.get("school") ?? "", scope: u.searchParams.get("scope") === "all" ? "all" : "platform", days: Number(u.searchParams.get("days") ?? 30) || 30 }, 5000);
    body = toCsv(["created_at", "action", "actor_email", "actor_role", "school_name", "entity_type", "changes"], rows.map((r) => ({ ...r, created_at: new Date(r.created_at).toISOString(), changes: r.changes ? JSON.stringify(r.changes) : "" })));
    return {};
  });
  if (body === null) return err;
  return new Response(body, {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="drivolt-audit-${new Date().toISOString().slice(0, 10)}.csv"`, "cache-control": "private, no-store" },
  });
}
