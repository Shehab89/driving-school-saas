import { expect, test } from "@playwright/test";
import { errorBanner, login, okBanner, sql, PASSWORD } from "./helpers";
import { stepAt, totpCode } from "../../src/lib/totp";

test("platform console: every page opens without errors", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await login(page, "admin@platform.test");
  for (const [path, title] of [
    ["/platform", "Overview"],
    ["/platform/schools", "Schools"],
    ["/platform/plans", "Plans & prices"],
    ["/platform/team", "Platform team"],
    ["/platform/settings", "Platform settings"],
    ["/platform/health", "System health"],
    ["/platform/audit", "Audit log"],
  ] as const) {
    const r = await page.goto(path);
    expect(r?.status(), path).toBe(200);
    await expect(page.locator("h1").first()).toHaveText(title);
  }
  const id = (await sql<{ id: string }>(`SELECT id FROM schools WHERE slug = 'abc-driving'`))[0]!.id;
  for (const tab of ["overview", "billing", "details", "notes", "support", "status"]) {
    const r = await page.goto(`/platform/schools/${id}?tab=${tab}`);
    expect(r?.status(), tab).toBe(200);
  }
  // Add an internal note; it shows on the school page.
  await page.goto(`/platform/schools/${id}?tab=notes`);
  await page.fill("textarea[name=body]", "Called the owner, all fine");
  await page.click("button:has-text('Add note')");
  await expect(okBanner(page)).toBeVisible();
  await expect(page.locator(".note-item").first()).toContainText("Called the owner, all fine");
  // Search filters the list.
  await page.goto("/platform/schools?q=noord");
  await expect(page.locator("tbody tr")).toHaveCount(1);
  const csv = await page.request.get("/api/platform/schools/csv");
  expect(csv.status()).toBe(200);
  expect(await csv.text()).toContain("abc-driving");
  expect(errors).toEqual([]);
});

test("platform settings: a notice reaches every school, and owners can be required to use two-step sign-in", async ({ browser }) => {
  const adminCtx = await browser.newContext();
  const admin = await adminCtx.newPage();
  await login(admin, "admin@platform.test");
  await admin.goto("/platform/settings");
  await admin.fill("#notice_text", "Maintenance on Sunday morning");
  await admin.check("input[name=require_mfa_owners]");
  await admin.click("button:has-text('Save settings')");
  await expect(okBanner(admin)).toBeVisible();

  const ownerCtx = await browser.newContext();
  const owner = await ownerCtx.newPage();
  await login(owner, "kees@noord.test");
  await expect(owner).toHaveURL(/\/account\/two-factor\?required=1/);
  await owner.goto("/admin");
  await expect(owner).toHaveURL(/\/account\/two-factor/);
  await expect(owner.locator(".platform-notice").first()).toContainText("Maintenance on Sunday morning");

  await admin.goto("/platform/settings");
  await admin.fill("#notice_text", "");
  await admin.uncheck("input[name=require_mfa_owners]");
  await admin.click("button:has-text('Save settings')");
  await expect(okBanner(admin)).toBeVisible();
  await owner.goto("/admin");
  await expect(owner).toHaveURL(/\/admin$/);
  await expect(owner.locator(".platform-notice")).toHaveCount(0);
  await adminCtx.close();
  await ownerCtx.close();
});

/** Password step only: an account with two-step sign-in then lands on /login/verify. */
async function passwordStep(page: import("@playwright/test").Page, email: string) {
  await sql(`DELETE FROM rate_limits WHERE key = $1`, [`login:email:${email}`]);
  await page.goto("/login");
  await page.fill("#email", email);
  await page.fill("#password", PASSWORD);
  await page.click("button[type=submit]");
  await page.waitForURL(/\/login\/verify/);
}

test("two-step sign-in: set up with the app, then sign-in needs a fresh code", async ({ browser }) => {
  const email = `mfa-${Date.now().toString(36)}@platform.test`;
  await sql(`INSERT INTO users (school_id, role, email, password_hash, status) SELECT NULL, 'saas_admin', $1, password_hash, 'active' FROM users WHERE email = 'admin@platform.test'`, [email]);
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await login(page, email, "", PASSWORD);
  await page.goto("/account/two-factor");
  await page.click("button:has-text('Set up two-step sign-in')");
  await expect(page.locator(".qr-box svg")).toBeVisible();
  const secret = (await page.getByTestId("mfa-secret").textContent())!.replace(/\s/g, "");
  await page.fill("#code", "000000");
  await page.click("button:has-text('Turn on')");
  await expect(errorBanner(page)).toBeVisible();
  await page.fill("#code", totpCode(secret, stepAt()));
  await page.click("button:has-text('Turn on')");
  await expect(page.locator(".codes span")).toHaveCount(10);
  const recovery = (await page.locator(".codes span").first().textContent())!;
  await page.click("button:has-text('I saved my codes')");
  await expect(page).toHaveURL(/\/platform$/);
  await ctx.close();

  // Sign in again: the password alone is not enough.
  const ctx2 = await browser.newContext();
  const p2 = await ctx2.newPage();
  await passwordStep(p2, email);
  expect((await p2.request.get("/platform", { maxRedirects: 0 })).status()).not.toBe(200);
  await p2.fill("#code", "123456");
  await p2.click("button:has-text('Confirm')");
  await expect(errorBanner(p2)).toBeVisible();
  await p2.fill("#code", totpCode(secret, stepAt() + 1));
  await p2.click("button:has-text('Confirm')");
  await expect(p2).toHaveURL(/\/platform$/);
  await ctx2.close();

  // A recovery code also works, once.
  const ctx3 = await browser.newContext();
  const p3 = await ctx3.newPage();
  await passwordStep(p3, email);
  await p3.fill("#code", recovery);
  await p3.click("button:has-text('Confirm')");
  await expect(p3).toHaveURL(/\/account\/two-factor/);
  await expect(p3.locator("text=9 recovery codes left")).toBeVisible();
  await ctx3.close();
});

test("platform console fits a phone screen in Arabic", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await ctx.addCookies([{ name: "lang", value: "ar", url: "http://localhost:3300" }]);
  const page = await ctx.newPage();
  await login(page, "admin@platform.test");
  await ctx.addCookies([{ name: "lang", value: "ar", url: "http://localhost:3300" }]);
  const id = (await sql<{ id: string }>(`SELECT id FROM schools WHERE slug = 'abc-driving'`))[0]!.id;
  const paths = ["/platform", "/platform/schools", "/platform/plans", "/platform/team", "/platform/settings", "/platform/health", "/platform/audit", "/account/two-factor",
    ...["overview", "billing", "details", "notes", "support", "status"].map((t) => `/platform/schools/${id}?tab=${t}`)];
  const wide: string[] = [];
  for (const p of paths) {
    await page.goto(p);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    if (overflow > 1) wide.push(`${p}: ${overflow}px`);
  }
  expect(wide).toEqual([]);
  await ctx.close();
});
