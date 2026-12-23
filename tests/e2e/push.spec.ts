import { expect, test } from "@playwright/test";
import { login, sql } from "./helpers";

/** What the phone apps do: register their push token from inside the signed-in page, and forget it on sign-out. */
test("the phone app registers its push address, and signing out removes it", async ({ page, context, baseURL }) => {
  const token = `e2e-push-token-${Date.now()}`;
  await login(page, "anna@abc.test", "student");
  await context.addCookies([{ name: "push_token", value: token, url: baseURL! }]);
  const status = await page.evaluate(async (t) => {
    const r = await fetch("/api/push/devices", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ platform: "android", appId: "com.drivolt.student", token: t }) });
    return r.status;
  }, token);
  expect(status).toBe(200);
  expect(await sql(`SELECT 1 FROM push_devices WHERE token = $1`, [token])).toHaveLength(1);

  // Not signed in: refused.
  const anon = await page.request.fetch("/api/push/devices", { method: "POST", headers: { cookie: "" }, data: { platform: "android", appId: "com.drivolt.student", token: "x".repeat(20) } });
  expect([401, 403]).toContain(anon.status());

  await page.request.post("/logout");
  expect(await sql(`SELECT 1 FROM push_devices WHERE token = $1`, [token])).toHaveLength(0);
});
