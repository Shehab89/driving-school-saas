/**
 * GDPR: public privacy statement, its links from sign-in and sign-up, and the
 * owner's "download all data" for the end of a contract.
 */
import { expect, test } from "@playwright/test";
import { login, sql } from "./helpers";

test("privacy statement is public, in every language, with the cookie section", async ({ page, context }) => {
  for (const [lang, heading, cookies] of [["en", "Privacy statement", "dsa_session"], ["nl", "Privacyverklaring", "Cookies"], ["ar", "بيان الخصوصية", "الكوكيز"]] as const) {
    await context.addCookies([{ name: "lang", value: lang, url: "http://localhost:3300" }]);
    await page.goto("/privacy");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(heading);
    await expect(page.locator("#cookies")).toContainText(cookies);
    await expect(page.locator("#recipients")).toContainText("Resend");
  }
});

test("sign-in and sign-up pages link to the privacy statement, with the school named", async ({ page, context }) => {
  await context.addCookies([{ name: "lang", value: "en", url: "http://localhost:3300" }]);
  await page.goto("/login/student");
  await expect(page.getByRole("link", { name: "Privacy statement" })).toHaveAttribute("href", "/privacy");
  const on = (await sql<{ on: boolean }>(`SELECT ss.student_self_booking AS on FROM school_settings ss JOIN schools s ON s.id = ss.school_id WHERE s.slug = 'abc-driving'`))[0]!.on;
  await sql(`UPDATE school_settings SET student_self_booking = true WHERE school_id = (SELECT id FROM schools WHERE slug = 'abc-driving')`);
  try {
    await page.goto("/join/abc-driving");
    const link = page.getByRole("link", { name: "Privacy statement" });
    await expect(link).toHaveAttribute("href", "/privacy?school=abc-driving");
    await page.goto("/privacy?school=abc-driving");
    await expect(page.locator("main")).toContainText("ABC Driving School is responsible for your data");
    await expect(page.locator("main")).toContainText("hello@abc.test");
  } finally {
    await sql(`UPDATE school_settings SET student_self_booking = $1 WHERE school_id = (SELECT id FROM schools WHERE slug = 'abc-driving')`, [on]);
  }
});

test("the owner downloads every record of the school as a ZIP; staff and students cannot", async ({ page }) => {
  await login(page, "owner@abc.test");
  await page.goto("/admin/settings#privacy");
  await expect(page.locator("#privacy a[href='/api/school/export']")).toBeVisible();
  const res = await page.request.get("/api/school/export");
  expect(res.status()).toBe(200);
  expect(res.headers()["content-type"]).toBe("application/zip");
  const body = await res.body();
  expect(body.subarray(0, 2).toString()).toBe("PK");
  expect(body.toString("utf8")).toContain("data/students.csv");
  expect(body.toString("utf8")).not.toContain("password_hash");

  await page.context().clearCookies();
  await login(page, "john@abc.test", "instructor");
  expect((await page.request.get("/api/school/export")).status()).toBe(403);
  await page.context().clearCookies();
  await login(page, "priya@abc.test", "student");
  expect((await page.request.get("/api/school/export")).status()).toBe(403);
});

test("platform admin: a closed school's data is downloaded and then deleted for good", async ({ page }) => {
  const slug = `leaving-${Date.now().toString(36)}`;
  const id = (
    await sql<{ id: string }>(
    `INSERT INTO schools (slug, name, timezone, currency, status, closed_at) VALUES ($1, 'Leaving School', 'Europe/Amsterdam', 'EUR', 'closed', now()) RETURNING id`,
      [slug],
    )
  )[0]!.id;
  await sql(`INSERT INTO school_settings (school_id) VALUES ($1)`, [id]);
  await login(page, "admin@platform.test");
  await page.goto(`/platform/schools/${id}?tab=status`);
  await expect(page.locator("#end-of-contract")).toContainText("Closed since");
  const zip = await page.request.get(`/api/platform/schools/${id}/export`);
  expect(zip.status()).toBe(200);
  expect(zip.headers()["content-type"]).toBe("application/zip");

  await page.fill("#confirmSlug", "not-it");
  await page.fill("#delReason", "Contract ended, export sent");
  await page.click("#end-of-contract button[type=submit]");
  await expect(page.locator(".flash.error")).toContainText("web address");
  expect(await sql(`SELECT 1 FROM schools WHERE id = $1`, [id])).toHaveLength(1);

  await page.fill("#confirmSlug", slug);
  await page.fill("#delReason", "Contract ended, export sent");
  await page.click("#end-of-contract button[type=submit]");
  await expect(page).toHaveURL(/\/platform\/schools(\?|$)/);
  await expect(page.locator(".flash.ok")).toContainText("deleted");
  expect(await sql(`SELECT 1 FROM schools WHERE id = $1`, [id])).toHaveLength(0);
  expect(await sql(`SELECT 1 FROM school_deletions WHERE school_id = $1`, [id])).toHaveLength(1);
});

test("account deletion page is public in every language (store 'delete account' link)", async ({ page, context }) => {
  for (const [lang, heading] of [["en", "Delete your account"], ["nl", "Je account verwijderen"], ["ar", "حذف حسابك"]] as const) {
    await context.addCookies([{ name: "lang", value: lang, url: "http://localhost:3300" }]);
    const r = await page.goto("/account-deletion");
    expect(r?.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(heading);
  }
});

test("a student deletes their own account in the app and can no longer sign in", async ({ page, context }) => {
  await context.addCookies([{ name: "lang", value: "en", url: "http://localhost:3300" }]);
  const email = `leaving-${Date.now().toString(36)}@abc.test`;
  const [school] = await sql<{ id: string; hash: string }>(
    `SELECT s.id, u.password_hash AS hash FROM schools s JOIN users u ON u.email = 'priya@abc.test' WHERE s.slug = 'abc-driving'`,
  );
  const [u] = await sql<{ id: string }>(
    `INSERT INTO users (school_id, role, email, password_hash, status, locale) VALUES ($1,'student',$2,$3,'active','en') RETURNING id`,
    [school!.id, email, school!.hash],
  );
  await sql(
    `INSERT INTO students (school_id, user_id, first_name, last_name, email, phone, student_number)
     VALUES ($1, $2, 'Lena', 'Leaving', $3, '+31611112222', 'DEL-' || floor(random() * 1e6)::text)`,
    [school!.id, u!.id, email],
  );
  await login(page, email, "student");
  await page.goto("/student/profile");
  const box = page.locator("#delete-account");
  await expect(box.getByRole("heading", { name: "Delete my account" })).toBeVisible();
  await box.getByLabel("Your password, to confirm").fill("wrong password!!");
  await box.getByLabel("I understand that this cannot be undone").check();
  await box.getByRole("button", { name: "Delete my account" }).click();
  await expect(page.locator(".flash.error")).toContainText("password");

  await box.getByLabel("Your password, to confirm").fill("demo-password-123");
  await box.getByLabel("I understand that this cannot be undone").check();
  await box.getByRole("button", { name: "Delete my account" }).click();
  await expect(page).toHaveURL(/\/account-deletion\?done=1/);
  await expect(page.locator("main")).toContainText("Your account has been deleted");
  const [s] = await sql<{ erased_at: Date | null; email: string | null }>(`SELECT erased_at, email FROM students WHERE user_id IS NULL AND student_number LIKE 'DEL-%' ORDER BY erased_at DESC NULLS LAST LIMIT 1`);
  expect(s!.erased_at).not.toBeNull();
  expect(s!.email).toBeNull();
  // The session is gone and the old password no longer works.
  expect(new URL((await page.goto("/student"))!.url()).pathname).toMatch(/^\/login/);
  await login(page, email, "student");
  expect(new URL(page.url()).pathname).toMatch(/^\/login/);
});
