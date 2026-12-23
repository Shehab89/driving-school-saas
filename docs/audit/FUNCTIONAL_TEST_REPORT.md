# Functional test report

All results below come from tests that were **run** on 13 December 2026 on a local copy (PostgreSQL 16, production build `next start`, 4 vCPU), against throw-away databases with synthetic data. "Pass" means an automated test or a scripted check executed and succeeded. Nothing that was only read in the code is counted as passed.

## 1. Test runs

| Suite | Command | Result |
|---|---|---|
| Type check | `npm run lint` | pass |
| Unit (pure logic: scheduling engine, policies, VAT, PDF, CSV, i18n completeness, webhooks parsing) | `npm test` | **104 / 104 pass** |
| Integration (real PostgreSQL, real services) | `npm run test:integration` | **216 / 216 pass** (206 existing + 10 new) |
| Browser end-to-end (Chromium, desktop + phone) | `npx playwright test` | **55 / 55 pass** (42 existing + 13 new) |
| Load / capacity | `npm run load:test -- --schools 100 --students 60` | 0 booking failures, 0 HTTP errors (PERFORMANCE_RELIABILITY_AUDIT.md) |
| Accessibility scan (axe-core 4, 28 screens) | `/tmp` script, see UX report | 6 rule types found → fixed (UX report) |
| Backup → restore drill | `scripts/backup-db.sh`, `scripts/restore-drill.sh` | pass (counts match; RLS still forced) |
| Dependency audit | `npm audit --omit=dev` | 0 vulnerabilities |

## 2. Feature coverage

Status key: **Pass** = executed test passed · **Fixed** = failed, fixed, re-run passed · **N/I** = not implemented · **Blocked** = needs an external service that does not exist yet.

### 2.1 School management
| Feature | Status | Evidence |
|---|---|---|
| School creation (by platform admin) | Pass | `signup.test.ts`, seed, `createSchool` in fixtures |
| Self-service school registration | N/I | schools are created by the platform admin (`/platform`) — fine for a hand-held pilot |
| Edit profile, settings, opening hours, closures, payment methods, VAT/KvK/IBAN, logo | Pass | `staff.spec.ts`, `business.spec.ts`, `payment-methods.test.ts`, `business-tools.test.ts` |
| Activation / trial | Pass (trial created on school creation) | `schools.ts`; trial end is **not enforced** (F-08) |
| Suspension | **Fixed** (F-01) | MT-11 |
| School deletion / offboarding | N/I | no process to export + delete a school at contract end (F-10) |
| Multiple schools | Pass | two schools in all browser tests; 100 in the load test |

### 2.2 Users
| Feature | Status | Evidence |
|---|---|---|
| Invite office admin / instructor, activation link | Pass | `auth.test.ts`, `auth.spec.ts` |
| Login / logout / session revoked on logout | Pass | `logout.test.ts`, `auth.spec.ts` |
| Password reset (e-mail link, 1 h, single use) | Pass | `auth.test.ts`, `auth.spec.ts` (link read from the console mail log) |
| Disable / re-enable, role change (owner only) | Pass | `auth.test.ts` "only the owner manages staff" |
| Permission enforcement | Pass | MT-1…MT-10 |
| 2FA | N/I | F-06 |

### 2.3 Instructors
| Feature | Status | Evidence |
|---|---|---|
| Create/edit, default car, colour, hourly rate | Pass | `topics-reviews.test.ts`, `staff.spec.ts` |
| Weekly availability, exceptions, time off | Pass | `scheduling-engine.test.ts`, `reschedule-grid.test.ts` |
| Own schedule (day/week/month), own students only | Pass | `tour.spec.ts`, MT-3 |
| Lesson history, hourly-rate pay, mileage log | Pass | `topics-reviews.test.ts`, `business-tools.test.ts`, `business.spec.ts` |
| Deactivation without data loss | Pass | team service keeps lessons; covered in `auth.test.ts` |

### 2.4 Vehicles
| Feature | Status | Evidence |
|---|---|---|
| Add/edit, transmission, licence category, default instructor car | Pass | `staff.spec.ts` |
| Maintenance status/windows block booking | Pass | `scheduling-engine.test.ts` "respects vehicle maintenance windows"; slot search only uses `status = 'active'` cars |
| Two instructors can't take one car at once (parallel) | Pass | `audit-concurrency-dst.test.ts` |
| Maintenance cost records | N/I | only status + windows |

### 2.5 Students
| Feature | Status | Evidence |
|---|---|---|
| Create, import from Excel/CSV, self sign-up | Pass | `solo-and-import.test.ts`, `signup.test.ts`; sign-up has no e-mail verification (F-04) |
| Profile edit, contact details, meeting point | Pass | `student.spec.ts`, `meeting-points.test.ts` |
| Lesson history, progress, skills, levels, instructor feedback, reviews | Pass | `feedback.test.ts`, `topics-reviews.test.ts` |
| Payments, outstanding balance, credits/packages | Pass | `billing-models.test.ts`, `payments.test.ts` |
| Notifications preferences | Pass | `notifications.test.ts` |
| Data export (JSON), erasure, retention | Pass | `privacy.test.ts` |

### 2.6 Booking and scheduling (critical)
| Feature | Status | Evidence |
|---|---|---|
| Book, confirm, start, complete, cancel, no-show | Pass | `booking.test.ts`, `staff.spec.ts` |
| Reschedule with 24 h rule, approval flow | Pass | `reschedule.test.ts`, `reschedule-grid.test.ts` |
| Instructor / car / student availability | Pass | engine unit tests |
| **20 simultaneous bookings of one instructor + car slot** | **Pass: exactly 1 saved, 19 refused with `slot_taken`** | `audit-concurrency-dst.test.ts`; enforced by PostgreSQL `EXCLUDE` constraints, not by the screen |
| Load-test race: 25 students on one slot; 1 student on 5 instructors | Pass: 1 winner each | load test |
| Student self-booking cap (3 upcoming) | Pass | `reschedule-grid.test.ts` |
| Student books an arbitrary length | **Fixed** (F-02) | `audit-self-booking-length.test.ts` |
| Recurring (weekly series) bookings | N/I | each lesson is booked separately |
| Time zone / **DST spring forward and fall back** (Europe/Amsterdam) | Pass | `audit-concurrency-dst.test.ts`: 60-minute slots, local 08:00 start, correct UTC offset on both change days |
| Notifications after changes | Pass (queued) / Blocked (real delivery) | `notifications.test.ts`; real sending needs Resend |
| CBR exam in calendar, clash refused | Pass | `cbr.test.ts` |

### 2.7 Money
| Feature | Status | Evidence |
|---|---|---|
| Manual payments (cash/PIN/bank), payment request after lesson | Pass | `payment-methods.test.ts`, `staff.spec.ts` |
| Outstanding/overdue, reminders | Pass | `reports.test.ts`, `jobs.test.ts` |
| Packages / credits | Pass | `billing-models.test.ts` |
| Refund records, void invoice | Pass | `billing-models.test.ts`, `payment-methods.test.ts` |
| Invoices (Dutch PDF, BTW, sequential numbers), bookkeeping page, CSV + ZIP export | Pass | `invoices.test.ts`, `staff.spec.ts` |
| Financial data only for staff | Pass | MT-2, MT-3 |
| Online payment (Stripe) end to end | **Blocked** | no Stripe test keys; webhook mapping/idempotency unit+integration tested with signed fake events |

## 3. Totals

| Category | Total tests | Passed | Failed | Blocked | Not implemented |
|---|---|---|---|---|---|
| Unit | 104 | 104 | 0 | 0 | – |
| Integration | 216 | 216 | 0 | 0 | – |
| Browser E2E (incl. 13 attack tests) | 55 | 55 | 0 | 0 | – |
| Load-test checks (seed bookings, 2 races, 3 HTTP steps, job tick) | 7 | 7 | 0 | 0 | – |
| Backup/restore drill | 2 | 2 | 0 | 0 | – |
| Accessibility rule checks (28 screens) | 28 | see UX report | – | – | – |
| Real e-mail delivery, Stripe live/test payments, WhatsApp | 3 | 0 | 0 | 3 | – |
| Features checked above that do not exist | 6 | – | – | – | 6 (self-service school sign-up, school offboarding, 2FA, recurring lessons, vehicle cost records, trial expiry) |

Failures found during the audit (F-01, F-02) are counted as passed only after the fix was re-tested.
