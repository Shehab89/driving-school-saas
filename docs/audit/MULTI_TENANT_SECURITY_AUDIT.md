# Multi-tenant security audit

**Question:** can one driving school, or one person inside a school, see or change data they should not?
**Answer, based on the tests below:** no cross-school leak was found. One real weakness was found and fixed: people already signed in to a school that the platform **suspended** kept full access for up to 14 days (F-01).

Test set-up (local, disposable, `driving_school_e2e` database, production build `next start`):

| Account | School | Role |
|---|---|---|
| owner@abc.test | A "ABC Driving School" | owner |
| office@abc.test (added for the audit) | A | office admin |
| john@abc.test, sanne@abc.test | A | instructors (John teaches Anna, Sanne teaches Priya) |
| anna@abc.test, priya@abc.test | A | students |
| kees@noord.test | B "Rijschool Noord" | owner who also teaches |
| first Noord student (login added for the audit) | B | student |

The attack suite is in the repository and runs in CI: `tests/e2e/security-isolation.spec.ts` (13 tests). Run it with `npm run build && PW_CHROMIUM=/opt/pw-browsers/chromium npx playwright test security-isolation`.

## 1. Results

| # | Attack | Method | Result |
|---|---|---|---|
| MT-1 | School B owner opens 13 School A objects by id: student page, progress report, lesson page/edit/reschedule, invoice page, instructor page, feedback page, invoice PDF, GDPR export, lesson `.ics`, lesson slots API, WhatsApp conversation | direct URLs / API calls with School A UUIDs | **Pass**: all 404; the victim's name or invoice number never in the reply |
| MT-2 | Student Anna opens Priya's lesson, progress, profile, invoice, invoice PDF, data export, `.ics`, slots, the payments/bookkeeping/invoice-ZIP reports, office lists | same school, other student's ids | **Pass**: 404 / 403 / redirect; nothing leaked |
| MT-3 | Instructor John opens Sanne's student Priya (profile, progress, lesson, feedback, export, `.ics`, invoice, office lists, reports) | same school, colleague's ids | **Pass**: 404 / 403 / redirect. `/lessons/<Priya's lesson>` answers 200 with "this is another instructor's lesson" and no data |
| MT-4 | Anonymous requests to 14 id-based pages/APIs, calendar feed with a fake token, health details, cron | no cookie | **Pass**: redirect to login, 401 or 404 |
| MT-5 | **Forged server action**, School B owner: his own forms with School A ids swapped into the hidden fields: confirm lesson, change car status, change a student's meeting point, add 50 lesson credits | browser form with hidden inputs rewritten ("frontend state manipulation"), then submitted | **Pass**: no change in School A rows (checked in the database). A control with his own car proves the forged submit itself works |
| MT-6 | Forged action, student: her own review form with Priya's lesson id | as above | **Pass**: no review on Priya's lesson; control: her own review is saved the same way |
| MT-7 | Forged action, instructor: confirm/start/cancel a colleague's lesson; change a colleague's student's meeting point | as above | **Pass**: unchanged; control: confirming his own lesson works |
| MT-8 | Forged action, office admin: disable the owner's account through the student app-access form | as above | **Pass**: owner stays active |
| MT-9 | Replayed action id: an action id taken from School B owner's car page, posted with a School A **student's** cookie and a School A car id | raw multipart POST with `Next-Action` header | **Pass**: car unchanged |
| MT-10 | Role boundaries: 20 office/platform pages as student and instructor; owner-only pages as office admin; platform pages as school owner | GET without redirects | **Pass**: no 200 |
| MT-11 | **Suspended school**: School B owner signed in, platform sets the school to `suspended`, owner reloads `/admin` | live session | **Failed before the fix** (HTTP 200, full access). **Pass after the fix** (F-01) |
| MT-12 | Database: RLS forced on all 45 tables with `school_id`; app role sees 0 rows without tenant context | SQL on `pg_class`/`pg_policy`, and as `dsa_app_login` on a restored backup | **Pass** (also after backup → restore) |
| MT-13 | Existing integration tests: cross-tenant reads/writes/foreign keys, no-context, audit immutability, support access, WhatsApp agent can't reach other students | `tests/integration/tenant-isolation.test.ts`, `support.test.ts`, `whatsapp-agent.test.ts` | **Pass** (216/216 integration tests) |

Areas not applicable or not testable: file storage (none; logos are in the database and public by design), AI endpoints (WhatsApp/AI switched off; covered by existing integration tests with a fake model), real Stripe/Resend webhooks (no keys; signature code covered by unit tests).

## 2. Database evidence

```
SELECT relname, relrowsecurity, relforcerowsecurity, policy … FROM pg_class …
→ 45 of 50 tables: RLS on + forced, policy (school_id = app_current_school_id())
→ schools: policy (id = app_current_school_id()); app role may only SELECT and update profile columns
→ no RLS: plans, rate_limits, revoked_sessions, email_suppressions, schema_migrations (no school data)
```

After `pg_dump` → `pg_restore --no-owner` into a fresh database: 45/50 tables still forced, and `SELECT count(*) FROM students` as `dsa_app_login` without a tenant setting returns `0`.

## 3. Code paths that bypass RLS (`withPlatform`), reviewed one by one

| File | Why it needs it | Scoped by |
|---|---|---|
| `server/services/auth.ts` | login / reset before the school is known | e-mail + password; reset by hashed token |
| `server/auth/session.ts` | platform admin sessions (no school) | `u.school_id IS NULL` |
| `server/auth/revocation.ts`, `lib/rate-limit.ts` | global tables | no school data |
| `server/services/calendar-feed.ts` | subscribed calendar (no cookie) | user id + HMAC token, constant-time compare, live school only |
| `server/payments/checkout.ts` | `/pay/<48-hex token>` and Stripe webhook routing | random token / signed webhook metadata, then `withTenant` |
| `server/email/webhook.ts` | Resend bounces | Svix signature |
| `server/whatsapp/inbound.ts` | route a WhatsApp number to its school | Meta signature + phone number id |
| `server/services/signup.ts` | find the school for `/join/<slug>` | slug, live schools only |
| `server/services/privacy.ts` | nightly retention across schools | then `withTenant` per school |
| `server/jobs/index.ts` | reminders/outbox across schools | per-row school id |
| `server/services/schools.ts`, `support.ts` | platform admin pages | `saas_admin` role; details only with an active support grant |
| `api/health*` | monitoring | counts only, secret required for details |

No path builds a cross-school query from user input.

## 4. Findings

| ID | Severity | Finding | Status |
|---|---|---|---|
| F-01 | **High** | A suspended or closed school's users who were already signed in kept full access (sessions last 14 days). Sign-in itself was already refused. Reproduced by MT-11. Root cause: `getActor()` checked the user but not the school's status. Fix: the session query joins `schools` and refuses any status other than `trial`/`active` (`src/server/auth/session.ts`). | **Fixed and verified** (MT-11 now passes; all 216 integration and 55 browser tests pass) |
| F-05 | Low | `/join` without a school name lists every school that accepts online sign-ups (name + link). With more than one customer this shows your customer list to anyone. | Open — fix before the 2nd school (R-07) |

## 5. What this does not prove

- These are automated black-box and code-review tests by one auditor, not a penetration test by an independent human team. Before the second paying school, a short human review (≈ €300–500, already advised) is still worth it.
- Tests ran on a local copy; production configuration (secrets, proxy settings, HTTPS) must be checked again on the real host (PRODUCTION_INFRASTRUCTURE_PLAN.md).
