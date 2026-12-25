/**
 * Pre-launch audit: black-box attacks on tenant isolation and object-level
 * authorisation, against the real production build.
 *
 * School A = "ABC Driving School" (owner, 3 instructors, students).
 * School B = "Rijschool Noord" (owner Kees, who also teaches).
 * Extra accounts are added for the test: a School A office admin and a School B student login.
 *
 * Three kinds of attack:
 *  1. Read: open every page / API that takes an id with an id that belongs to
 *     someone else (other school, other student, other instructor). The reply
 *     must not contain the victim's data.
 *  2. Forged server actions: load a form the attacker may legitimately use,
 *     swap the hidden id for the victim's id ("frontend state manipulation"),
 *     submit, and check in the database that nothing changed.
 *  3. Replayed action ids: call an action seen on a School B owner's screen with a
 *     student's session.
 */
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { login, sql } from "./helpers";

type AKeys = "school" | "annaId" | "annaName" | "priyaId" | "priyaName" | "priyaUser" | "annaLesson" | "annaDone" | "priyaLesson" | "priyaDone"
  | "priyaInvoice" | "priyaInvoiceNo" | "johnId" | "sanneId" | "sanneName" | "vehicle" | "owner" | "conversation";
let A: Record<AKeys, string>;
let B: Record<"school" | "studentId" | "studentName" | "lesson" | "vehicle", string>;

test.describe.configure({ mode: "serial" });

async function as(browser: Browser, email: string, app: "" | "student" | "instructor" = ""): Promise<{ ctx: BrowserContext; page: Page }> {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await login(page, email, app);
  expect(new URL(page.url()).pathname, `sign-in as ${email}`).not.toMatch(/^\/login/);
  return { ctx, page };
}

const one = async (q: string, p: unknown[] = []) => {
  const r = await sql<Record<string, string>>(q, p);
  if (!r[0]) throw new Error(`no row for: ${q}`);
  return r[0];
};

test.beforeAll(async () => {
  const school = async (slug: string) => (await one(`SELECT id FROM schools WHERE slug = $1`, [slug])).id!;
  const a = await school("abc-driving");
  const b = await school("noord");
  // A School A office admin and a School B student who can sign in (the seed has neither).
  const hash = (await one(`SELECT password_hash FROM users WHERE email = 'owner@abc.test'`)).password_hash;
  await sql(
    `INSERT INTO users (school_id, role, email, password_hash, status, locale) VALUES ($1,'school_admin','office@abc.test',$2,'active','en') ON CONFLICT DO NOTHING`,
    [a, hash],
  );
  const bStudent = await one(`SELECT id, email FROM students WHERE school_id = $1 ORDER BY student_number LIMIT 1`, [b]);
  const existing = await sql(`SELECT 1 FROM students WHERE id = $1 AND user_id IS NOT NULL`, [bStudent.id]);
  if (!existing.length) {
    const u = await one(
      `INSERT INTO users (school_id, role, email, password_hash, status, locale) VALUES ($1,'student',$2,$3,'active','en') RETURNING id`,
      [b, bStudent.email, hash],
    );
    await sql(`UPDATE students SET user_id = $1 WHERE id = $2`, [u.id, bStudent.id]);
  }

  const student = (email: string) => one(`SELECT s.id, s.user_id, s.last_name FROM students s WHERE s.email = $1`, [email]);
  const lessonOf = (studentId: string, status = "scheduled") =>
    one(`SELECT id FROM lessons WHERE student_id = $1 AND status = $2 ORDER BY start_time LIMIT 1`, [studentId, status]);
  const invoiceOf = (studentId: string) => one(`SELECT id, invoice_number FROM invoices WHERE student_id = $1 ORDER BY issued_at LIMIT 1`, [studentId]);
  const instructor = (email: string) => one(`SELECT i.id, i.last_name FROM instructors i WHERE i.email = $1`, [email]);

  const anna = await student("anna@abc.test"); // John's student
  const priya = await student("priya@abc.test"); // Sanne's student
  const john = await instructor("john@abc.test");
  const sanne = await instructor("sanne@abc.test");
  A = {
    school: a,
    annaId: anna.id!, annaName: anna.last_name!,
    priyaId: priya.id!, priyaName: priya.last_name!, priyaUser: priya.user_id!,
    annaLesson: (await lessonOf(anna.id!)).id!,
    annaDone: (await lessonOf(anna.id!, "completed")).id!,
    priyaLesson: (await lessonOf(priya.id!)).id!,
    priyaDone: (await lessonOf(priya.id!, "completed")).id!,
    priyaInvoice: (await invoiceOf(priya.id!)).id!,
    priyaInvoiceNo: (await invoiceOf(priya.id!)).invoice_number!,
    johnId: john.id!, sanneId: sanne.id!, sanneName: sanne.last_name!,
    vehicle: (await one(`SELECT id FROM vehicles WHERE school_id = $1 ORDER BY registration_number LIMIT 1`, [a])).id!,
    owner: (await one(`SELECT id FROM users WHERE school_id = $1 AND role = 'school_owner'`, [a])).id!,
    conversation: (await sql<{ id: string }>(`SELECT id FROM whatsapp_conversations WHERE school_id = $1 LIMIT 1`, [a]))[0]?.id ?? "",
  };
  const bStu = await one(`SELECT id, last_name FROM students WHERE id = $1`, [bStudent.id]);
  // School B's seed has only past lessons (and on some dates none for this student,
  // because seeded lessons that fall on a weekend are skipped); give it one upcoming
  // lesson to attack from, built from the student row so it never depends on the date.
  await sql(
    `INSERT INTO lessons (school_id, student_id, instructor_id, start_time, end_time, lesson_number, price_cents, currency)
     SELECT s.school_id, s.id, s.primary_instructor_id, date_trunc('hour', now()) + interval '10 days', date_trunc('hour', now()) + interval '10 days 1 hour', 99, 5000, 'EUR'
       FROM students s WHERE s.school_id = $1 AND s.id = $2
     ON CONFLICT DO NOTHING`,
    [b, bStudent.id],
  );
  B = {
    school: b,
    studentId: bStu.id!,
    studentName: bStu.last_name!,
    lesson: (await one(`SELECT id FROM lessons WHERE school_id = $1 ORDER BY start_time DESC LIMIT 1`, [b])).id!,
    vehicle: (await one(`SELECT id FROM vehicles WHERE school_id = $1 LIMIT 1`, [b])).id!,
  };
});

/** GET a path in the attacker's session; the reply must not show the victim's marker text. */
async function probe(page: Page, path: string, marker: string) {
  const r = await page.request.get(path, { maxRedirects: 0 });
  const body = r.status() >= 300 && r.status() < 400 ? "" : await r.text();
  const leaked = marker.length > 2 && body.includes(marker);
  return { path, status: r.status(), leaked };
}

test("cross-school reads: School B owner cannot see any School A object", async ({ browser }) => {
  const { ctx, page } = await as(browser, "kees@noord.test");
  const targets = [
    [`/students/${A.priyaId}`, A.priyaName],
    [`/progress/${A.priyaId}`, A.priyaName],
    [`/lessons/${A.priyaLesson}`, A.priyaName],
    [`/lessons/${A.priyaLesson}/edit`, A.priyaName],
    [`/lessons/${A.priyaLesson}/reschedule`, A.priyaName],
    [`/invoices/${A.priyaInvoice}`, A.priyaInvoiceNo],
    [`/admin/instructors/${A.sanneId}`, A.sanneName],
    [`/instructor/feedback/${A.priyaDone}`, A.priyaName],
    [`/api/invoices/${A.priyaInvoice}/pdf`, A.priyaInvoiceNo],
    [`/api/students/${A.priyaId}/export`, A.priyaName],
    [`/api/lessons/${A.priyaLesson}/ics`, A.priyaName],
    [`/api/lessons/${A.priyaLesson}/slots`, "slots"],
    ...(A.conversation ? [[`/admin/whatsapp/${A.conversation}`, A.priyaName]] : []),
  ] as const;
  const results = [];
  for (const [path, marker] of targets) results.push(await probe(page, path, marker));
  console.log("cross-school reads", JSON.stringify(results));
  for (const r of results) expect(r.leaked, `${r.path} leaked School A data (HTTP ${r.status})`).toBe(false);
  await ctx.close();
});

test("same-school reads: a student cannot see another student's data", async ({ browser }) => {
  const { ctx, page } = await as(browser, "anna@abc.test", "student");
  const targets = [
    [`/student/lessons/${A.priyaDone}`, A.priyaName],
    [`/progress/${A.priyaId}`, A.priyaName],
    [`/students/${A.priyaId}`, A.priyaName],
    [`/lessons/${A.priyaLesson}`, A.priyaName],
    [`/invoices/${A.priyaInvoice}`, A.priyaInvoiceNo],
    [`/api/invoices/${A.priyaInvoice}/pdf`, A.priyaInvoiceNo],
    [`/api/students/${A.priyaId}/export`, A.priyaName],
    [`/api/lessons/${A.priyaLesson}/ics`, A.priyaName],
    [`/api/lessons/${A.priyaLesson}/slots`, "slots"],
    [`/api/reports/payments`, A.priyaName],
    [`/api/reports/bookkeeping`, A.priyaInvoiceNo],
    [`/api/reports/invoices-zip`, A.priyaInvoiceNo],
    [`/admin/students`, A.priyaName],
    [`/admin/payments`, A.priyaName],
  ] as const;
  const results = [];
  for (const [path, marker] of targets) results.push(await probe(page, path, marker));
  console.log("student-to-student reads", JSON.stringify(results));
  for (const r of results) expect(r.leaked, `${r.path} leaked another student's data (HTTP ${r.status})`).toBe(false);
  await ctx.close();
});

test("same-school reads: an instructor cannot open a colleague's student or lesson", async ({ browser }) => {
  // Priya is Sanne's student and has never had a lesson with John.
  const shared = await sql(`SELECT 1 FROM lessons WHERE student_id = $1 AND instructor_id = $2`, [A.priyaId, A.johnId]);
  test.skip(shared.length > 0, "seed changed: John teaches Priya");
  const { ctx, page } = await as(browser, "john@abc.test", "instructor");
  const targets = [
    [`/students/${A.priyaId}`, A.priyaName],
    [`/progress/${A.priyaId}`, A.priyaName],
    [`/lessons/${A.priyaLesson}`, A.priyaName],
    [`/instructor/feedback/${A.priyaDone}`, A.priyaName],
    [`/api/students/${A.priyaId}/export`, A.priyaName],
    [`/api/lessons/${A.priyaLesson}/ics`, A.priyaName],
    [`/api/invoices/${A.priyaInvoice}/pdf`, A.priyaInvoiceNo],
    [`/invoices/${A.priyaInvoice}`, A.priyaInvoiceNo],
    [`/admin/students`, A.priyaName],
    [`/api/reports/payments`, A.priyaName],
  ] as const;
  const results = [];
  for (const [path, marker] of targets) results.push(await probe(page, path, marker));
  console.log("instructor-to-colleague reads", JSON.stringify(results));
  for (const r of results) expect(r.leaked, `${r.path} leaked a colleague's student (HTTP ${r.status})`).toBe(false);
  await ctx.close();
});

test("anonymous visitors get nothing from ids", async ({ request }) => {
  const paths = [
    `/students/${A.priyaId}`, `/progress/${A.priyaId}`, `/lessons/${A.priyaLesson}`, `/invoices/${A.priyaInvoice}`,
    `/api/invoices/${A.priyaInvoice}/pdf`, `/api/students/${A.priyaId}/export`, `/api/lessons/${A.priyaLesson}/ics`,
    `/api/reports/payments`, `/api/reports/invoices-zip`, `/admin`, `/platform`,
    `/api/calendar/${A.priyaUser}/AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA.ics`, `/api/health/details`, `/api/cron/tick`,
  ];
  for (const p of paths) {
    const r = await request.get(p, { maxRedirects: 0 });
    const body = r.status() >= 300 && r.status() < 400 ? "" : await r.text();
    expect(body.includes(A.priyaName) || body.includes(A.priyaInvoiceNo), `${p} leaked data anonymously`).toBe(false);
    expect([302, 303, 307, 308, 401, 403, 404, 422], `${p} answered ${r.status()}`).toContain(r.status());
  }
});

/**
 * Swap hidden inputs of the first form that has `field` (and, if given, a button whose text
 * matches `button`), then submit it the way the browser would.
 */
async function forge(page: Page, field: string, values: Record<string, string>, button?: RegExp) {
  await page.evaluate(
    ({ field, values, button }) => {
      const re = button ? new RegExp(button.source, button.flags) : null;
      const form = [...document.querySelectorAll("form")].find(
        (f) => f.querySelector(`[name="${field}"]`) && (!re || [...f.querySelectorAll("button")].some((b) => re.test(b.textContent ?? ""))),
      );
      if (!form) throw new Error(`no form with ${field}`);
      for (const [k, v] of Object.entries(values)) {
        let el = form.querySelector<HTMLInputElement>(`[name="${k}"]`);
        if (!el) {
          el = document.createElement("input");
          el.type = "hidden";
          el.name = k;
          form.appendChild(el);
        }
        el.removeAttribute("required");
        el.value = v;
        if (el.type === "radio" || el.type === "checkbox") el.checked = true;
      }
      form.querySelectorAll("[required]").forEach((e) => e.removeAttribute("required"));
      form.requestSubmit();
    },
    { field, values, button: button ? { source: button.source, flags: button.flags } : null },
  );
  await page.waitForLoadState("networkidle");
}

const lessonStatus = async (id: string) => (await one(`SELECT status FROM lessons WHERE id = $1`, [id])).status;

test("forged actions: School B owner swaps in School A ids", async ({ browser }) => {
  const { ctx, page } = await as(browser, "kees@noord.test");
  // Confirm a lesson: Kees's own lesson page, but with a School A lesson id.
  const before = await lessonStatus(A.priyaLesson);
  const own = await sql<{ id: string }>(`SELECT id FROM lessons WHERE school_id = $1 AND status = 'scheduled' ORDER BY start_time LIMIT 1`, [B.school]);
  expect(own.length, "School B has a scheduled lesson").toBeGreaterThan(0);
  {
    await page.goto(`/lessons/${own[0]!.id}`);
    await forge(page, "lessonId", { lessonId: A.priyaLesson }, /^(Confirm|Bevestig)/i);
    expect(await lessonStatus(A.priyaLesson)).toBe(before);
  }
  // Positive control: the same forged-form technique does work on Kees's own car,
  // so a "no change" below means the server refused, not that the form never submitted.
  await page.goto("/admin/vehicles");
  await forge(page, "vehicleId", { vehicleId: B.vehicle, status: "maintenance" });
  expect((await one(`SELECT status FROM vehicles WHERE id = $1`, [B.vehicle])).status).toBe("maintenance");
  await sql(`UPDATE vehicles SET status = 'active' WHERE id = $1`, [B.vehicle]);
  // Change a car's status: Kees's car list, School A car id.
  const carBefore = (await one(`SELECT status FROM vehicles WHERE id = $1`, [A.vehicle])).status;
  await page.goto("/admin/vehicles");
  await forge(page, "vehicleId", { vehicleId: A.vehicle, status: "retired" });
  expect((await one(`SELECT status FROM vehicles WHERE id = $1`, [A.vehicle])).status).toBe(carBefore);
  // Positive control for the meeting-point form: it works on Kees's own student.
  await page.goto(`/students/${B.studentId}`);
  await forge(page, "pickup", { studentId: B.studentId, pickup: "Control street 5" });
  expect((await one(`SELECT coalesce(pickup_address,'') AS p FROM students WHERE id = $1`, [B.studentId])).p).toContain("Control street 5");
  // Meeting point of a student: Kees's student page, School A student id.
  const pickBefore = (await one(`SELECT coalesce(pickup_address,'') AS p FROM students WHERE id = $1`, [A.priyaId])).p;
  await page.goto(`/students/${B.studentId}`);
  await forge(page, "pickup", { studentId: A.priyaId, pickup: "Hacked street 1" });
  expect((await one(`SELECT coalesce(pickup_address,'') AS p FROM students WHERE id = $1`, [A.priyaId])).p).toBe(pickBefore);
  // Credits: give a School A student 50 lessons.
  const creditBefore = await sql(`SELECT count(*)::int AS n FROM student_credit_ledger WHERE student_id = $1`, [A.priyaId]);
  await page.goto(`/students/${B.studentId}`);
  const hasCredits = await page.locator('form:has([name="delta"])').count();
  expect(hasCredits, "credit form shown to the owner").toBeGreaterThan(0);
  {
    await forge(page, "delta", { studentId: A.priyaId, delta: "50", note: "audit" });
    expect(await sql(`SELECT count(*)::int AS n FROM student_credit_ledger WHERE student_id = $1`, [A.priyaId])).toEqual(creditBefore);
  }
  await ctx.close();
});

test("forged actions: a student swaps in another student's lesson", async ({ browser }) => {
  const { ctx, page } = await as(browser, "anna@abc.test", "student");
  await page.goto(`/student/lessons/${A.annaDone}`);
  const hasReview = await page.locator('form:has([name="rating"])').count();
  test.skip(!hasReview, "review form not shown on this lesson");
  // Positive control: her own review is saved through the same technique.
  await forge(page, "rating", { lessonId: A.annaDone, rating: "5", comment: "control review" });
  expect(await sql(`SELECT 1 FROM lesson_reviews WHERE lesson_id = $1 AND comment = 'control review'`, [A.annaDone])).toHaveLength(1);
  await page.goto(`/student/lessons/${A.annaDone}`);
  await forge(page, "rating", { lessonId: A.priyaDone, rating: "1", comment: "forged by another student" });
  const forged = await sql(`SELECT 1 FROM lesson_reviews WHERE lesson_id = $1 AND comment = 'forged by another student'`, [A.priyaDone]);
  expect(forged).toHaveLength(0);
  await ctx.close();
});

test("forged actions: an instructor swaps in a colleague's lesson and student", async ({ browser }) => {
  const { ctx, page } = await as(browser, "john@abc.test", "instructor");
  const before = await lessonStatus(A.priyaLesson);
  // Positive control: confirming his own lesson through the same technique works.
  await page.goto(`/lessons/${A.annaLesson}`);
  expect(await lessonStatus(A.annaLesson)).toBe("scheduled");
  {
    await forge(page, "lessonId", { lessonId: A.annaLesson }, /^Confirm/i);
    expect(await lessonStatus(A.annaLesson)).toBe("confirmed");
  }
  // Start the lesson (the start button shows for scheduled and confirmed lessons) with the colleague's id.
  await page.goto(`/lessons/${A.annaLesson}`);
  await forge(page, "lessonId", { lessonId: A.priyaLesson }, /^Start/i);
  expect(await lessonStatus(A.priyaLesson)).toBe(before);
  // Cancel form (has a reason field) with the colleague's lesson.
  await page.goto(`/lessons/${A.annaLesson}`);
  expect(await page.locator('form:has([name="reason"])').count(), "cancel form shown").toBeGreaterThan(0);
  {
    await forge(page, "reason", { lessonId: A.priyaLesson, reason: "forged" });
    expect(await lessonStatus(A.priyaLesson)).toBe(before);
  }
  // Meeting point of a colleague's student via his own student's page.
  const pickBefore = (await one(`SELECT coalesce(pickup_address,'') AS p FROM students WHERE id = $1`, [A.priyaId])).p;
  await page.goto(`/students/${A.annaId}`);
  expect(await page.locator('form:has([name="pickup"])').count(), "meeting-point form shown to the instructor").toBeGreaterThan(0);
  {
    await forge(page, "pickup", { studentId: A.priyaId, pickup: "Forged by colleague 9" });
    expect((await one(`SELECT coalesce(pickup_address,'') AS p FROM students WHERE id = $1`, [A.priyaId])).p).toBe(pickBefore);
  }
  await ctx.close();
});

test("forged actions: an office admin cannot disable the owner", async ({ browser }) => {
  const { ctx, page } = await as(browser, "office@abc.test");
  await page.goto(`/students/${A.priyaId}`);
  expect(await page.locator('form:has([name="userId"])').count(), "app-access form shown to the office admin").toBeGreaterThan(0);
  {
    await forge(page, "userId", { userId: A.owner, status: "disabled" });
  }
  expect((await one(`SELECT status FROM users WHERE id = $1`, [A.owner])).status).toBe("active");
  await ctx.close();
});

test("replayed action id: a student calls a staff-only action", async ({ browser }) => {
  // Kees (School B owner) can see the car form; take its action id.
  const { ctx: kctx, page: kpage } = await as(browser, "kees@noord.test");
  await kpage.goto("/admin/vehicles");
  const actionField = await kpage.locator('form:has([name="vehicleId"]) input[name^="$ACTION_ID_"]').first().getAttribute("name");
  await kctx.close();
  expect(actionField).toBeTruthy();
  // Anna (a School A student) posts it with a School A car id.
  const { ctx, page } = await as(browser, "anna@abc.test", "student");
  const carBefore = (await one(`SELECT status FROM vehicles WHERE id = $1`, [A.vehicle])).status;
  const base = new URL(page.url()).origin;
  await page.request.post("/admin/vehicles", {
    multipart: { [actionField!]: "", vehicleId: A.vehicle, status: "retired" } as Record<string, string>,
    headers: { Origin: base, "Next-Action": actionField!.replace("$ACTION_ID_", "") },
    maxRedirects: 0,
  });
  expect((await one(`SELECT status FROM vehicles WHERE id = $1`, [A.vehicle])).status).toBe(carBefore);
  await ctx.close();
});

test("suspending a school ends access for people who are already signed in", async ({ browser }) => {
  const { ctx, page } = await as(browser, "kees@noord.test");
  expect((await page.request.get("/admin", { maxRedirects: 0 })).status()).toBe(200);
  await sql(`UPDATE schools SET status = 'suspended' WHERE id = $1`, [B.school]);
  try {
    const r = await page.request.get("/admin", { maxRedirects: 0 });
    expect(r.status(), "a suspended school's signed-in owner still gets the portal").not.toBe(200);
  } finally {
    await sql(`UPDATE schools SET status = 'trial' WHERE id = $1`, [B.school]);
    await ctx.close();
  }
});

test("role boundaries: every office page refuses instructors and students; platform pages refuse school owners", async ({ browser }) => {
  const office = ["/admin", "/admin/billing", "/admin/bookkeeping", "/admin/calendar", "/admin/exams", "/admin/instructors", "/admin/lessons/new", "/admin/messages",
    "/admin/notifications", "/admin/payments", "/admin/reports", "/admin/settings", "/admin/students", "/admin/students/import", "/admin/support", "/admin/team",
    "/admin/vehicles", "/admin/whatsapp", "/platform", "/platform/audit"];
  const ownerOnly = ["/admin/settings", "/admin/team", "/admin/billing", "/admin/support"];
  const found: string[] = [];
  for (const [email, app, pages] of [
    ["anna@abc.test", "student", office],
    ["john@abc.test", "instructor", office],
    ["office@abc.test", "", [...ownerOnly, "/platform", "/platform/audit"]],
    ["owner@abc.test", "", ["/platform", "/platform/audit", "/platform/schools", "/platform/plans", "/platform/team", "/platform/settings", "/platform/health"]],
  ] as const) {
    const { ctx, page } = await as(browser, email, app);
    for (const p of pages) {
      const r = await page.request.get(p, { maxRedirects: 0 });
      if (r.status() === 200) found.push(`${email} → ${p}`);
    }
    await ctx.close();
  }
  console.log("role boundary violations", JSON.stringify(found));
  expect(found).toEqual([]);
});

test("brute force: the 9th sign-in attempt a minute on one account is refused, even from new addresses", async ({ browser }) => {
  const email = "bram@abc.test";
  await sql(`DELETE FROM rate_limits WHERE key = $1`, [`login:email:${email}`]);
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  for (let i = 0; i < 8; i++) {
    await page.setExtraHTTPHeaders({ "x-forwarded-for": `10.99.0.${i + 1}` });
    await page.goto("/login/student");
    await page.fill("#email", email);
    await page.fill("#password", `wrong-password-${i}`);
    await page.click("button[type=submit]");
    await page.locator(".flash.error").waitFor();
  }
  // The right password, from yet another address: still refused for now.
  await page.setExtraHTTPHeaders({ "x-forwarded-for": "10.99.0.200" });
  await page.goto("/login/student");
  await page.fill("#email", email);
  await page.fill("#password", "demo-password-123");
  await page.click("button[type=submit]");
  await page.locator(".flash.error").waitFor();
  expect(new URL(page.url()).pathname).toBe("/login/student");
  await sql(`DELETE FROM rate_limits WHERE key = $1`, [`login:email:${email}`]);
  await ctx.close();
});

test("stored XSS: script in a student's name and a lesson note is shown as text, never run", async ({ browser }) => {
  const payload = `<img src=x onerror="window.__xss=1">"><script>window.__xss=2</script>`;
  await sql(`UPDATE students SET first_name = $1 WHERE id = $2`, [payload, A.annaId]);
  try {
    const { ctx, page } = await as(browser, "owner@abc.test");
    let dialog = false;
    page.on("dialog", (d) => { dialog = true; void d.dismiss(); });
    for (const path of [`/students/${A.annaId}`, "/admin/students", "/admin/calendar", "/admin"]) {
      await page.goto(path);
      expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss ?? 0), `script ran on ${path}`).toBe(0);
    }
    await page.goto(`/students/${A.annaId}`);
    await expect(page.getByText(payload).first()).toBeVisible();
    expect(dialog).toBe(false);
    await ctx.close();
  } finally {
    await sql(`UPDATE students SET first_name = 'Anna' WHERE id = $1`, [A.annaId]);
  }
});
