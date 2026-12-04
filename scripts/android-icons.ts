/**
 * Writes the Android launcher icons (npm run android:icons) from the brand mark,
 * so the Android apps match the web app icons. Output: android/app/src/<app>/res.
 * Each app gets an adaptive icon: the road "D" (foreground) on its brand tile colour
 * (background colour lives in android/app/build.gradle as brand_tile).
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { BRAND, D_PATH } from "../src/lib/brand";

const apps = {
  student: { road: BRAND.asphalt, lane: BRAND.paper },
  instructor: { road: BRAND.paper, lane: BRAND.amber },
  school: { road: BRAND.asphalt, lane: BRAND.amber },
} as const;
// Adaptive icon foreground is 108dp; the visible tile is the middle 72dp, so the
// 512-unit mark is drawn inside a 768-unit canvas (512 × 108/72), offset by 128.
const densities = { mdpi: 108, hdpi: 162, xhdpi: 216, xxhdpi: 324, xxxhdpi: 432 } as const;

function foreground(road: string, lane: string) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-128 -128 768 768"><path d="${D_PATH}" fill="none" stroke="${road}" stroke-width="72" stroke-linejoin="round"/><path d="${D_PATH}" fill="none" stroke="${lane}" stroke-width="12" stroke-linejoin="round" stroke-dasharray="30 26" stroke-dashoffset="8"/></svg>`;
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
await browser.close();
console.log("android icons written");
