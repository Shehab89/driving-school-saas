import { BRAND, markSvg } from "@/lib/brand";
export type InstallableApp = "student" | "instructor" | "school";
const NAMES: Record<InstallableApp, [name: string, short: string, start: string]> = {
  student: ["DriveDesk Student", "Student", "/student"],
  instructor: ["DriveDesk Instructor", "Instructor", "/instructor"],
  school: ["DriveDesk School", "School", "/admin"],
};

/** Web app manifests: the three apps install separately on a phone's home screen. */
export function appManifest(app: InstallableApp) {
  const student = app === "student";
  const [name, short_name, start_url] = NAMES[app];
  return Response.json(
    {
      id: start_url,
      name,
      short_name,
      start_url,
      scope: "/",
      display: "standalone",
      background_color: "#F6F7F8",
      theme_color: student ? BRAND.amber : BRAND.asphalt,
      icons: [
        { src: `/app-icons/${app}-192.png`, sizes: "192x192", type: "image/png", purpose: "any" },
        { src: `/app-icons/${app}-512.png`, sizes: "512x512", type: "image/png", purpose: "any" },
        { src: `/app-icons/${app}-maskable-512.png`, sizes: "512x512", type: "image/png", purpose: "maskable" },
        { src: `/icons/${app}.svg`, sizes: "any", type: "image/svg+xml", purpose: "any" },
      ],
    },
    { headers: { "content-type": "application/manifest+json" } },
  );
}

export function appIcon(app: InstallableApp) {
  return markSvg(app === "school" ? "company" : app);
}
