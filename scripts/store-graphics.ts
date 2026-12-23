/**
 * Store graphics (npm run store:graphics): app icons and the Google Play feature graphic
 * for the student app and the staff app, written to docs/store/graphics/<app>/.
 * Screenshots come from tests/e2e/store-shots.spec.ts.
 */
import { copyFileSync, mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { BRAND, markSvg } from "../src/lib/brand";

const apps = {
  student: { variant: "student", ios: "student", title: { nl: "Drivolt Student", en: "Drivolt Student", ar: "Drivolt Student" }, line: { nl: "Rijlessen boeken, voortgang zien", en: "Book lessons, see your progress", ar: "احجز دروسك وتابع تقدمك" } },
  staff: { variant: "instructor", ios: "instructor", title: { nl: "Drivolt Instructor", en: "Drivolt Instructor", ar: "Drivolt Instructor" }, line: { nl: "Je rijschool op je telefoon", en: "Your driving school on your phone", ar: "مدرسة القيادة في هاتفك" } },
} as const;

const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const page = await browser.newPage();
for (const [app, a] of Object.entries(apps)) {
  const dir = `docs/store/graphics/${app}`;
  mkdirSync(dir, { recursive: true });
  // App Store icon: the iPhone app's own 1024 px icon (square, no transparency).
  const iosIcon = `ios/DriveDesk/Assets-${a.ios}.xcassets/AppIcon.appiconset/AppIcon.png`;
  copyFileSync(iosIcon, `${dir}/app-store-icon-1024.png`);
  // Google Play icon: 512 px, same artwork (Play rounds the corners itself).
  await page.setViewportSize({ width: 512, height: 512 });
  await page.setContent(`<html><body style="margin:0"><img src="data:image/png;base64,${(await import("node:fs")).readFileSync(iosIcon).toString("base64")}" width="512" height="512"></body></html>`);
  await page.screenshot({ path: `${dir}/google-play-icon-512.png` });
  // Feature graphic 1024×500 per language.
  for (const lang of ["nl", "en", "ar"] as const) {
    await page.setViewportSize({ width: 1024, height: 500 });
    const rtl = lang === "ar";
    await page.setContent(`<html dir="${rtl ? "rtl" : "ltr"}"><body style="margin:0;width:1024px;height:500px;background:${BRAND.asphalt};display:flex;align-items:center;gap:56px;padding:0 88px;box-sizing:border-box;font-family:system-ui,-apple-system,'Segoe UI',Roboto,'Noto Sans Arabic',sans-serif;color:#fff">
      ${markSvg(a.variant as "student" | "instructor", 240)}
      <div><div style="font-size:64px;font-weight:800;letter-spacing:-1px">${a.title[lang]}</div>
      <div style="font-size:34px;margin-top:14px;color:${BRAND.amber};font-weight:600">${a.line[lang]}</div></div></body></html>`);
    await page.screenshot({ path: `${dir}/google-play-feature-graphic-${lang}.png` });
  }
}
await browser.close();
console.log("store graphics written to docs/store/graphics");
