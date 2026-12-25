import type { Metadata } from "next";
import { Shell } from "@/components/ui";
import { requireSchoolPage } from "@/server/auth/session";
import { schoolBrand, schoolHeader } from "@/server/school";
import { soloModeFor } from "@/server/services/solo";

/** The school portal can be added to a phone's home screen as "Drivolt School". */
export const metadata: Metadata = { manifest: "/school.webmanifest", appleWebApp: { title: "Drivolt School", capable: true, statusBarStyle: "default" }, icons: { apple: "/app-icons/school-apple-touch.png", icon: "/app-icons/school-192.png" } };

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const actor = await requireSchoolPage("students:read_all");
  const school = await schoolHeader(actor.schoolId);
  const solo = await soloModeFor(actor);
  return (
    <Shell role={actor.role} title={school.name} solo={solo} brand={await schoolBrand(actor.schoolId)} extraNav={actor.instructorId ? [["/instructor", "My calendar"]] : [["/instructor/school", "Instructor app"]]}>
      {children}
    </Shell>
  );
}
