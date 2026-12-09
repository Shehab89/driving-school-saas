import { one, withTenant } from "@/lib/db";
import Link from "next/link";
import { LanguageSwitcher } from "@/components/language-switcher";
import { PasswordForm } from "@/components/password-form";
import { Flash, sp, type SearchParams } from "@/components/ui";
import { CalendarSyncCard } from "@/components/calendar-sync";
import { currentFeedUrl } from "@/server/services/calendar-feed";
import { requireInstructorProfile } from "../data";
import { requireSchoolActor } from "@/server/auth/session";
import { userPrincipal } from "@/server/principal";
import { parseUserPrefs, updateUserPrefs } from "@/server/services/notification-prefs";
import { runAction } from "@/server/web";
import { getI18n } from "@/i18n/server";

async function savePrefs(fd: FormData) {
  "use server";
  const { t } = await getI18n();
  await runAction(async () => {
    const actor = await requireSchoolActor();
    await withTenant(actor.schoolId, (tx) => updateUserPrefs(tx, userPrincipal(actor), { lesson_soon: fd.get("lesson_soon") === "on" }));
  }, { back: "/instructor/profile", okMessage: t("common.saved") });
}

export default async function InstructorProfile({ searchParams }: { searchParams: SearchParams }) {
  const q = await sp(searchParams);
  const { actor, t, locale } = await requireInstructorProfile();
  const feed = await withTenant(actor.schoolId, (tx) => currentFeedUrl(tx, actor.userId));
  const mail = await withTenant(actor.schoolId, async (tx) => ({
    prefs: parseUserPrefs((await one<{ notification_prefs: unknown }>(tx, `SELECT notification_prefs FROM users WHERE id = $1`, [actor.userId]))?.notification_prefs),
    minutes: (await one<{ m: number }>(tx, `SELECT soon_reminder_minutes AS m FROM school_settings`))?.m ?? 0,
  }));
  const me = await withTenant(actor.schoolId, (tx) =>
    one<{ first_name: string; last_name: string; email: string | null; phone: string | null; license_categories: string[]; vehicle: string | null }>(
      tx,
      `SELECT i.first_name, i.last_name, i.email, i.phone, i.license_categories, v.brand || ' ' || v.model || ' (' || v.registration_number || ')' AS vehicle
         FROM instructors i LEFT JOIN vehicles v ON v.id = i.default_vehicle_id WHERE i.id = $1`,
      [actor.instructorId],
    ),
  );
  return (
    <>
      <div className="page-head"><h1>{t("instructor.profileTitle")}</h1></div>
      <Flash searchParams={q} />
      <section className="card spread">
        <strong>{t("common.language")}</strong>
        <LanguageSwitcher current={locale} label={t("common.language")} />
      </section>
      <section className="card">
        <dl className="kv">
          <dt>{t("common.instructor")}</dt><dd>{me?.first_name} {me?.last_name}</dd>
          <dt>{t("common.email")}</dt><dd dir="ltr">{me?.email ?? actor.email}</dd>
          <dt>{t("common.phone")}</dt><dd dir="ltr">{me?.phone ?? t("common.none")}</dd>
          <dt>{t("studentProfile.licence")}</dt><dd>{me?.license_categories.join(", ")}</dd>
          <dt>{t("common.vehicle")}</dt><dd>{me?.vehicle ?? t("common.noVehicle")}</dd>
        </dl>
      </section>
      {mail.minutes > 0 && (
        <form action={savePrefs} className="card">
          <strong>{t("instructor.emailsTitle")}</strong>
          <label className="switch" style={{ marginTop: 8 }}>{t("instructor.lessonSoonEmail", { minutes: mail.minutes })}<input type="checkbox" name="lesson_soon" defaultChecked={mail.prefs.lesson_soon} /></label>
          <button type="submit" className="sm" style={{ marginTop: 10 }}>{t("common.save")}</button>
        </form>
      )}
      <CalendarSyncCard url={feed} back="/instructor/profile" t={t} />
      <Link className="btn block" href="/instructor/availability" style={{ marginBottom: 10 }}>{t("instructor.availabilityTitle")}</Link>
      <Link className="btn block" href="/instructor/mileage" style={{ marginBottom: 10 }}>{t("instructor.mileage.title")}</Link>
      <PasswordForm t={t} back="/instructor/profile" />
      <form action="/logout" method="post">
        <button type="submit" className="block">{t("common.logout")}</button>
      </form>
    </>
  );
}
