import type { Metadata, Viewport } from "next";
import { getLocale } from "@/i18n/server";
import { dir } from "@/i18n";
import { ChartTips } from "@/components/chart-tips";
import "./globals.css";

export const metadata: Metadata = {
  title: "Drivolt",
  description: "Lessons, students, instructors, payments and WhatsApp for driving schools.",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: [{ media: "(prefers-color-scheme: light)", color: "#f6f7f8" }, { media: "(prefers-color-scheme: dark)", color: "#0e1013" }] };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = await getLocale();
  // On the dev (test) server every page carries a band, so nobody mistakes it
  // for the real school data. Production leaves APP_STAGE unset or "production".
  const stage = process.env.APP_STAGE;
  const stageBanner = stage && stage !== "production" ? `${stage.toUpperCase()} · test server, fictional data` : null;
  return (
    <html lang={locale} dir={dir(locale)}>
      <body>
        {stageBanner && (
          <div role="note" data-testid="stage-banner" style={{ background: "#b45309", color: "#fff", textAlign: "center", fontSize: 13, fontWeight: 600, padding: "4px 8px" }}>
            {stageBanner}
          </div>
        )}
        {children}
        <ChartTips />
      </body>
    </html>
  );
}
