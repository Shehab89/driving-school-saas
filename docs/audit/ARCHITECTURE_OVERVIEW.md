# Architecture overview (pre-launch audit, 13 December 2026)

Audited code: branch `claude/project-thread-a8rsus` (PR #12, Solo plan €30) which sits on the launch branch of PR #11 (`claude/project-thread-nrjioc`, identical to PR #10's head `2e011c9`). Fixes from this audit are on `claude/project-thread-tovptc`.

Everything below was read from the code or measured on a local copy. Nothing was taken from the older docs without checking it.

## 1. Technology stack (verified)

| Layer | What is used | Evidence |
|---|---|---|
| Web framework | Next.js 15.5 (App Router, React 19 server components, server actions), TypeScript 5.9 | `package.json`, `next.config.ts` |
| Database | PostgreSQL 16, hand-written SQL through `pg` (no ORM) | `src/lib/db.ts`, `db/migrations/001…023` |
| Auth | Own: scrypt password hashes, HS256 JWT in an `HttpOnly` cookie, user row re-read on every request, server-side revocation list | `src/server/auth/session.ts`, `src/lib/crypto.ts` |
| Tenant isolation | `school_id` on every tenant table + PostgreSQL row-level security (`ENABLE` + `FORCE`) + composite foreign keys + two DB roles | migrations 001/006/011, `pg_class` check below |
| Time | Luxon, school time zone `Europe/Amsterdam`, all instants `timestamptz` | `src/lib/time.ts`, scheduling engine |
| E-mail | Resend (provider interface; `console` provider in development) | `src/server/email/*` |
| Payments | Stripe Checkout + Stripe Connect (each school's own account); manual cash/PIN/bank | `src/server/payments/*` |
| WhatsApp + AI | Meta WhatsApp Cloud API + Claude via `@anthropic-ai/sdk` (tool loop). **Not in use for launch** (no keys, no number) | `src/server/whatsapp`, `src/server/agent` |
| Address lookup | PDOK Locatieserver (Dutch government geocoder) for meeting points | `src/server/geo.ts` |
| Background jobs | In-process scheduler (advisory lock) or `GET /api/cron/tick` with a secret | `src/server/jobs/*` |
| Files | School logo stored in the database (`school_logos`, PNG/JPG/WebP sniffed by magic bytes). Invoice PDFs generated on demand. No file storage service. | `src/server/services/branding.ts`, `src/server/invoices/pdf.ts` |
| Mobile | Installable web apps (PWA) + thin Android (Java WebView) and iOS (Swift WKWebView) shells | `android/`, `ios/`, `.github/workflows/android.yml, ios.yml` |
| CI | GitHub Actions: `npm audit`, type check, unit, integration, build, Playwright, Docker build | `.github/workflows/ci.yml` |
| Hosting files | `Dockerfile`, `docker-compose.yml`, `railway.toml`, `render.yaml`, `docs/PILOT_DEPLOY.md` | repo root |

Size: about 27,600 lines of TypeScript, 61 pages, 24 route handlers, 50 tables, 23 migrations.

## 2. Diagram

```mermaid
flowchart LR
  subgraph Users
    O[School owner / office admin<br/>/admin]
    I[Instructor app<br/>/instructor]
    S[Student app<br/>/student]
    P[Platform admin<br/>/platform]
  end
  O & I & S & P -->|HTTPS, session cookie| N[Next.js server<br/>pages + server actions + /api]
  N -->|withTenant: role dsa_app, RLS on| DB[(PostgreSQL 16)]
  N -->|withPlatform: role BYPASSRLS<br/>login, webhooks, jobs, platform pages| DB
  N -->|jobs every minute| J[Outbox: e-mails, reminders,<br/>overdue payments, retention]
  J --> R[Resend e-mail]
  N --> ST[Stripe Checkout / Connect]
  ST -->|signed webhook| N
  R -->|signed webhook: bounces| N
  N -.->|off for launch| WA[WhatsApp + Claude]
  N --> PD[PDOK geocoder]
```

## 3. Database

50 tables. 45 carry `school_id` and have row-level security **enabled and forced** with the policy `school_id = app_current_school_id()`; `schools` itself is filtered on `id`. The five tables without RLS hold no school data: `plans`, `rate_limits`, `revoked_sessions`, `email_suppressions`, `schema_migrations` (checked with a query on `pg_class` / `pg_policy`, see MULTI_TENANT_SECURITY_AUDIT.md §2).

Integrity is enforced in the database, not only in code:

- `UNIQUE (school_id, id)` on every tenant table, and foreign keys of the form `(school_id, student_id) → students (school_id, id)`: a lesson of school A cannot point at a student of school B.
- Three `EXCLUDE USING gist` constraints on `lessons`: no overlapping live lessons for the same instructor, the same car, or the same student.
- A trigger allows only legal lesson status changes; CHECK constraints tie `paid ⇔ paid_at` and similar pairs.
- `UNIQUE (provider, event_id)` makes each payment webhook apply once; `UNIQUE (lesson_id, kind)` bills a lesson once; per-school invoice counters.
- `audit_logs` is append-only for the app role (UPDATE/DELETE revoked).

## 4. Authentication flow

1. `/login` (or `/login/student`, `/login/instructor`) posts a server action. Rate limits: 20 per minute per client address, 8 per minute per e-mail (stored in the database).
2. `login()` reads candidate users with the platform role (the school is not yet known), only for `trial`/`active` schools, and checks the password with scrypt (a dummy hash is checked when no user exists, so timing does not reveal accounts).
3. A JWT (`sub`, `sid` = school, `role`, `tv` = token version, random `jti`) is put in an `HttpOnly`, `SameSite=Lax`, `Secure` (on HTTPS) cookie for 14 days.
4. On **every** request the user row is read again inside the tenant transaction; the session ends if the user is disabled, the role or token version changed, the `jti` was revoked at sign-out, or (since this audit) the school is suspended or closed.
5. Password reset and activation: single-use links stored as SHA-256 hashes; reset links last 1 hour, activation 7 days.

## 5. Authorisation model

Five roles (`src/lib/rbac.ts`): `saas_admin` (platform), `school_owner`, `school_admin` (office), `instructor`, `student`. Roles give permissions; services add ownership checks (an instructor only operates their own lessons and sees students they teach; a student only sees themself). Owner-only: settings, integrations, prices, team, refunds, GDPR erasure. The platform admin sees aggregates and, only while a school owner has granted time-boxed support access, school details (every view is logged in the school's audit log).

## 6. Tenant isolation architecture

`withTenant(schoolId, fn)` opens a transaction on the RLS-bound role and sets `app.school_id` with `set_config(…, true)` (transaction-local, cannot leak to the next request on a pooled connection). Without that setting every query returns zero rows (fail closed: verified on a restored backup, §PERFORMANCE_RELIABILITY_AUDIT). The `BYPASSRLS` role is used in 16 files only: login, password reset, the public calendar feed and pay links (both keyed by unguessable tokens), webhook routing, the rate limiter, background jobs, health checks and the platform admin pages. Each of those was read for this audit (MULTI_TENANT_SECURITY_AUDIT.md §3).

## 7. External dependencies and their state

| Dependency | Needed for | State on 13 Dec 2026 |
|---|---|---|
| Hosting (Railway Hobby planned) | running the app | **not purchased** |
| Domain + DNS | own address, e-mail sender | **not purchased** |
| Resend | all e-mails (invites, resets, reminders, invoices) | **no account/key**; app runs with the `console` provider (e-mails written to the log) |
| Stripe | online payments (iDEAL/card) | **no keys**; cash/PIN/bank transfer work without it |
| Meta WhatsApp, Anthropic | WhatsApp assistant | **off** by decision |
| PDOK | meeting-point addresses | free public service, no account |

## 8. Architectural risks

| Risk | Why it matters | Mitigation |
|---|---|---|
| The `BYPASSRLS` role is powerful | a bug in one of the 16 platform-role code paths could read across schools | each path reviewed; they query by unguessable token or fixed id; keep this list short and review every new `withPlatform` call (§REMEDIATION R-11) |
| One app process + one database | no redundancy; a crash or a bad deploy stops all schools | fine for a pilot; health check + uptime monitor + tested restore before more schools |
| Server-action ids are part of the build | several app instances must share `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` | only relevant when running more than one instance |
| In-process scheduler pauses when the instance sleeps | reminders not sent | do not use a sleeping/free plan in production (Railway Hobby does not sleep by default; Render free does) |
| Own authentication (no identity provider) | no MFA, no SSO | acceptable for a pilot; add TOTP for owners/platform admin before scaling (F-06) |
