import Link from "next/link";
import { after } from "next/server";
import { Flash, Shell, sp, type SearchParams } from "@/components/ui";
import { requireActor, requirePage } from "@/server/auth/session";
import { createSchool } from "@/server/services/schools";
import { listPlans, listSchools, schoolFilterSchema } from "@/server/services/platform";
import { platformSettings } from "@/server/services/platform-settings";
import { deliverNotifications } from "@/server/jobs";
import { runAction, str } from "@/server/web";
import { getPt } from "@/i18n/server";
import { HealthPill, SchoolStatusBadge, platformI18n, subStatusLabel } from "@/components/platform-parts";

async function create(fd: FormData) {
  "use server";
  const pt = await getPt();
  let id = "";
  await runAction(async () => {
    const actor = await requireActor("platform:manage_schools");
    const s = await createSchool(
      {
        name: str(fd, "name"),
        slug: str(fd, "slug"),
        timezone: str(fd, "timezone") || "Europe/Amsterdam",
        currency: str(fd, "currency") || "EUR",
        email: str(fd, "ownerEmail") || undefined,
        phone: str(fd, "phone") || undefined,
        ownerEmail: str(fd, "ownerEmail"),
        ownerName: str(fd, "ownerName"),
        planCode: str(fd, "plan") || "starter",
      },
      actor.userId,
    );
    id = s.id;
    after(() => deliverNotifications(10).catch(() => undefined));
  }, { back: "/platform/schools?new=1", success: () => `/platform/schools/${id}`, okMessage: pt("School created and owner invited") });
}

/** Every school, with search, filters, a health score and a spreadsheet download. */
export default async function PlatformSchools({ searchParams }: { searchParams: SearchParams }) {
  const q = await sp(searchParams);
  const actor = await requirePage("platform:view_stats");
  const { pt, date, money } = await platformI18n();
  const parsed = schoolFilterSchema.safeParse({ q: q.q, status: q.status, plan: q.plan, sort: q.sort });
  const filter = parsed.success ? parsed.data : schoolFilterSchema.parse({});
  const [schools, plans, settings] = await Promise.all([listSchools(filter), listPlans(), platformSettings()]);
  const qs = new URLSearchParams({ q: filter.q, status: filter.status, plan: filter.plan }).toString();
  return (
    <Shell role={actor.role} title="Drivolt">
      <div className="page-title"><div><h1>{pt("Schools")}</h1><p className="muted">{pt("{count} schools shown", { count: schools.length })}</p></div>
        <a className="btn" href={`/api/platform/schools/csv?${qs}`}>{pt("Download as spreadsheet")}</a>
      </div>
      <Flash searchParams={q} />
      <form className="card filters row" method="get" style={{ flexWrap: "wrap", gap: 8 }}>
        <input name="q" defaultValue={filter.q} placeholder={pt("Search name, School ID or owner e-mail")} aria-label={pt("Search")} style={{ flex: "2 1 220px" }} />
        <select name="status" defaultValue={filter.status} aria-label={pt("Status")} style={{ flex: "1 1 140px" }}>
          <option value="">{pt("All statuses")}</option>
          <option value="live">{pt("Using Drivolt now")}</option>
          <option value="trial">{pt("Trial")}</option>
          <option value="active">{pt("Active")}</option>
          <option value="suspended">{pt("Paused")}</option>
          <option value="closed">{pt("Closed")}</option>
        </select>
        <select name="plan" defaultValue={filter.plan} aria-label={pt("Plan")} style={{ flex: "1 1 140px" }}>
          <option value="">{pt("All plans")}</option>
          {plans.map((p) => <option key={p.id} value={p.code}>{p.name}</option>)}
          <option value="none">{pt("No plan")}</option>
        </select>
        <select name="sort" defaultValue={filter.sort} aria-label={pt("Sort")} style={{ flex: "1 1 140px" }}>
          <option value="newest">{pt("Newest first")}</option>
          <option value="name">{pt("Name")}</option>
          <option value="health">{pt("Health (worst first)")}</option>
          <option value="students">{pt("Most students")}</option>
          <option value="lessons">{pt("Most lessons")}</option>
          <option value="revenue">{pt("Most revenue")}</option>
        </select>
        <button type="submit">{pt("Filter")}</button>
      </form>

      <div className="card table-wrap">
        <table>
          <thead><tr><th>{pt("School")}</th><th>{pt("Status")}</th><th>{pt("Plan")}</th><th>{pt("Health")}</th><th>{pt("Students")}</th><th>{pt("Lessons 30d")}</th><th>{pt("Owner")}</th><th>{pt("Created")}</th></tr></thead>
          <tbody>
            {schools.map((s) => (
              <tr key={s.id}>
                <td><Link href={`/platform/schools/${s.id}`}><strong>{s.name}</strong></Link><div className="small muted" dir="ltr" style={{ textAlign: "start" }}>{s.slug}</div></td>
                <td><SchoolStatusBadge status={s.status} pt={pt} />{s.status_reason && <div className="small muted">{s.status_reason}</div>}</td>
                <td>{s.plan ?? "—"}<div className="small muted">{subStatusLabel(s.subscription_status, pt)}{s.subscription_status === "trialing" && s.trial_ends_at ? ` · ${pt("until {date}", { date: date(s.trial_ends_at) })}` : ""}{s.plan_price_cents !== null && s.subscription_status === "active" ? ` · ${money(s.plan_price_cents)}` : ""}</div></td>
                <td><HealthPill score={s.health} pt={pt} /></td>
                <td>{s.students}<div className="small muted">{pt("{count} instructors", { count: s.instructors })}</div></td>
                <td>{s.lessons_30d}</td>
                <td className="small"><span dir="ltr">{s.owner_email ?? "—"}</span><div className="muted">{s.owner_status === "invited" ? pt("Invitation not accepted") : pt("Last sign-in {date}", { date: date(s.owner_last_login) })}</div></td>
                <td className="small">{date(s.created_at)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {schools.length === 0 && <p className="muted">{pt("No schools match.")}</p>}
      </div>

      <details className="card" id="new" open={q.new === "1" || schools.length === 0}>
        <summary><strong>{pt("New school")}</strong></summary>
        <form action={create} style={{ marginTop: 12 }}>
          <div className="fields">
            <div className="field"><label htmlFor="name">{pt("School name")}</label><input id="name" name="name" required /></div>
            <div className="field"><label htmlFor="slug">{pt("School ID (letters, digits and -)")}</label><input id="slug" name="slug" pattern="[a-z0-9][a-z0-9\-]+[a-z0-9]" required dir="ltr" /></div>
            <div className="field"><label htmlFor="ownerName">{pt("Owner name")}</label><input id="ownerName" name="ownerName" required /></div>
            <div className="field"><label htmlFor="ownerEmail">{pt("Owner e-mail")}</label><input id="ownerEmail" name="ownerEmail" type="email" required dir="ltr" /></div>
            <div className="field"><label htmlFor="phone">{pt("Phone")}</label><input id="phone" name="phone" type="tel" dir="ltr" /></div>
            <div className="field"><label htmlFor="plan">{pt("Plan")}</label><select id="plan" name="plan" defaultValue={settings.default_plan_code}>{plans.filter((p) => p.is_active).map((p) => <option key={p.code} value={p.code}>{p.name} · {money(p.monthly_price_cents)}</option>)}</select></div>
            <div className="field"><label htmlFor="timezone">{pt("Timezone")}</label><input id="timezone" name="timezone" defaultValue="Europe/Amsterdam" dir="ltr" /></div>
            <div className="field"><label htmlFor="currency">{pt("Currency")}</label><input id="currency" name="currency" defaultValue="EUR" maxLength={3} dir="ltr" /></div>
          </div>
          <p className="small muted">{pt("The school starts with a free trial of {days} days. The owner gets an e-mail to set a password.", { days: settings.default_trial_days })}</p>
          <button className="primary">{pt("Create school and invite the owner")}</button>
        </form>
      </details>
    </Shell>
  );
}
