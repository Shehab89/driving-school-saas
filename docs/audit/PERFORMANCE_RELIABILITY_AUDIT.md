# Performance and reliability audit

**All numbers are local measurements** on one machine (4 vCPU Intel Xeon 2.3 GHz, 16 GB, Node 22, PostgreSQL 16 on the same machine, one app process, pool 20), not production figures. A small cloud instance will be slower per request; the shape of the results is what matters.

## 1. Load test (`npm run load:test -- --schools 100 --students 60 --duration 15 --concurrency 10,25,50`)

Data seeded through the real services: **100 schools, 500 instructors, 6,000 students (with logins), 486,000 lessons, 456,000 feedback rows, 885 MB database.** Result file: `load-results/2026-12-13T16-12-41-183Z.json` (not committed; regenerate with the command).

| Step | Result |
|---|---|
| 6,000 bookings through `bookLesson`, 100 schools in parallel | 0 failures; latency p50 529 ms, p95 644 ms, p99 700 ms (100 concurrent writers on 4 cores) |
| Race: 25 students on one instructor slot | 1 succeeded, 24 refused `slot_taken` |
| Race: 1 student, 5 instructors, same time | 1 succeeded |
| HTTP, 10 concurrent users (mix of student, instructor, office pages) | **34.7 req/s, p50 291 ms, p95 531 ms, p99 637 ms, 0 % errors** |
| HTTP, 25 concurrent users | 37.9 req/s, p50 588 ms, p95 1,288 ms, p99 1,495 ms, 0 % errors |
| HTTP, 50 concurrent users | 31.3 req/s, p50 1,434 ms, p95 3,078 ms, p99 3,438 ms, 0 % errors |
| One background job tick on the full data set | 1.85 s |

Slowest page: `/student/lessons` (p50 515 ms at 10 users). Profiling the student dashboard loader on the 486k-lesson database: **14 queries, 41 ms total database time**, slowest query 4.4 ms — so the time is server rendering (CPU), not the database. One process saturates at ≈ 35 requests/second on this machine.

What it means: 10–30 schools generate a few requests per second at peak (Monday morning, everyone checking the app). One small instance is enough for the pilot and the growth stage. At 50–100 schools run 2 app instances (or a bigger one). CPU, memory and connection-pool usage per process were **not** separately recorded by the load tool (not measured — don't quote numbers).

## 2. Efficiency checks

| Check | Result |
|---|---|
| N+1 queries | none found in the profiled dashboard (14 fixed queries regardless of lesson count) |
| Indexes | lessons have GiST exclusion indexes (instructor/vehicle/student + time) and school/student/time indexes; slow-query check above found nothing over 5 ms |
| JavaScript size | 103 kB shared first-load JS; largest page 137 kB (calendar) |
| Blocking work | PDF and ZIP generation is synchronous in the request (ZIP capped at 3,000 invoices) — fine for a pilot |
| Connection pool | `DATABASE_POOL_MAX` (default 10 per process) + platform pool; documented formula in `.env.example` |

## 3. Reliability

| Area | State | Evidence |
|---|---|---|
| Double booking under concurrency | enforced by the database | 20-way parallel test, load-test races |
| Error handling | consistent JSON errors on APIs; translated flash messages on forms; unknown errors logged as JSON | `src/server/api.ts`, `src/server/web.ts` |
| Health checks | `/api/health` (public, DB ping) and `/api/health/details` (secret; stuck e-mails, failed e-mails, unprocessed webhooks; returns 503 when someone must act) | curl |
| Background jobs | in-process every minute with an advisory lock; e-mail outbox with retries; job tick idempotent | `jobs.test.ts` |
| Backups | `scripts/backup-db.sh` (pg_dump custom format, verified by `pg_restore --list`) | ran: 524 kB dump of the test DB |
| **Restore drill** | `scripts/restore-drill.sh` into a new database: counts matched (2 schools, 35 students, 385 lessons, 287 payments, 23 migrations). RLS still forced on 45/50 tables after restore; app role sees 0 rows without tenant context | run on 13 Dec 2026 |
| Rollback | documented in `docs/OPERATIONS.md` §4 (redeploy previous image; migrations are additive) | not exercised on a real host |
| Monitoring / alerting | **not configured** (F-12) | — |
| Single point of failure | one app + one DB instance | accepted for pilot |

## 4. Recommendations

1. Before the pilot: switch on the host's daily database backups **and** run `backup-db.sh` daily to storage outside the host (R-03).
2. Add an uptime monitor on `/api/health/details` with the cron secret (free tier of e.g. UptimeRobot/Better Stack) (R-10).
3. At ~30 schools: second app instance + set `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY`; repeat this load test on the real host.
