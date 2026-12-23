import { withTenant } from "@/lib/db";
import { allow } from "@/lib/rate-limit";
import { jsonRoute } from "@/server/api";
import { requireSchoolActor } from "@/server/auth/session";
import { userPrincipal } from "@/server/principal";
import { audit } from "@/server/services/audit";
import { exportSchoolData } from "@/server/services/school-data";

export const dynamic = "force-dynamic";

/**
 * GET /api/school/export — every record of the school in one ZIP (CSV per table,
 * invoice PDFs, logo). Owner only, 3 per hour, recorded in the audit log.
 * Used when the school leaves (GDPR art. 28(3)(g)) or simply wants a copy.
 */
export async function GET() {
  let file: { name: string; data: Buffer } | null = null;
  let limited = false;
  const err = await jsonRoute(async () => {
    const actor = await requireSchoolActor("school:export_all");
    if (!(await allow(`school-export:${actor.schoolId}`, 3, 3600_000))) {
      limited = true;
      return {};
    }
    const out = await withTenant(actor.schoolId, async (tx) => {
      const r = await exportSchoolData(tx, actor.schoolId);
      await audit(tx, userPrincipal(actor), "school.data_exported", "school", actor.schoolId, { tables: Object.keys(r.counts).length });
      return r;
    });
    file = { name: out.fileName, data: out.data };
    return {};
  });
  if (limited) return Response.json({ error: { code: "rate_limited", message: "Too many downloads, try again in an hour." } }, { status: 429 });
  if (file === null) return err;
  const f = file as { name: string; data: Buffer };
  return new Response(new Uint8Array(f.data), {
    headers: { "content-type": "application/zip", "content-disposition": `attachment; filename="${f.name}"`, "cache-control": "private, no-store", "x-content-type-options": "nosniff" },
  });
}
