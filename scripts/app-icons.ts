/**
 * Writes the phone app icons (npm run app:icons) from the brand mark, so the
 * Android and iPhone apps match the web app icons.
 * - Android: android/app/src/<app>/res. An adaptive icon: the road "D" (foreground)
 *   on its brand tile colour (brand_tile in android/app/build.gradle).
 * - iPhone: ios/DriveDesk/Assets-<app>.xcassets. One opaque 1024px square (iOS rounds
 *   the corners itself) plus the launch screen colour.
 * - Web: public/app-icons/school-*.png for the school portal's Add to Home Screen.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "playwright";
import { BRAND, R_PATH } from "../src/lib/brand";

const apps = {
  // The store app (Google Play / App Store).
  drivolt: { tile: BRAND.asphalt, road: BRAND.paper, lane: BRAND.amber },
  student: { tile: BRAND.amber, road: BRAND.asphalt, lane: BRAND.paper },
  instructor: { tile: BRAND.asphalt, road: BRAND.paper, lane: BRAND.amber },
  school: { tile: BRAND.paper, road: BRAND.asphalt, lane: BRAND.amber },
} as const;
// Adaptive icon foreground is 108dp; the visible tile is the middle 72dp, so the
// 512-unit mark is drawn inside a 768-unit canvas (512 × 108/72), offset by 128.
const densities = { mdpi: 108, hdpi: 162, xhdpi: 216, xxhdpi: 324, xxxhdpi: 432 } as const;

function foreground(road: string, lane: string, tile?: string) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-128 -128 768 768">${tile ? `<rect x="-128" y="-128" width="768" height="768" fill="${tile}"/>` : ""}<path d="${R_PATH}" fill="none" stroke="${road}" stroke-width="72" stroke-linejoin="round" stroke-linecap="round"/><path d="${R_PATH}" fill="none" stroke="${lane}" stroke-width="12" stroke-linejoin="round" stroke-dasharray="30 26" stroke-dashoffset="8"/></svg>`;
}

const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const page = await browser.newPage();
for (const [app, c] of Object.entries(apps)) {
  for (const [density, px] of Object.entries(densities)) {
    const dir = `android/app/src/${app}/res/mipmap-${density}`;
    mkdirSync(dir, { recursive: true });
    await page.setViewportSize({ width: px, height: px });
    await page.setContent(`<html><body style="margin:0;background:transparent">${foreground(c.road, c.lane).replace("<svg ", `<svg width="${px}" height="${px}" `)}</body></html>`);
    await page.screenshot({ path: `${dir}/ic_launcher_foreground.png`, omitBackground: true });
  }
}

const json = (o: unknown) => JSON.stringify(o, null, 2) + "\n";
const hex = (h: string) => ({ red: `0x${h.slice(1, 3)}`, green: `0x${h.slice(3, 5)}`, blue: `0x${h.slice(5, 7)}`, alpha: "1.000" });
for (const [app, c] of Object.entries(apps)) {
  const cat = `ios/DriveDesk/Assets-${app}.xcassets`;
  mkdirSync(`${cat}/AppIcon.appiconset`, { recursive: true });
  mkdirSync(`${cat}/LaunchBackground.colorset`, { recursive: true });
  writeFileSync(`${cat}/Contents.json`, json({ info: { author: "xcode", version: 1 } }));
  writeFileSync(`${cat}/AppIcon.appiconset/Contents.json`, json({
    images: [{ filename: "AppIcon.png", idiom: "universal", platform: "ios", size: "1024x1024" }],
    info: { author: "xcode", version: 1 },
  }));
  writeFileSync(`${cat}/LaunchBackground.colorset/Contents.json`, json({
    colors: [{ color: { "color-space": "srgb", components: hex(BRAND.paper) }, idiom: "universal" }],
    info: { author: "xcode", version: 1 },
  }));
  // Same artwork as the Android icon, filling the whole square on the tile colour.
  await page.setViewportSize({ width: 1024, height: 1024 });
  await page.setContent(`<html><body style="margin:0">${foreground(c.road, c.lane, c.tile).replace("<svg ", '<svg width="1024" height="1024" ')}</body></html>`);
  await page.screenshot({ path: `${cat}/AppIcon.appiconset/AppIcon.png`, omitBackground: false });
}

// Web app (Add to Home Screen) icons for the school portal; the student and
// instructor ones already exist in public/app-icons.
for (const [file, px] of [["school-192", 192], ["school-512", 512], ["school-maskable-512", 512], ["school-apple-touch", 180]] as const) {
  await page.setViewportSize({ width: px, height: px });
  await page.setContent(`<html><body style="margin:0">${foreground(apps.school.road, apps.school.lane, apps.school.tile).replace("<svg ", `<svg width="${px}" height="${px}" `)}</body></html>`);
  await page.screenshot({ path: `public/app-icons/${file}.png` });
}
await browser.close();
console.log("app icons written");
