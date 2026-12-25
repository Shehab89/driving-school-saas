import Link from "next/link";
import { Pager, Shell, sp, type SearchParams } from "@/components/ui";
import { requirePage } from "@/server/auth/session";
import { auditFilterSchema, auditLog } from "@/server/services/platform";
import { actionLabel, platformI18n } from "@/components/platform-parts";

/** Who did what: platform actions by default, or every school's actions (without their details). */
export default async function PlatformAuditPage({ searchParams }: { searchParams: SearchParams }) {
  const q = await sp(searchParams);
  const actor = await requirePage("platform:view_stats");
  const { pt, dateTime } = await platformI18n();
  const parsed = auditFilterSchema.safeParse({ q: q.q, school: q.school, scope: q.scope, days: q.days, page: q.page });
  const { rows, hasNext, filter } = await auditLog(parsed.success ? parsed.data : {});
  const qs = (extra: Record<string, string | number>) => new URLSearchParams({ q: filter.q, school: filter.school, scope: filter.scope, days: String(filter.days), ...Object.fromEntries(Object.entries(extra).map(([k, v]) => [k, String(v)])) }).toString();
  return (
    <Shell role={actor.role} title="Drivolt">
      <div className="page-title"><div><h1>{pt("Audit log")}</h1><p className="muted">{pt("Every change is recorded here and cannot be edited or deleted.")}</p></div>
        <a className="btn" href={`/api/platform/audit/csv?${qs({})}`}>{pt("Download as spreadsheet")}</a>
      </div>
      <form className="card filters row" method="get" style={{ flexWrap: "wrap", gap: 8 }}>
        <input name="q" defaultValue={filter.q} placeholder={pt("Action or e-mail")} aria-label={pt("Search")} style={{ flex: "2 1 200px" }} />
        <input name="school" defaultValue={filter.school} placeholder={pt("School")} aria-label={pt("School")} style={{ flex: "1 1 150px" }} />
        <select name="scope" defaultValue={filter.scope} aria-label={pt("Whose actions")} style={{ flex: "1 1 170px" }}>
          <option value="platform">{pt("Platform team only")}</option>
          <option value="all">{pt("Everyone, also inside schools")}</option>
        </select>
        <select name="days" defaultValue={String(filter.days)} aria-label={pt("Period")} style={{ flex: "1 1 130px" }}>
          <option value="1">{pt("Last 24 hours")}</option>
          <option value="7">{pt("Last 7 days")}</option>
          <option value="30">{pt("Last 30 days")}</option>
          <option value="365">{pt("Last year")}</option>
          <option value="3650">{pt("Everything")}</option>
        </select>
        <button type="submit">{pt("Filter")}</button>
      </form>
      <div className="card table-wrap">
        <table>
          <thead><tr><th>{pt("When")}</th><th>{pt("Who")}</th><th>{pt("What")}</th><th>{pt("School")}</th><th>{pt("Details")}</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="small">{dateTime(r.created_at)}</td>
                <td className="small" dir="ltr" style={{ textAlign: "start" }}>{r.actor_email ?? (r.actor_role ?? r.actor_type)}</td>
                <td>{actionLabel(r.action, pt)}<div className="small muted" dir="ltr" style={{ textAlign: "start" }}>{r.action}</div></td>
                <td>{r.school_id ? <Link href={`/platform/schools/${r.school_id}`}>{r.school_name ?? "—"}</Link> : "—"}</td>
                <td className="small"><code style={{ wordBreak: "break-word" }}>{r.changes ? JSON.stringify(r.changes).slice(0, 300) : ""}</code></td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && <p className="muted">{pt("No platform actions yet.")}</p>}
        <Pager page={filter.page} hasNext={hasNext} href={(p) => `/platform/audit?${qs({ page: p })}`} pt={pt} />
      </div>
    </Shell>
  );
}
