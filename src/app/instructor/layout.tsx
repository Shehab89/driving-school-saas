import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { getActor } from "@/server/auth/session";
import { schoolBrand, schoolI18n } from "@/server/school";
import { instructorBadge } from "./data";
import { soloModeFor } from "@/server/services/solo";
import { isSchoolStaff } from "@/lib/rbac";

export const metadata: Metadata = { title: "Drivolt Instructor", manifest: "/instructor.webmanifest", appleWebApp: { title: "Drivolt Instructor", capable: true, statusBarStyle: "default" }, icons: { apple: "/app-icons/instructor-apple-touch.png", icon: "/app-icons/instructor-192.png" } };

export default async function InstructorLayout({ children }: { children: React.ReactNode }) {
  const actor = await getActor();
  if (!actor || !actor.schoolId) redirect("/login/instructor");
  if (!["instructor", "school_owner", "school_admin"].includes(actor.role)) redirect("/login/instructor?wrong=1");
  const { school, t } = await schoolI18n(actor.schoolId);
  const { name, waiting } = await instructorBadge(actor.schoolId, actor.instructorId, actor.email);
  const solo = await soloModeFor(actor);
  return (
    <AppShell app="instructor" solo={solo} staff={!solo && isSchoolStaff(actor.role)} brand={await schoolBrand(actor.schoolId)} schoolName={school.name} userInitial={name.slice(0, 1).toUpperCase()} badges={solo ? { today: waiting > 0 } : { feedback: waiting > 0 }} t={t}>
      {children}
    </AppShell>
  );
}
