import { expect, test } from "@playwright/test";
import { login, okBanner, sql } from "./helpers";

/**
 * Lesson types named by the school: the owner adds "Dubbele les 90 min" in
 * Settings, the office plans one, and a student picks it when booking online.
 */
test("the owner names a lesson type; office and student can book it", async ({ page, browser }) => {
  await login(page, "owner@abc.test");
  await page.goto("/admin/settings#prices");
  const box = page.getByTestId("lesson-kinds");
  await expect(box.getByTestId("kind-row")).toHaveCount(4);
  const add = box.getByTestId("kind-new");
  await add.locator("input[name=name]").fill("Dubbele les 90 min");
  await add.locator("input[name=minutes]").fill("90");
  await add.locator("input[name=price]").fill("82.50");
  await add.getByRole("button").click();
  await expect(okBanner(page)).toBeVisible();
  await expect(page.getByTestId("kind-row").filter({ hasText: "Dubbele les 90 min" })).toHaveCount(1);

  // The office picks the type; the free times are 90 minutes long.
  const [student] = await sql<{ id: string }>(`SELECT id FROM students WHERE email = 'priya@abc.test'`);
  const [kind] = await sql<{ id: string }>(`SELECT id FROM lesson_kinds WHERE name = 'Dubbele les 90 min'`);
  await page.goto(`/admin/lessons/new?student=${student!.id}&kind=${kind!.id}`);
  await expect(page.getByTestId("kind-summary")).toContainText("Dubbele les 90 min · 90");
  await expect(page.getByTestId("lesson-kind")).toHaveValue(kind!.id);

  // The student chooses it from the chips above the calendar.
  const ctx = await browser.newContext();
  const sp = await ctx.newPage();
  await login(sp, "priya@abc.test", "student");
  await sp.goto("/student/book");
  await sp.getByTestId("kind-chips").getByRole("link", { name: /Dubbele les 90 min/ }).click();
  await expect(sp.getByTestId("kind-title")).toHaveText("Dubbele les 90 min");
  await expect(sp.locator("body")).toContainText("90");
  await ctx.close();
});
