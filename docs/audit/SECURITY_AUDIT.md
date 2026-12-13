# Application security audit (OWASP Top 10 2021 / OWASP API Top 10 2023)

Method: code review of every server action, route handler and service that takes input, plus tests against the production build on a local machine. Safe methods only; no third-party system was attacked. Multi-tenant and object-level access are in [MULTI_TENANT_SECURITY_AUDIT.md](MULTI_TENANT_SECURITY_AUDIT.md).

## 1. Summary

| Area | Result | Evidence |
|---|---|---|
| Broken object-level authorisation (API1, A01) | No issue found | 13 attack tests, MT-1…MT-10 |
| Broken function-level authorisation (API5) | No issue found | scripted scan of all 94 server actions: 88 check the session and permission first; the other 6 are the public sign-in, sign-up, forgot/reset password, activation and language switch; role-boundary test MT-10 |
| Suspended tenant access (A01) | **F-01 High — fixed** | MT-11 |
| Business-logic abuse (API6) | **F-02 Medium — fixed**: a student could book a lesson of any length (6 h for one credit) | `tests/integration/audit-self-booking-length.test.ts` failed before, passes after |
| SQL injection (A03) | No issue found | all SQL uses `$n` parameters; a scripted scan of every `query/one/many` call found 24 interpolations, all constants or an allow-listed column list (`schools.ts` settings update) |
| Cross-site scripting (A03) | No issue found | React escaping, one `dangerouslySetInnerHTML` (static SVG); nonce-based CSP with `strict-dynamic`; e-mail templates escape every value; stored-XSS test with `<img onerror>` + `<script>` in a student name on 4 pages: nothing ran |
| CSRF | No issue found | Next.js server actions check `Origin`; session cookie `SameSite=Lax`; JSON POST routes need a cookie that cross-site requests don't carry |
| Authentication (A07) | Good, with gaps | scrypt (N=16384), min. 10 characters, constant-time compare, no account enumeration on login/reset (tested), 8 attempts/min per account (tested: 9th refused even from a new address), 20/min per address, sessions revocable. Gaps: **no MFA** (F-06), **14-day sessions without idle timeout** (F-07) |
| Password reset | Good | 1-hour single-use hashed tokens; newer link cancels older; disabled users can't reset; all sessions revoked after reset (existing tests) |
| Session management | Good | `HttpOnly`, `SameSite=Lax`, `Secure` on HTTPS; server-side revocation on sign-out; user row re-read every request |
| Sensitive data exposure (A02) | Good | secrets only in env; app refuses to start with a short `SESSION_SECRET`/`CRON_SECRET`; WhatsApp tokens AES-256-GCM; logs redact e-mail/phone/tokens; one-time links scrubbed from the outbox after sending |
| SSRF (A10) | No issue found | outbound calls only to fixed hosts (PDOK, Stripe, Resend, Meta, Anthropic); no user-supplied URL is fetched |
| File upload | Good | logo only, type decided by magic bytes (PNG/JPG/WebP), served with `nosniff` and `CSP: sandbox` |
| CSV / spreadsheet injection | Good | cells starting with `= + - @` are prefixed in all CSV exports |
| Rate limiting (API4) | Good for a pilot | login, reset, sign-up (6/min per address), export (10/h), WhatsApp. The client address comes from `X-Forwarded-For` using `TRUSTED_PROXY_HOPS` (default 1) — must match the host's proxy chain (F-13) |
| Security headers | Good | measured on `/login`: CSP with nonce, `frame-ancestors 'none'`, HSTS 2 years, `X-Frame-Options DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, COOP; `X-Powered-By` removed |
| CORS | Good | no `Access-Control-Allow-Origin` anywhere; same-origin only |
| Webhooks | Good | Stripe `constructEvent` on the raw body; Resend Svix signature with replay check; Meta HMAC; each event applied once (`UNIQUE (provider, event_id)`); paid amount compared with the stored amount |
| Vulnerable dependencies (A06) | None known | `npm audit --omit=dev`: **0 vulnerabilities** (13 Dec 2026); CI fails on high |
| Secrets in the repository | None found | `.env.example` only has placeholders; demo password `demo-password-123` exists only in the seed script for local/demo data |
| Logging & monitoring (A09) | Partial | JSON logs + audit log per school + `/api/health/details` (secret); **no error tracking or alerting configured** (F-12) |
| Self sign-up | **F-04 Medium** | students can create an account at any school that allows online booking without proving they own the e-mail address; on by default |

## 2. Findings

| ID | Severity | Description | Evidence | Status |
|---|---|---|---|---|
| F-01 | High | Users of a suspended/closed school kept access until their session expired (≤ 14 days) | MT-11 (HTTP 200 after suspension) | **Fixed, verified** |
| F-02 | Medium | Booking form sends start + end; server accepted any length from a student/assistant. Impact: one credit could buy a 6-hour lesson; an instructor's day could be blocked; odd 20-minute lessons. Price was prorated, so no direct underpayment in pay-per-lesson mode | new integration test reproduced it | **Fixed, verified**: students/assistant get exactly the lesson type's length; staff unchanged; moved lessons keep their length (already enforced) |
| F-04 | Medium | Self sign-up without e-mail verification, on by default (`student_self_booking DEFAULT true`). A stranger can register fake students and hold up to 3 lessons each (cap per student, 6 sign-ups/min per address) | `signup.ts`, migration 003 | Open: for the pilot, switch "online sign-up and booking" off unless the school wants it; add e-mail verification before booking (R-05) |
| F-06 | Medium | No two-factor sign-in for school owners and the platform admin (who can change plans/status of every school) | `auth.ts` | Open: use a long unique password + password manager now; add TOTP before scaling (R-09) |
| F-07 | Low | Sessions last 14 days with no idle timeout; risky on shared office PCs | `session.ts` `MAX_AGE_S` | Open: accept for pilot; consider 12 h for staff on shared devices (R-15) |
| F-12 | Low | No error tracking/alerting | no Sentry or similar | Open: add an uptime monitor on `/api/health/details` + free error tracker (R-10) |
| F-13 | Info | Rate-limit address depends on `TRUSTED_PROXY_HOPS` matching the host | `lib/rate-limit.ts` | Configure on deploy (Railway: 1) |
| F-17 | Low | Sign-up says "an account with this e-mail already exists" → reveals that a person is a student of that school | `signup.ts` | Open: accept for pilot (sign-up is rate-limited) |

## 3. Tests added by this audit

- `tests/e2e/security-isolation.spec.ts` — 13 tests (tenant/role attacks, forged and replayed server actions, suspended school, brute force, stored XSS).
- `tests/integration/audit-self-booking-length.test.ts` — 4 tests (F-02).
- `tests/integration/audit-concurrency-dst.test.ts` — 6 tests (20 parallel bookings, car and student clashes, daylight saving time).

## 4. Not done

- No manual penetration test by a human; no fuzzing of every form field.
- Production-only settings (TLS certificate, proxy headers, real secrets, Railway networking) can only be checked after deployment — see the checklist in PRODUCTION_INFRASTRUCTURE_PLAN.md.
