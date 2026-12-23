/**
 * End of contract (GDPR art. 28(3)(g)): hand all of a school's data back, then
 * delete it.
 *
 *  - exportSchoolData: every row the school owns, one CSV file per table, plus
 *    all invoice PDFs and the logo, in one ZIP. Runs under the tenant context, so
 *    row-level security keeps it to this one school. Secrets (password hashes,
 *    link tokens, encrypted API tokens) are left out.
 *  - deleteSchoolData: platform admin only, only for a closed school, and only
 *    when the admin types the school's web address to confirm. Removes the
 *    school and everything under it and keeps a record without personal data.
 *
 * The procedure around these is in docs/legal/SCHOOL_OFFBOARDING.md.
 */
import { many, one, withPlatform, withTenant, type Tx } from "@/lib/db";
import { NotFoundError, PolicyError } from "@/lib/errors";
import { log } from "@/lib/log";
import { zip } from "@/lib/zip";
import { invoiceFileName } from "../invoices/document";
import { invoicePdf } from "../invoices/pdf";
import { loadInvoice } from "./invoices";

/** Columns that are never handed out: they would let someone sign in or act as the school. */
/** Columns that are never handed out (also phone push addresses, push_devices.token). */
const SECRET_COLUMN = /(password|secret|token_hash|pay_token|encrypted|^token_version$|^token$)/i;
/** Binary columns go out as separate files, not inside the CSV. */
const BINARY_TYPES = new Set(["bytea"]);

type ExportFile = { name: string; data: Buffer };

function csvCell(v: unknown): string {
  if (v === null || v === undefined) return "";
  let s: string;
  if (v instanceof Date) s = v.toISOString();
  else if (typeof v === "object") s = JSON.stringify(v);
  else s = String(v);
  // Stop spreadsheet programs from treating a cell as a formula.
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`;
  return /[",\n\r;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(columns: string[], rows: Array<Record<string, unknown>>): string {
  const lines = [columns.map(csvCell).join(",")];
  for (const r of rows) lines.push(columns.map((c) => csvCell(r[c])).join(","));
  // BOM so Excel opens UTF-8 (names with accents, Arabic) correctly.
  return "\ufeff" + lines.join("\r\n") + "\r\n";
}

/** Tables that hold this school's rows (every table with a school_id column). */
async function tenantTables(tx: Tx) {
  const cols = await many<{ table_name: string; column_name: string; data_type: string }>(
    tx,
    `SELECT c.table_name, c.column_name, c.data_type
       FROM information_schema.columns c
       JOIN information_schema.tables t ON t.table_schema = c.table_schema AND t.table_name = c.table_name AND t.table_type = 'BASE TABLE'
      WHERE c.table_schema = 'public'
        AND c.table_name IN (SELECT table_name FROM information_schema.columns WHERE table_schema = 'public' AND column_name = 'school_id')
      ORDER BY c.table_name, c.ordinal_position`,
  );
  const tables = new Map<string, Array<{ name: string; type: string }>>();
  for (const c of cols) {
    if (!tables.has(c.table_name)) tables.set(c.table_name, []);
    tables.get(c.table_name)!.push({ name: c.column_name, type: c.data_type });
  }
  return tables;
}

const README = (school: { name: string; slug: string }, at: Date, counts: Record<string, number>) => `Drivolt - export van alle gegevens / export of all data
=========================================================

School: ${school.name} (${school.slug})
Gemaakt op / created: ${at.toISOString()}

NL
--
Dit bestand bevat alle gegevens die Drivolt voor uw rijschool bewaart:
- map "data": per tabel een CSV-bestand (te openen in Excel of Numbers);
- map "facturen": alle facturen als PDF (bewaar deze 7 jaar, fiscale bewaarplicht);
- "logo": uw logo, als u er een had geupload.
Wachtwoorden en geheime sleutels zitten er bewust niet in.
Bewaar dit bestand veilig: het bevat persoonsgegevens van uw leerlingen en medewerkers.

EN
--
This file holds all data Drivolt keeps for your driving school:
- folder "data": one CSV file per table (opens in Excel or Numbers);
- folder "facturen": every invoice as a PDF (keep these 7 years for the tax office);
- "logo": your logo, if you uploaded one.
Passwords and secret keys are left out on purpose.
Keep this file safe: it holds personal data of your students and staff.

Rows per table:
${Object.entries(counts)
  .map(([t, n]) => `  ${t}: ${n}`)
  .join("\n")}
`;

/**
 * Build the ZIP with everything the school holds. Must run inside withTenant(schoolId).
 * The caller records who asked for it in the audit log.
 */
export async function exportSchoolData(tx: Tx, schoolId: string): Promise<{ fileName: string; data: Buffer; counts: Record<string, number> }> {
  const school = await one<Record<string, unknown> & { name: string; slug: string }>(tx, `SELECT * FROM schools WHERE id = $1`, [schoolId]);
  if (!school) throw new NotFoundError("School");
  const files: ExportFile[] = [];
  const counts: Record<string, number> = {};
  const schoolCols = Object.keys(school);
  files.push({ name: "data/schools.csv", data: Buffer.from(toCsv(schoolCols, [school]), "utf8") });
  counts.schools = 1;

  for (const [table, columns] of await tenantTables(tx)) {
    const keep = columns.filter((c) => !SECRET_COLUMN.test(c.name) && !BINARY_TYPES.has(c.type)).map((c) => c.name);
    const rows = await many<Record<string, unknown>>(
      tx,
      `SELECT ${keep.map((c) => `"${c}"`).join(", ")} FROM "${table}" WHERE school_id = $1`,
      [schoolId],
    );
    counts[table] = rows.length;
    files.push({ name: `data/${table}.csv`, data: Buffer.from(toCsv(keep, rows), "utf8") });
  }

  const logo = await one<{ content_type: string; data: Buffer }>(tx, `SELECT content_type, data FROM school_logos WHERE school_id = $1`, [schoolId]);
  if (logo) {
    const ext = logo.content_type.includes("png") ? "png" : logo.content_type.includes("svg") ? "svg" : logo.content_type.includes("webp") ? "webp" : "jpg";
    files.push({ name: `logo.${ext}`, data: logo.data });
  }

  const invoices = await many<{ id: string }>(tx, `SELECT id FROM invoices WHERE school_id = $1 ORDER BY issued_at NULLS LAST, id`, [schoolId]);
  for (const { id } of invoices) {
    const inv = await loadInvoice(tx, id, null);
    if (!inv) continue;
    try {
      files.push({ name: `facturen/${invoiceFileName(inv.invoice_number)}`, data: invoicePdf(inv) });
    } catch (err) {
      // A draft without a number or another odd row must not stop the whole export; it is in data/invoices.csv anyway.
      log.warn("school_export.invoice_pdf_failed", { invoiceId: id, err: err instanceof Error ? err.message : String(err) });
    }
  }

  const at = new Date();
  files.unshift({ name: "LEESMIJ-README.txt", data: Buffer.from(README(school, at, counts), "utf8") });
  const day = at.toISOString().slice(0, 10);
  return { fileName: `drivolt-${school.slug}-${day}.zip`, data: zip(files, at), counts };
}

/** Export for the platform admin: only once the school is closed (the owner can no longer sign in to do it). */
export async function platformExportSchoolData(schoolId: string, actorUserId: string) {
  const s = await withPlatform((tx) => one<{ status: string }>(tx, `SELECT status FROM schools WHERE id = $1`, [schoolId]));
  if (!s) throw new NotFoundError("School");
  if (s.status !== "closed") throw new PolicyError("Close the school first. While it is open, the owner downloads the data under Settings.", "school_not_closed");
  return withTenant(schoolId, async (tx) => {
    const out = await exportSchoolData(tx, schoolId);
    await tx.query(
      `INSERT INTO audit_logs (school_id, actor_type, actor_user_id, action, entity_type, entity_id, changes) VALUES ($1,'user',$2,'school.data_exported','school',$1,$3)`,
      [schoolId, actorUserId, JSON.stringify({ by: "platform", files: Object.keys(out.counts).length })],
    );
    return out;
  });
}

/**
 * Permanently delete a closed school and everything it holds.
 * The admin must type the school's web address (slug) and give a reason.
 */
export async function deleteSchoolData(schoolId: string, actorUserId: string, input: { confirmSlug: string; reason: string }) {
  return withPlatform(async (tx) => {
    const s = await one<{ id: string; slug: string; status: string; closed_at: Date | null }>(
      tx,
      `SELECT id, slug, status, closed_at FROM schools WHERE id = $1 FOR UPDATE`,
      [schoolId],
    );
    if (!s) throw new NotFoundError("School");
    if (s.status !== "closed") throw new PolicyError("Only a closed school can be deleted. Close it first.", "school_not_closed");
    if (input.confirmSlug.trim().toLowerCase() !== s.slug) throw new PolicyError("Type the school's web address exactly to confirm.", "confirm_slug_mismatch");
    if (input.reason.trim().length < 3) throw new PolicyError("Give a reason (for example: contract ended on a date, export sent).", "deletion_reason_required");

    const tables = await many<{ table_name: string }>(
      tx,
      `SELECT table_name FROM information_schema.columns WHERE table_schema = 'public' AND column_name = 'school_id'
          AND table_name IN (SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE')`,
    );
    const counts: Record<string, number> = {};
    for (const { table_name } of tables) {
      const r = await one<{ n: number }>(tx, `SELECT count(*)::int AS n FROM "${table_name}" WHERE school_id = $1`, [schoolId]);
      if (r && r.n > 0) counts[table_name] = r.n;
    }
    // Everything under the school is removed by ON DELETE CASCADE (see 001_core_schema.sql).
    await tx.query(`DELETE FROM schools WHERE id = $1`, [schoolId]);
    const left = [];
    for (const { table_name } of tables) {
      const r = await one<{ n: number }>(tx, `SELECT count(*)::int AS n FROM "${table_name}" WHERE school_id = $1`, [schoolId]);
      if (r && r.n > 0) left.push(table_name);
    }
    if (left.length) throw new Error(`school delete left rows in: ${left.join(", ")}`);
    await tx.query(
      `INSERT INTO school_deletions (school_id, slug, closed_at, deleted_by, reason, row_counts) VALUES ($1,$2,$3,$4,$5,$6)`,
      [s.id, s.slug, s.closed_at, actorUserId, input.reason.trim(), JSON.stringify(counts)],
    );
    log.info("school.deleted", { schoolId, rows: Object.values(counts).reduce((a, b) => a + b, 0) });
    return { counts };
  });
}

/** Deletions already done (for the platform page). */
export async function recentSchoolDeletions(limit = 20) {
  return withPlatform((tx) =>
    many<{ slug: string; closed_at: Date | null; deleted_at: Date; reason: string }>(
      tx,
      `SELECT slug, closed_at, deleted_at, reason FROM school_deletions ORDER BY deleted_at DESC LIMIT $1`,
      [limit],
    ),
  );
}
