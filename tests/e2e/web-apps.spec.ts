import { expect, test } from "@playwright/test";
import { login, sql } from "./helpers";

/**
 * The browser versions of Drivolt Student and Drivolt Instructor: what a phone browser
 * gets before the store apps exist.
 */
test.describe("browser versions of the apps", () => {
  test.beforeAll(async () => {
    // A School A office admin (the seed has none).
    const a = (await sql<{ id: string }>(`SELECT id FROM schools WHERE slug = 'abc-driving'`))[0]!.id;
    const hash = (await sql<{ password_hash: string }>(`SELECT password_hash FROM users WHERE email = 'owner@abc.test'`))[0]!.password_hash;
    await sql(`INSERT INTO users (school_id, role, email, password_hash, status, locale) VALUES ($1,'school_admin','office@abc.test',$2,'active','en') ON CONFLICT DO NOTHING`, [a, hash]);
  });

  test("the owner of a team school gets a School tab with everything the owner may manage", async ({ page }) => {
    await login(page, "owner@abc.test", "instructor");
    await page.goto("/instructor");
    await page.locator(".tabbar a[href='/instructor/school']").first().click();
    await expect(page).toHaveURL(/\/instructor\/school$/);
    const owner = page.getByTestId("staff-groupOwner");
    await expect(owner.locator("a[href='/admin/team']")).toBeVisible();
    await expect(owner.locator("a[href='/admin/billing']")).toBeVisible();
    await expect(page.getByTestId("staff-groupManage").locator("a[href='/admin/calendar']")).toBeVisible();
  });

  test("an office admin gets the School tab without the owner-only parts", async ({ page }) => {
    await login(page, "office@abc.test", "instructor");
    await page.goto("/instructor/school");
    await expect(page.getByTestId("staff-groupManage").locator("a[href='/admin/students']")).toBeVisible();
    await expect(page.locator("a[href='/admin/team']")).toHaveCount(0);
    await expect(page.locator("a[href='/admin/billing']")).toHaveCount(0);
  });

  test("an instructor has no School tab and cannot open it", async ({ page }) => {
    await login(page, "john@abc.test", "instructor");
    await page.goto("/instructor");
    await expect(page.locator("a[href='/instructor/school']")).toHaveCount(0);
    await page.goto("/instructor/school");
    await expect(page).toHaveURL(/\/instructor$/);
  });

  test("the student app offers lesson reminders, and a browser's push address is forgotten on sign-out", async ({ page, context }) => {
    // Chrome's headless shell (used in CI) always reports notifications as "denied"; a phone
    // browser that was never asked reports "default".
    await context.addInitScript(() => Object.defineProperty(Notification, "permission", { get: () => "default" }));
    await login(page, "anna@abc.test", "student");
    await page.goto("/student");
    await expect(page.getByTestId("web-app-card")).toBeVisible();
    await expect(page.getByTestId("push-turn-on")).toBeVisible();
    // The service worker is served without the page security header and registers for the whole site.
    const sw = await page.request.get("/sw.js");
    expect(sw.status()).toBe(200);
    expect(sw.headers()["cache-control"]).toContain("no-cache");
    expect(await page.evaluate(async () => (await navigator.serviceWorker.ready).scope)).toMatch(/\/$/);

    // What the card sends after the browser's "Allow" (a real push service is not reachable from tests).
    const endpoint = `https://fcm.googleapis.com/fcm/send/e2e-${Date.now()}`;
    const status = await page.evaluate(async (e) => {
      const r = await fetch("/api/push/devices", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ platform: "web", appId: "web.student", endpoint: e, keys: { p256dh: "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM", auth: "tBHItJI5svbpez7KI4CCXg" } }),
      });
      document.cookie = `push_token=${encodeURIComponent(e)}; path=/`;
      return r.status;
    }, endpoint);
    expect(status).toBe(200);
    expect(await sql(`SELECT 1 FROM push_devices WHERE token = $1 AND platform = 'web'`, [endpoint])).toHaveLength(1);

    // "Not now" hides the card on the home page; the profile page keeps it.
    await page.getByRole("button", { name: /not now|niet nu/i }).click();
    await expect(page.getByTestId("web-app-card")).toHaveCount(0);
    await page.goto("/student/profile");
    await expect(page.getByTestId("web-app-card")).toBeVisible();

    await page.request.post("/logout");
    expect(await sql(`SELECT 1 FROM push_devices WHERE token = $1`, [endpoint])).toHaveLength(0);
  });

  test("inside the phone apps the browser card is not shown", async ({ browser }) => {
    const ctx = await browser.newContext({ userAgent: "Mozilla/5.0 (Linux; Android 14) Chrome/131 Mobile DriveDeskAndroid/1.0" });
    const page = await ctx.newPage();
    await login(page, "priya@abc.test", "student");
    await page.goto("/student/profile");
    await expect(page.locator("h1")).toBeVisible();
    await expect(page.getByTestId("web-app-card")).toHaveCount(0);
    await ctx.close();
  });
});
