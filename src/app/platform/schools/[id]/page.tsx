import Link from "next/link";
import { notFound } from "next/navigation";
import { after } from "next/server";
import { Badge, Flash, Shell, sp, type SearchParams } from "@/components/ui";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { requireActor, requirePage } from "@/server/auth/session";
import { platformSchoolDetail, sendOwnerAccessLink } from "@/server/services/support";
import { setSchoolPlan } from "@/server/services/schools";
import {
  SCHOOL_STATUSES,
  addSchoolNote,
  changeSchoolStatus,
  deleteSchoolNote,
  extendTrial,
  healthScore,
  listPlans,
  resetSchoolUserMfa,
  schoolNotes,
  schoolProfile,
  schoolStaffAccounts,
  schoolSubscription,
  setPaidUntil,
  toggleNotePin,
  updateSchoolProfile,
} from "@/server/services/platform";
import { deliverNotifications } from "@/server/jobs";
import { num, runAction, str } from "@/server/web";
import { deleteSchoolData } from "@/server/services/school-data";
import { getPt } from "@/i18n/server";
import { HealthPill, SchoolStatusBadge, SubNav, actionLabel, platformI18n, schoolStatusLabel, subStatusLabel } from "@/components/platform-parts";
import { DateField } from "@/components/date-field";

const back = (id: string, tab: string) => `/platform/schools/${id}?tab=${tab}`;

async function ownerLink(schoolId: string) {
  "use server";
  const pt = await getPt();
  let kind = "";
  await runAction(async () => {
    const actor = await requireActor("platform:manage_schools");
    kind = await sendOwnerAccessLink(schoolId, actor.userId);
    after(() => deliverNotifications(10).catch(() => undefined));
  }, { back: back(schoolId, "overview"), okMessage: () => (kind === "invite" ? pt("A new invitation was sent to the owner") : pt("A password reset link was sent to the owner")) });
}

async function deleteSchool(schoolId: string, fd: FormData) {
  "use server";
  const pt = await getPt();
  await runAction(async () => {
    const actor = await requireActor("platform:manage_schools");
    await deleteSchoolData(schoolId, actor.userId, { confirmSlug: str(fd, "confirmSlug"), reason: str(fd, "reason") });
  }, { back: back(schoolId, "status"), success: "/platform/schools", okMessage: pt("All data of the school was deleted. A record of the deletion is kept.") });
}

async function saveProfile(schoolId: string, fd: FormData) {
  "use server";
  const pt = await getPt();
  await runAction(async () => {
    const actor = await requireActor("platform:manage_schools");
    await updateSchoolProfile(schoolId, { name: str(fd, "name"), email: str(fd, "email"), phone: str(fd, "phone"), address: str(fd, "address"), timezone: str(fd, "timezone"), locale: str(fd, "locale") as "en" }, actor.userId);
  }, { back: back(schoolId, "details"), okMessage: pt("School details saved") });
}

async function saveStatus(schoolId: string, fd: FormData) {
  "use server";
  const pt = await getPt();
  await runAction(async () => {
    const actor = await requireActor("platform:manage_schools");
    await changeSchoolStatus(schoolId, str(fd, "status") as "active", str(fd, "reason"), actor.userId);
  }, { back: back(schoolId, "status"), okMessage: pt("Status changed") });
}

async function savePlan(schoolId: string, fd: FormData) {
  "use server";
  const pt = await getPt();
  await runAction(async () => {
    const actor = await requireActor("platform:manage_subscriptions");
    await setSchoolPlan(schoolId, str(fd, "planId"), str(fd, "subStatus") as "active", actor.userId);
  }, { back: back(schoolId, "billing"), okMessage: pt("Subscription updated") });
}

async function trial(schoolId: string, fd: FormData) {
  "use server";
  const pt = await getPt();
  await runAction(async () => {
    const actor = await requireActor("platform:manage_subscriptions");
    await extendTrial(schoolId, num(fd, "days") ?? 0, actor.userId);
  }, { back: back(schoolId, "billing"), okMessage: pt("Trial extended") });
}

async function paidUntil(schoolId: string, fd: FormData) {
  "use server";
  const pt = await getPt();
  await runAction(async () => {
    const actor = await requireActor("platform:manage_subscriptions");
    const d = new Date(`${str(fd, "until")}T23:59:59`);
    if (Number.isNaN(d.getTime())) throw new ValidationError("Choose a date.");
    await setPaidUntil(schoolId, d, actor.userId);
  }, { back: back(schoolId, "billing"), okMessage: pt("Saved") });
}

async function addNote(schoolId: string, fd: FormData) {
  "use server";
  const pt = await getPt();
  await runAction(async () => {
    const actor = await requireActor("platform:manage_schools");
    await addSchoolNote(schoolId, str(fd, "body"), actor.userId);
  }, { back: back(schoolId, "notes"), okMessage: pt("Note added") });
}

async function noteAction(schoolId: string, fd: FormData) {
  "use server";
  const pt = await getPt();
  await runAction(async () => {
    const actor = await requireActor("platform:manage_schools");
    if (str(fd, "op") === "delete") await deleteSchoolNote(str(fd, "noteId"), actor.userId);
    else await toggleNotePin(str(fd, "noteId"), actor.userId);
  }, { back: back(schoolId, "notes"), okMessage: pt("Saved") });
}

async function resetMfa(schoolId: string, fd: FormData) {
  "use server";
  const pt = await getPt();
  await runAction(async () => {
    const actor = await requireActor("platform:manage_schools");
    await resetSchoolUserMfa(schoolId, str(fd, "userId"), str(fd, "reason"), actor.userId);
  }, { back: back(schoolId, "overview"), okMessage: pt("Two-step sign-in was reset. They were signed out everywhere.") });
}

type Tab = "overview" | "billing" | "details" | "notes" | "support" | "status";

/** One school, everything the platform may see and change, in tabs. */
export default async function PlatformSchoolPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SearchParams }) {
  const { id } = await params;
  const q = await sp(searchParams);
  const actor = await requirePage("platform:view_stats");
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const tab = (["overview", "billing", "details", "notes", "support", "status"].includes(q.tab ?? "") ? q.tab : "overview") as Tab;
  const { pt, date, dateTime, money, locale, dateLabels } = await platformI18n();
  let d;
  try {
    // The detail view (and its audit record) only loads on the support tab.
    d = await platformSchoolDetail(id, actor.userId, { withSupport: tab === "support" });
  } catch (err) {
    if (err instanceof NotFoundError) notFound();
    throw err;
  }
  const [profile, sub, plans, notes, staff] = await Promise.all([schoolProfile(id), schoolSubscription(id), listPlans(), schoolNotes(id), schoolStaffAccounts(id)]);
  const u = d.usage;
  const owner = d.owners[0];
  const health = healthScore({ lessons_30d: u.lessons_30d, owner_last_login: owner?.last_login_at ?? null, subscription_status: u.sub_status, failed_emails_7d: u.failed_notifications_7d, status: d.school.status });
  const tabs = [
    { key: "overview", label: pt("Overview") },
    { key: "billing", label: pt("Plan and billing") },
    { key: "details", label: pt("School details") },
    { key: "notes", label: `${pt("Notes")}${notes.length ? ` (${notes.length})` : ""}` },
    { key: "support", label: pt("Support access") },
    { key: "status", label: pt("Status and end of contract") },
  ].map((t) => ({ ...t, href: back(id, t.key) }));
  const pinned = notes.filter((n) => n.pinned);

  return (
    <Shell role={actor.role} title="Drivolt">
      <p><Link href="/platform/schools">← {pt("All schools")}</Link></p>
      <div className="page-title">
        <div>
          <h1>{d.school.name} <SchoolStatusBadge status={d.school.status} pt={pt} /></h1>
          <p className="muted" dir="auto">{d.school.slug} · {u.plan ?? pt("No plan")} ({subStatusLabel(u.sub_status, pt)}) · <HealthPill score={health} pt={pt} /></p>
        </div>
      </div>
      <Flash searchParams={q} />
      {pinned.map((n) => <div key={n.id} className="platform-notice warning"><strong>📌</strong> {n.body}</div>)}
      <SubNav items={tabs} current={tab} />

      {tab === "overview" && (
        <>
          <div className="kpi-grid four">
            <div className="card ch-tile"><div className="ch-tile-label">{pt("Active students (plan limit)")}</div><div className="ch-tile-value num" dir="ltr">{u.students}{u.max_active_students ? ` / ${u.max_active_students}` : ""}</div></div>
            <div className="card ch-tile"><div className="ch-tile-label">{pt("Active instructors (plan limit)")}</div><div className="ch-tile-value num" dir="ltr">{u.instructors}{u.max_instructors ? ` / ${u.max_instructors}` : ""}</div></div>
            <div className="card ch-tile"><div className="ch-tile-label">{pt("Lessons given, last 30 days")}</div><div className="ch-tile-value num">{u.lessons_30d}</div><div className="kpi-sub">{pt("{count} upcoming", { count: u.upcoming })}</div></div>
            <div className="card ch-tile"><div className="ch-tile-label">{pt("Failed e-mails (7 days)")}</div><div className="ch-tile-value num">{u.failed_notifications_7d}</div></div>
          </div>
          <div className="grid two">
            <section className="card">
              <h2>{pt("Owner and office accounts")}</h2>
              <div className="table-wrap"><table><tbody>
                {staff.map((s) => (
                  <tr key={s.id}>
                    <td className="small"><span dir="ltr">{s.email}</span><div className="muted">{s.role === "school_owner" ? pt("Owner") : pt("Office staff")}</div></td>
                    <td><Badge value={s.status === "active" ? "active" : "pending"} label={s.status === "active" ? pt("Active") : s.status === "invited" ? pt("Invited") : pt("Turned off")} /></td>
                    <td className="small">{s.mfa ? <span className="badge success">{pt("Two-step on")}</span> : <span className="badge">{pt("Two-step off")}</span>}</td>
                    <td className="small muted">{pt("Last sign-in {date}", { date: date(s.last_login_at) })}</td>
                  </tr>
                ))}
              </tbody></table></div>
              <form action={ownerLink.bind(null, id)} style={{ marginTop: 10 }}>
                <button type="submit">{pt("Send the owner a sign-in recovery link")}</button>
              </form>
              <p className="small muted">{pt("The link goes only to the owner's own e-mail address. This action is recorded in the school's audit log.")}</p>
              {staff.some((s) => s.mfa) && (
                <details style={{ marginTop: 8 }}>
                  <summary className="small">{pt("Someone lost their phone and recovery codes?")}</summary>
                  <form action={resetMfa.bind(null, id)} className="fields" style={{ marginTop: 8 }}>
                    <div className="field"><label htmlFor="mfaUser">{pt("Account")}</label><select id="mfaUser" name="userId">{staff.filter((s) => s.mfa).map((s) => <option key={s.id} value={s.id}>{s.email}</option>)}</select></div>
                    <div className="field"><label htmlFor="mfaReason">{pt("How did you check it is really them?")}</label><input id="mfaReason" name="reason" required placeholder={pt("Called the owner on the number in the contract")} /></div>
                    <div><button type="submit" className="danger">{pt("Reset two-step sign-in")}</button></div>
                  </form>
                </details>
              )}
            </section>
            <section className="card">
              <h2>{pt("Contact and contract")}</h2>
              <dl className="kv">
                <dt>{pt("School ID")}</dt><dd dir="ltr" style={{ textAlign: "start" }}>{d.school.slug}</dd>
                <dt>{pt("E-mail")}</dt><dd dir="ltr" style={{ textAlign: "start" }}>{d.school.email ?? "—"}</dd>
                <dt>{pt("Phone")}</dt><dd dir="ltr" style={{ textAlign: "start" }}>{d.school.phone ?? "—"}</dd>
                <dt>{pt("Cars")}</dt><dd>{u.vehicles}</dd>
                <dt>{pt("Customer since")}</dt><dd>{date(d.school.created_at)}</dd>
                <dt>{pt("Trial until")}</dt><dd>{date(u.trial_ends_at)}</dd>
                <dt>{pt("Paid until")}</dt><dd>{date(sub?.current_period_end ?? null)}</dd>
              </dl>
              {notes[0] && <p className="small"><strong>{pt("Latest note")}:</strong> {notes[0].body}</p>}
            </section>
          </div>
        </>
      )}

      {tab === "billing" && (
        <div className="grid two">
          <form action={savePlan.bind(null, id)} className="card">
            <h2>{pt("Plan")}</h2>
            <div className="field"><label htmlFor="planId">{pt("Plan")}</label>
              <select id="planId" name="planId" defaultValue={sub?.plan_id}>{plans.filter((p) => p.is_active || p.id === sub?.plan_id).map((p) => <option key={p.id} value={p.id}>{p.name} · {money(p.monthly_price_cents)} {pt("a month excl. BTW")}</option>)}</select>
            </div>
            <div className="field"><label htmlFor="subStatus">{pt("Subscription status")}</label>
              <select id="subStatus" name="subStatus" defaultValue={sub?.status ?? "trialing"}>
                <option value="trialing">{subStatusLabel("trialing", pt)}</option>
                <option value="active">{subStatusLabel("active", pt)}</option>
                <option value="past_due">{subStatusLabel("past_due", pt)}</option>
                <option value="cancelled">{subStatusLabel("cancelled", pt)}</option>
              </select>
            </div>
            <button type="submit" className="primary">{pt("Save plan")}</button>
            <p className="small muted">{pt("Billing is done by hand for now: send the invoice yourself, then set the status to Paying and the paid-until date.")}</p>
          </form>
          <div>
            <form action={trial.bind(null, id)} className="card">
              <h2>{pt("Extend the trial")}</h2>
              {sub?.status === "trialing" ? (
                <>
                  <p className="small muted">{pt("Trial until {date}", { date: date(sub.trial_ends_at) })}</p>
                  <div className="row">
                    <select name="days" aria-label={pt("Days")} defaultValue="14" style={{ width: "auto" }}>
                      {[7, 14, 30, 60, 90].map((n) => <option key={n} value={n}>{pt("{count} days", { count: n })}</option>)}
                    </select>
                    <button type="submit">{pt("Extend")}</button>
                  </div>
                </>
              ) : <p className="muted small">{pt("This school is not on a trial.")}</p>}
            </form>
            <form action={paidUntil.bind(null, id)} className="card">
              <h2>{pt("Paid until")}</h2>
              <p className="small muted">{pt("Currently: {date}", { date: date(sub?.current_period_end ?? null) })}</p>
              <div className="field"><label htmlFor="until">{pt("Paid until")}</label><DateField id="until" name="until" required locale={locale} labels={dateLabels} defaultValue={sub?.current_period_end ? new Date(sub.current_period_end).toISOString().slice(0, 10) : ""} /></div><button type="submit">{pt("Save")}</button>
            </form>
          </div>
        </div>
      )}

      {tab === "details" && profile && (
        <form action={saveProfile.bind(null, id)} className="card">
          <h2>{pt("School details")}</h2>
          <div className="fields">
            <div className="field"><label htmlFor="name">{pt("School name")}</label><input id="name" name="name" defaultValue={profile.name} required /></div>
            <div className="field"><label htmlFor="email">{pt("E-mail")}</label><input id="email" name="email" type="email" defaultValue={profile.email ?? ""} dir="ltr" /></div>
            <div className="field"><label htmlFor="phone">{pt("Phone")}</label><input id="phone" name="phone" defaultValue={profile.phone ?? ""} dir="ltr" /></div>
            <div className="field"><label htmlFor="address">{pt("Address")}</label><input id="address" name="address" defaultValue={profile.address ?? ""} /></div>
            <div className="field"><label htmlFor="timezone">{pt("Timezone")}</label><input id="timezone" name="timezone" defaultValue={profile.timezone} dir="ltr" /></div>
            <div className="field"><label htmlFor="locale">{pt("Language of e-mails to students")}</label>
              <select id="locale" name="locale" defaultValue={profile.locale}><option value="nl">Nederlands</option><option value="en">English</option><option value="ar">العربية</option></select>
            </div>
          </div>
          <button type="submit" className="primary">{pt("Save")}</button>
        </form>
      )}

      {tab === "notes" && (
        <div className="grid two">
          <form action={addNote.bind(null, id)} className="card">
            <h2>{pt("New note")}</h2>
            <p className="small muted">{pt("Only the platform team sees these notes, never the school. No students' personal data, please.")}</p>
            <textarea name="body" rows={5} maxLength={2000} required aria-label={pt("Note")} placeholder={pt("Called the owner: wants to start paying from February.")} />
            <button type="submit" className="primary" style={{ marginTop: 8 }}>{pt("Add note")}</button>
          </form>
          <section className="card">
            <h2>{pt("Notes")}</h2>
            {notes.length === 0 && <p className="muted">{pt("No notes yet.")}</p>}
            {notes.map((n) => (
              <div key={n.id} className={`note-item${n.pinned ? " pinned" : ""}`}>
                <div style={{ whiteSpace: "pre-wrap" }}>{n.body}</div>
                <div className="spread small muted" style={{ marginTop: 4 }}>
                  <span>{n.author_email} · {dateTime(n.created_at)}</span>
                  <form action={noteAction.bind(null, id)} className="row">
                    <input type="hidden" name="noteId" value={n.id} />
                    <button type="submit" name="op" value="pin" className="ghost sm">{n.pinned ? pt("Unpin") : pt("Pin")}</button>
                    <button type="submit" name="op" value="delete" className="ghost sm">{pt("Delete")}</button>
                  </form>
                </div>
              </div>
            ))}
          </section>
        </div>
      )}

      {tab === "support" && (
        <div className="card">
          <h2>{pt("Support access")}</h2>
          {!d.grant ? (
            <p className="muted">{pt("The owner has not granted support access. Only the counts are shown. Ask the owner to grant access under Support in their portal.")}</p>
          ) : (
            <>
              <p>{pt("Access granted until {date}. Reason: {reason}. This view was recorded in the school's audit log.", { date: dateTime(d.grant.expires_at), reason: d.grant.reason })}</p>
              <h3>{pt("Team")}</h3>
              <div className="table-wrap"><table><tbody>{d.support!.team.map((m, i) => <tr key={i}><td dir="ltr">{m.email}</td><td>{m.role}</td><td>{m.status}</td><td className="small">{dateTime(m.last_login_at)}</td></tr>)}</tbody></table></div>
              <h3>{pt("Failed e-mails")}</h3>
              {d.support!.failedNotifications.length === 0 ? <p className="muted">{pt("None.")}</p> : (
                <div className="table-wrap"><table><tbody>{d.support!.failedNotifications.map((n, i) => <tr key={i}><td className="small">{dateTime(n.created_at)}</td><td>{n.type}</td><td className="small">{n.last_error}</td><td>{n.attempts}</td></tr>)}</tbody></table></div>
              )}
              <h3>{pt("Recent activity")}</h3>
              <div className="table-wrap"><table><tbody>{d.support!.auditTrail.map((a, i) => <tr key={i}><td className="small">{dateTime(a.created_at)}</td><td>{actionLabel(a.action, pt)}</td><td>{a.entity_type}</td><td>{a.actor_type}</td></tr>)}</tbody></table></div>
              <h3>{pt("Settings")}</h3>
              <pre className="small" style={{ whiteSpace: "pre-wrap" }}>{JSON.stringify(d.support!.settings, null, 2)}</pre>
            </>
          )}
        </div>
      )}

      {tab === "status" && (
        <>
          <form action={saveStatus.bind(null, id)} className="card">
            <h2>{pt("Status")}</h2>
            <p className="small muted">{pt("Paused or closed schools cannot sign in; everyone who is signed in is signed out at once.")}</p>
            {profile?.status_reason && <p className="small">{pt("Reason given: {reason}", { reason: profile.status_reason })}</p>}
            <div className="fields">
              <div className="field"><label htmlFor="status">{pt("Status")}</label>
                <select id="status" name="status" defaultValue={d.school.status}>{SCHOOL_STATUSES.map((s) => <option key={s} value={s}>{schoolStatusLabel(s, pt)}</option>)}</select>
              </div>
              <div className="field"><label htmlFor="reason">{pt("Reason (needed to pause or close)")}</label><input id="reason" name="reason" maxLength={300} placeholder={pt("Invoice of December not paid")} /></div>
            </div>
            <button type="submit">{pt("Change status")}</button>
          </form>
          <div className="card danger-zone" id="end-of-contract">
            <h2>{pt("End of contract: hand over and delete the data")}</h2>
            {d.school.status !== "closed" ? (
              <p className="muted">{pt("While the school is open, the owner downloads all data under Settings → Privacy. To end the contract, set the school to Closed above first; then you can download its data here and delete it.")}</p>
            ) : (
              <>
                <p>{pt("Closed since {date}. Under the processing agreement all data must be deleted within 30 days of the end of the contract, after the school has had its copy.", { date: dateTime(d.school.closed_at) })}</p>
                <p><a className="btn" href={`/api/platform/schools/${d.school.id}/export`}>{pt("Download all data (ZIP)")}</a> <span className="small muted">{pt("Send it to the owner by a safe route (not as a plain e-mail attachment). The download is recorded in the school's audit log.")}</span></p>
                <form action={deleteSchool.bind(null, d.school.id)} className="fields">
                  <div className="field"><label htmlFor="confirmSlug">{pt("Type the School ID {slug} to confirm", { slug: d.school.slug })}</label><input id="confirmSlug" name="confirmSlug" autoComplete="off" required dir="ltr" /></div>
                  <div className="field"><label htmlFor="delReason">{pt("Reason (no personal data)")}</label><input id="delReason" name="reason" required placeholder="Contract ended 31-01-2027, export sent 02-02-2027" /></div>
                  <div><button type="submit" className="danger">{pt("Delete all data of this school permanently")}</button></div>
                </form>
                <p className="small muted">{pt("This cannot be undone. Students, staff, lessons, invoices, payments, messages and the audit log of this school are removed. Copies in database backups disappear when those backups expire.")}</p>
              </>
            )}
          </div>
        </>
      )}
    </Shell>
  );
}
