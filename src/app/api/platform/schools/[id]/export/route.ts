import { z } from "zod";
import { jsonRoute } from "@/server/api";
import { requireActor } from "@/server/auth/session";
import { platformExportSchoolData } from "@/server/services/school-data";

export const dynamic = "force-dynamic";

/**
 * GET /api/platform/schools/:id/export — the same ZIP as the owner's download,
 * for a school that is already closed (its owner can no longer sign in).
 * Platform admin only; recorded in the school's audit log.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  let file: { name: string; data: Buffer } | null = null;
  const err = await jsonRoute(async () => {
    const { id } = z.object({ id: z.string().uuid() }).parse(await params);
    const actor = await requireActor("platform:manage_schools");
    const out = await platformExportSchoolData(id, actor.userId);
    file = { name: out.fileName, data: out.data };
    return {};
  });
  if (file === null) return err;
  const f = file as { name: string; data: Buffer };
  return new Response(new Uint8Array(f.data), {
    headers: { "content-type": "application/zip", "content-disposition": `attachment; filename="${f.name}"`, "cache-control": "private, no-store", "x-content-type-options": "nosniff" },
  });
}
