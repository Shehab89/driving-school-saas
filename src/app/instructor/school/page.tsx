import Link from "next/link";
import { redirect } from "next/navigation";
import type { Translate } from "@/i18n";
import { can, isSchoolStaff, type Permission } from "@/lib/rbac";
import { loadInstructor } from "../data";

type Item = { href: string; key: string; need?: Permission; ownProfile?: boolean };

/**
 * "School" tab of the instructor app for owners and admins of a school with a team.
 * Shows only what the person's role may open; the screens themselves are the school
 * portal's, which work on a phone and keep a way back to this app.
 */
const GROUPS: Array<[string, Item[]]> = [
  ["instructor.staff.groupMine", [
    { href: "/instructor/availability", key: "instructor.solo.workingHours", ownProfile: true },
    { href: "/instructor/mileage", key: "instructor.solo.mileage", ownProfile: true },
  ]],
  ["instructor.staff.groupManage", [
    { href: "/admin/calendar", key: "instructor.staff.allCalendar", need: "lessons:read_all" },
    { href: "/admin/students", key: "instructor.staff.allStudents", need: "students:read_all" },
    { href: "/admin/instructors", key: "instructor.staff.instructors", need: "instructors:write" },
    { href: "/admin/exams", key: "instructor.solo.cbrExams", need: "lessons:read_all" },
    { href: "/admin/payments", key: "instructor.staff.payments", need: "payments:read_all" },
    { href: "/admin/messages", key: "instructor.solo.messageStudents", need: "students:write" },
    { href: "/admin/vehicles", key: "instructor.staff.cars", need: "vehicles:write" },
    { href: "/admin/reports", key: "instructor.solo.reports", need: "school:view_reports" },
    { href: "/admin/bookkeeping", key: "instructor.solo.bookkeeping", need: "payments:read_all" },
  ]],
  ["instructor.staff.groupOwner", [
    { href: "/admin/billing", key: "instructor.staff.prices", need: "pricing:write" },
    { href: "/admin/team", key: "instructor.staff.team", need: "team:manage" },
    { href: "/admin/settings", key: "instructor.solo.schoolSettings", need: "school:manage_settings" },
  ]],
];

export default async function InstructorSchool() {
  const { actor, t } = await loadInstructor();
  if (!isSchoolStaff(actor.role)) redirect("/instructor");
  const tr = (k: string) => t(k as Parameters<Translate>[0]);
  const groups = GROUPS.map(([title, items]) => [title, items.filter((i) => (!i.need || can(actor.role, i.need)) && (!i.ownProfile || actor.instructorId))] as const).filter(([, items]) => items.length > 0);
  return (
    <>
      <h1>{t("instructor.staff.title")}</h1>
      <p className="sub">{t("instructor.staff.intro")}</p>
      {groups.map(([title, items]) => (
        <section key={title} className="card" data-testid={`staff-${title.split(".").pop()}`}>
          <h2>{tr(title)}</h2>
          {items.map((i) => (
            <Link key={i.href} className="list-row" href={i.href}>
              <span>{tr(i.key)}</span>
              <span className="flip" aria-hidden>›</span>
            </Link>
          ))}
        </section>
      ))}
      <section className="card">
        <Link className="list-row" href="/admin">
          <span>{t("instructor.solo.fullPortal")}<span className="sub" style={{ display: "block" }}>{t("instructor.solo.fullPortalHint")}</span></span>
          <span className="flip" aria-hidden>›</span>
        </Link>
        <Link className="list-row" href="/instructor/profile">{t("common.profile")} <span className="flip" aria-hidden>›</span></Link>
        <form action="/logout" method="post"><button type="submit" className="ghost block">{t("instructor.solo.logout")}</button></form>
      </section>
    </>
  );
}
