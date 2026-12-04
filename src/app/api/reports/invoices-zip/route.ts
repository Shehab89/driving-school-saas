import { withTenant } from "@/lib/db";
import { PolicyError } from "@/lib/errors";
import { zip } from "@/lib/zip";
import { jsonRoute } from "@/server/api";
import { requireSchoolActor } from "@/server/auth/session";
import { schoolHeader } from "@/server/school";
import { userPrincipal } from "@/server/principal";
import { audit } from "@/server/services/audit";
import { salesJournal } from "@/server/services/bookkeeping";
import { parseRange } from "@/server/services/reports";
import { loadInvoice } from "@/server/services/invoices";
import { invoiceFileName } from "@/server/invoices/document";
import { invoicePdf } from "@/server/invoices/pdf";

export const dynamic = "force-dynamic";
const MAX_INVOICES = 3000;

/** GET /api/reports/invoices-zip?from=&to= — every invoice PDF issued in the period, in one ZIP (for the accountant). */
export async function GET(req: Request) {
  let file: { name: string; data: Buffer } | null = null;
  const err = await jsonRoute(async () => {
    const actor = await requireSchoolActor("payments:read_all");
    const school = await schoolHeader(actor.schoolId);
    const url = new URL(req.url);
    const range = parseRange(url.searchParams.get("from") ?? undefined, url.searchParams.get("to") ?? undefined, school.timezone);
    const files = await withTenant(actor.schoolId, async (tx) => {
      const rows = await salesJournal(tx, range);
      if (rows.length > MAX_INVOICES) throw new PolicyError(`More than ${MAX_INVOICES} invoices: choose a shorter period.`, "too_many");
      const out: Array<{ name: string; data: Buffer }> = [];
      for (const r of rows) {
        const inv = await loadInvoice(tx, r.id, null);
        if (inv) out.push({ name: invoiceFileName(inv.invoice_number), data: invoicePdf(inv) });
      }
      await audit(tx, userPrincipal(actor), "report.invoices_zip_exported", "school", actor.schoolId, { from: range.from, to: range.to, count: out.length });
      return out;
    });
    file = { name: `Facturen-${range.from}-${range.to}.zip`, data: zip(files) };
    return {};
  });
  if (file === null) return err;
  const f = file as { name: string; data: Buffer };
  return new Response(new Uint8Array(f.data), {
    headers: { "content-type": "application/zip", "content-disposition": `attachment; filename="${f.name}"`, "cache-control": "private, no-store", "x-content-type-options": "nosniff" },
  });
}
