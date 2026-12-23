import { mkdirSync } from "node:fs";
import { test, type Browser } from "@playwright/test";
import { login } from "./helpers";

/**
 * Store screenshots (not a test): STORE_SHOTS=<dir> npx playwright test store-shots --project=desktop
 * Writes <dir>/<app>/<store>/<lang>/<n>-<screen>.png (app: student | staff) for Google Play (1080×1920) and the
 * App Store 6.9" iPhone size (1320×2868), from the seeded demo school.
 */
const OUT = process.env.STORE_SHOTS;
test.skip(!OUT, "set STORE_SHOTS=<dir> to make store screenshots");

const sizes = { "google-play": { width: 360, height: 640 }, "app-store": { width: 440, height: 956 } } as const;
const people = {
  nl: { student: "anna@abc.test", instructor: "sanne@abc.test" },
  en: { student: "priya@abc.test", instructor: "john@abc.test" },
  ar: { student: "youssef@abc.test", instructor: "fatima@abc.test" },
} as const;
const screens = [
  ["student", "/student", "student", "1-next-lesson"],
  ["student", "/student/book", "student", "2-book"],
  ["student", "/student/lessons", "student", "3-lessons"],
  ["student", "/student/payments", "student", "4-payments"],
  ["staff", "/instructor", "instructor", "1-today"],
  ["staff", "/instructor/calendar?view=week", "instructor", "2-week"],
  ["staff", "/instructor/students", "instructor", "3-students"],
  ["staff", "/admin/calendar", "owner", "4-school-calendar"],
  ["staff", "/admin/students", "owner", "5-school-students"],
] as const;

async function shoot(browser: Browser, store: keyof typeof sizes, lang: keyof typeof people) {
  for (const role of ["student", "instructor", "owner"] as const) {
    const ctx = await browser.newContext({ viewport: sizes[store], deviceScaleFactor: 3, isMobile: true, hasTouch: true, locale: lang });
    await ctx.addCookies([{ name: "lang", value: lang, url: "http://localhost:3300" }]);
    const page = await ctx.newPage();
    await login(page, role === "owner" ? "owner@abc.test" : people[lang][role], role === "owner" ? "" : role);
    for (const [app, path, r, name] of screens) {
      if (r !== role) continue;
      const dir = `${OUT}/${app}/${store}/${lang}`;
      mkdirSync(dir, { recursive: true });
      await page.goto(path);
      await page.waitForLoadState("networkidle").catch(() => undefined);
      await page.screenshot({ path: `${dir}/${name}.png` });
    }
    await ctx.close();
  }
}

test.setTimeout(300_000);
test("store screenshots", async ({ browser }) => {
  for (const store of Object.keys(sizes) as (keyof typeof sizes)[])
    for (const lang of Object.keys(people) as (keyof typeof people)[]) await shoot(browser, store, lang);
});
