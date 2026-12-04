import { z } from "zod";
import { withTenant } from "@/lib/db";
import { jsonRoute } from "@/server/api";
import { requireSchoolActor } from "@/server/auth/session";
import { getInvoiceForViewer } from "@/server/services/invoices";
import { invoicePdf } from "@/server/invoices/pdf";
import { invoiceFileName } from "@/server/invoices/document";

/** GET /api/invoices/:id/pdf — the invoice as a PDF (the student's own invoice, or any invoice for staff with payments:read_all). */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  let file: { name: string; data: Buffer } | null = null;
  const res = await jsonRoute(async () => {
    const { id } = z.object({ id: z.string().uuid() }).parse(await params);
    const actor = await requireSchoolActor();
    const inv = await withTenant(actor.schoolId, (tx) => getInvoiceForViewer(tx, actor, id));
    file = { name: invoiceFileName(inv.invoice_number), data: invoicePdf(inv) };
    return null;
  });
  if (file === null) return res;
  const f = file as { name: string; data: Buffer };
  return new Response(new Uint8Array(f.data), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${f.name}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
