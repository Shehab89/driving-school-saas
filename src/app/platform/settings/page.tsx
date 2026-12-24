import { Flash, Shell, sp, type SearchParams } from "@/components/ui";
import { requireActor, requirePage } from "@/server/auth/session";
import { listPlans } from "@/server/services/platform";
import { platformSettings, updatePlatformSettings } from "@/server/services/platform-settings";
import { bool, num, runAction, str } from "@/server/web";
import { getPt } from "@/i18n/server";
import { platformI18n } from "@/components/platform-parts";
import { DateField } from "@/components/date-field";
import { ValidationError } from "@/lib/errors";

async function save(fd: FormData) {
  "use server";
  const pt = await getPt();
  await runAction(async () => {
    const actor = await requireActor("platform:manage_schools");
    const until = str(fd, "notice_until");
    const untilDate = until ? new Date(`${until}T23:59:59`) : null;
    if (untilDate && Number.isNaN(untilDate.getTime())) throw new ValidationError("Choose a date.");
    await updatePlatformSettings(
      {
        notice_text: str(fd, "notice_text"),
        notice_tone: str(fd, "notice_tone") === "warning" ? "warning" : "info",
        notice_until: untilDate,
        default_plan_code: str(fd, "default_plan_code"),
        default_trial_days: num(fd, "default_trial_days") ?? 30,
        require_mfa_platform: bool(fd, "require_mfa_platform"),
        require_mfa_owners: bool(fd, "require_mfa_owners"),
        support_email: str(fd, "support_email"),
      },
      actor.userId,
    );
  }, { back: "/platform/settings", okMessage: pt("Platform settings saved") });
}

/** Rules for the whole service: notice to all schools, new-school defaults, sign-in security. */
export default async function PlatformSettingsPage({ searchParams }: { searchParams: SearchParams }) {
  const q = await sp(searchParams);
  const actor = await requirePage("platform:view_stats");
  const { pt, dateTime, locale, dateLabels } = await platformI18n();
  const [s, plans] = await Promise.all([platformSettings(true), listPlans()]);
  return (
    <Shell role={actor.role} title="Drivolt">
      <div className="page-title"><div><h1>{pt("Platform settings")}</h1><p className="muted">{pt("Last changed {date}", { date: dateTime(s.updated_at) })}</p></div></div>
      <Flash searchParams={q} />
      <form action={save}>
        <section className="card">
          <h2>{pt("Notice to all schools")}</h2>
          <p className="small muted">{pt("Shown at the top of every school's portal, for example before planned maintenance. Leave empty to show nothing.")}</p>
          <div className="field"><label htmlFor="notice_text">{pt("Text")}</label><textarea id="notice_text" name="notice_text" rows={3} maxLength={500} defaultValue={s.notice_text ?? ""} placeholder={pt("Sunday 05:00–06:00 Drivolt gets an update and may be unavailable for a few minutes.")} /></div>
          <div className="fields">
            <div className="field"><label htmlFor="notice_tone">{pt("Kind")}</label><select id="notice_tone" name="notice_tone" defaultValue={s.notice_tone}><option value="info">{pt("Information (blue)")}</option><option value="warning">{pt("Warning (orange)")}</option></select></div>
            <div className="field"><label htmlFor="notice_until">{pt("Show until (optional)")}</label><DateField id="notice_until" name="notice_until" locale={locale} labels={dateLabels} defaultValue={s.notice_until ? new Date(s.notice_until).toISOString().slice(0, 10) : ""} /></div>
          </div>
        </section>
        <section className="card">
          <h2>{pt("New schools")}</h2>
          <div className="fields">
            <div className="field"><label htmlFor="default_plan_code">{pt("Default plan")}</label><select id="default_plan_code" name="default_plan_code" defaultValue={s.default_plan_code}>{plans.filter((p) => p.is_active).map((p) => <option key={p.code} value={p.code}>{p.name}</option>)}</select></div>
            <div className="field"><label htmlFor="default_trial_days">{pt("Free trial (days)")}</label><input id="default_trial_days" name="default_trial_days" type="number" min={0} max={365} defaultValue={s.default_trial_days} /></div>
            <div className="field"><label htmlFor="support_email">{pt("Support e-mail for schools")}</label><input id="support_email" name="support_email" type="email" defaultValue={s.support_email ?? ""} placeholder="support@drivolt.nl" dir="ltr" /></div>
          </div>
        </section>
        <section className="card">
          <h2>{pt("Sign-in security")}</h2>
          <label className="switch">{pt("Platform admins must use two-step sign-in")}<input type="checkbox" name="require_mfa_platform" defaultChecked={s.require_mfa_platform} /></label>
          <label className="switch">{pt("School owners must use two-step sign-in")}<input type="checkbox" name="require_mfa_owners" defaultChecked={s.require_mfa_owners} /></label>
          <p className="small muted">{pt("When required, the person is asked to set it up at their next visit and can do nothing else until it is on. Office staff can always turn it on for themselves under My account.")}</p>
        </section>
        <div className="save-bar"><button type="submit" className="primary">{pt("Save settings")}</button></div>
      </form>
    </Shell>
  );
}
