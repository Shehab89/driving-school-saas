import Link from "next/link";
import type { Translate } from "@/i18n";
import { BrandStyle, SchoolMark, type SchoolBrandView } from "./school-brand";
import { TabBar } from "./tab-bar";
import { WebAppCard } from "./web-app-card";
import { webPushPublicKey } from "@/server/push/providers";

const WEBAPP_KEYS = ["installTitle", "installBody", "installButton", "iosSteps", "iosPushNote", "pushTitle", "pushBody", "pushButton", "pushOn", "pushOff", "pushBlocked", "pushFailed", "later"] as const;

export type AppKind = "student" | "instructor";

export const TABS: Record<AppKind | "solo" | "staff", Array<{ key: string; href: string }>> = {
  student: [
    { key: "home", href: "/student" },
    { key: "lessons", href: "/student/lessons" },
    { key: "feedback", href: "/student/feedback" },
    { key: "book", href: "/student/book" },
    { key: "payments", href: "/student/payments" },
  ],
  instructor: [
    { key: "today", href: "/instructor" },
    { key: "calendar", href: "/instructor/calendar" },
    { key: "students", href: "/instructor/students" },
    { key: "feedback", href: "/instructor/feedback" },
    { key: "availability", href: "/instructor/availability" },
  ],
  // Owner or admin of a school with a team: the instructor app plus a "School" tab
  // with what their role may manage (working hours move into that tab).
  staff: [
    { key: "today", href: "/instructor" },
    { key: "calendar", href: "/instructor/calendar" },
    { key: "students", href: "/instructor/students" },
    { key: "feedback", href: "/instructor/feedback" },
    { key: "school", href: "/instructor/school" },
  ],
  // One-person school: the owner's single app ("My school").
  solo: [
    { key: "today", href: "/instructor" },
    { key: "students", href: "/instructor/students" },
    { key: "money", href: "/instructor/money" },
    { key: "more", href: "/instructor/more" },
  ],
};

/** Phone-first shell: top bar (brand, school, profile), bottom tab bar (top tabs on wide screens). */
export function AppShell({
  app,
  schoolName,
  userInitial,
  badges = {},
  solo = false,
  staff = false,
  brand,
  t,
  children,
}: {
  /** The school's own colour and logo. */
  brand?: SchoolBrandView;
  app: AppKind;
  /** Owner of a one-person school: one app with Today / Students / Money / More. */
  solo?: boolean;
  /** Owner/admin of a school with a team (not solo): adds the "School" tab. */
  staff?: boolean;
  schoolName: string;
  userInitial: string;
  /** Tabs that should show a "new" dot. */
  badges?: Record<string, boolean>;
  t: Translate;
  children: React.ReactNode;
}) {
  const appLabel = t(solo ? "apps.mySchool" : app === "student" ? "apps.student" : "apps.instructor");
  const tabs = solo ? TABS.solo : staff && app === "instructor" ? TABS.staff : TABS[app];
  return (
    <>
      <BrandStyle color={brand?.color} />
      <header className="app-top">
        <SchoolMark brand={brand} variant={app} size={36} name={schoolName} />
        <div className="who">
          <strong>{schoolName}</strong>
          <span>{appLabel}</span>
        </div>
        <Link className="avatar-btn" href={`/${app}/profile`} aria-label={t("common.profile")}>
          {userInitial}
        </Link>
      </header>
      <TabBar
        label={appLabel}
        tabs={tabs.map((tab) => ({ ...tab, label: t(`${app}.tabs.${tab.key}` as Parameters<Translate>[0]), dot: Boolean(badges[tab.key]) }))}
      />
      <main className="app-main">
        <WebAppCard
          app={app}
          appName={app === "student" ? "Drivolt Student" : "Drivolt Instructor"}
          vapidKey={webPushPublicKey()}
          texts={Object.fromEntries(WEBAPP_KEYS.map((k) => [k, t(`webapp.${k}`)])) as Record<(typeof WEBAPP_KEYS)[number], string>}
        />
        {children}
      </main>
    </>
  );
}
