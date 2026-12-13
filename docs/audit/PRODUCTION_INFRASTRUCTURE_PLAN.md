# Production infrastructure plan

Nothing here has been bought or configured. Prices were checked on 13 December 2026 where a source is linked; everything else is marked **approximate**. Prices exclude BTW; US dollars ≈ €0.85.

## 1. What the app needs (from the code)

- One long-running Node.js 22 process (Next.js server; also runs the minute jobs in-process). Docker image provided.
- **PostgreSQL 16 with superuser access once**, to create two roles (`dsa_app` subject to RLS, `dsa_platform` with `BYPASSRLS`). Some managed databases refuse `BYPASSRLS` (Render's did — see `docs/PILOT_DEPLOY.md`); a plain Postgres container works.
- No file storage, no Redis, no queue service. ~1 GB disk per ~100 schools of history (load test: 885 MB for 100 schools / 486k lessons).
- Outbound HTTPS to Resend, Stripe, PDOK (and later Meta/Anthropic).

## 2. Hosting — recommendation

| Option | Fit | Approx. monthly cost, pilot |
|---|---|---|
| **Railway (Hobby, region EU West – Amsterdam)** ✅ for the pilot | Docker deploy from GitHub, real Postgres container (roles work), Amsterdam region ([regions](https://docs.railway.com/deployments/regions.md)), no server to maintain | Hobby $5/month incl. $5 usage ([plans](https://docs.railway.com/pricing/plans)); a small app + DB uses roughly $5–10 → **≈ €5–10** |
| Hetzner Cloud (Germany/Finland) + Docker Compose | Cheapest and EU, but you run OS updates, firewall, backups yourself | ≈ €6–11 (from COSTS.md, Nov 2026) |
| Render | Managed, but its managed Postgres refused the `BYPASSRLS` grant in an earlier attempt | ≈ €15–30 |
| Vercel | Not suitable as the only host: serverless functions, no long-running job loop, needs a separate DB | — |
| DigitalOcean App Platform + Managed DB | Works, more expensive for the same | ≈ €25–35 |

**Choose Railway Hobby in the Amsterdam region for 1–5 schools**, move to Railway Pro ($20/month) when you want default automatic backups and more headroom (around 5–10 schools), or to Hetzner if you or a helper can run a server.

## 3. Database hosting

- Region: same as the app (Amsterdam) — data stays in the EU.
- Connection pooling: built into the app (`DATABASE_POOL_MAX`, default 10). No PgBouncer needed below ~3 app instances.
- **Backups:** on Railway, backup schedules are on by default only for Pro/Enterprise; on Hobby you must **switch them on** in the database service's Backups tab (daily kept 6 days, weekly 27 days, monthly 89 days) ([Railway backups](https://docs.railway.com/volumes/backups.md)). These stay at Railway, so also run `scripts/backup-db.sh` daily to storage elsewhere (e.g. an encrypted bucket).
- Point-in-time recovery: not on Railway volumes; daily backups mean up to 24 h of data loss (RPO) unless you add more frequent dumps.
- Monitoring: Railway metrics + `/api/health/details`.

## 4. Domain and DNS checklist

1. Register a domain (e.g. `drivedesk.nl` — check availability; ≈ €10/year, approximate).
2. `app.<domain>` → CNAME to the Railway service domain (Railway shows it); Railway issues the HTTPS certificate automatically.
3. Root `<domain>` → landing page (any static host) with redirect `www` → root.
4. E-mail sending subdomain `mail.<domain>`: SPF, DKIM, return-path records from Resend; DMARC `_dmarc.<domain>` TXT `v=DMARC1; p=none; rua=mailto:…`, later `p=quarantine`.
5. Business mailbox: MX records of the mailbox provider on the root domain.
6. App settings: `APP_URL=https://app.<domain>` (links in e-mails, cookies `Secure`), Stripe webhook `https://app.<domain>/api/webhooks/stripe`, Resend webhook `…/api/webhooks/resend`, Stripe Connect return URL `…/admin/billing/stripe`.
7. `TRUSTED_PROXY_HOPS=1` on Railway.

## 5. Business e-mail vs transactional e-mail

- **Business e-mail** (`info@`, `support@`, `shehab@`): people write to you and you answer. A mailbox service: e.g. Google Workspace or Microsoft 365 (≈ €6–7 per user/month, approximate), or a cheaper EU provider (e.g. Proton, mailbox.org, TransIP mail; ≈ €1–5, approximate). One mailbox with aliases is enough.
- **Transactional e-mail** (invites, resets, booking confirmations, reminders, invoices): sent by the app through an API. **Resend**: free 3,000/month, max 100/day, then Pro $20/month for 50,000 ([pricing](https://resend.com/pricing.md)). Already built in.

## 6. Monitoring

| What | How | Cost |
|---|---|---|
| Uptime + app health | external monitor every 5 min on `/api/health/details` with `Authorization: Bearer $CRON_SECRET`; alert by e-mail/phone | free tier |
| Errors | JSON logs in Railway; optional Sentry free tier | free |
| E-mail delivery | `/admin/notifications` problems filter; Resend dashboard; bounces suppressed automatically | free |
| Payment failures / unprocessed webhooks | included in `/api/health/details` | — |
| Background jobs | stuck e-mails > 15 min → health 503 | — |
| Resources | Railway metrics; set a usage limit/alert in Railway | — |
| Security events | audit log per school; platform audit page | — |

## 7. Backup and disaster recovery

| Item | Target for pilot |
|---|---|
| Frequency | daily (Railway schedule) + daily off-site `pg_dump` |
| Retention | 30 days off-site (`KEEP_DAYS=30`), Railway daily 6 d / weekly 27 d / monthly 89 d |
| Encryption | off-site bucket with encryption at rest; access only for you |
| Restore procedure | `scripts/restore-drill.sh` into a new database, compare counts, then point the app at it; Railway "Restore" in the Backups tab |
| RPO (max data loss) | 24 hours |
| RTO (time to be back) | 2–4 hours (you alone, following OPERATIONS.md) |
| Test | restore drill monthly; first drill **before** the pilot goes live |

**No production backup exists until you have switched it on and restored one successfully.**

## 8. Monthly cost estimate (approximate unless linked)

| Item | 1–5 schools | 10–30 schools | 50–100 schools |
|---|---|---|---|
| Hosting app + DB (mandatory) | €5–10 (Railway Hobby) | €17–40 (Railway Pro $20 + usage) | €50–120 (Pro, 2 app instances, bigger DB) |
| Transactional e-mail (mandatory) | €0 (Resend free) | €17 (Resend Pro $20) | €17–30 |
| Domain (mandatory) | ≈ €1 | ≈ €1 | ≈ €1 |
| Off-site backup storage (mandatory) | €0–2 | €1–3 | €3–6 |
| Business mailbox (optional but advised) | €2–7 | €2–7 | €7–20 |
| Uptime/error monitoring (optional) | €0 | €0 | €0–25 |
| Stripe fees | paid by each school (Connect) | same | same |
| WhatsApp + AI (off) | €0 | €0 | €0 |
| **Mandatory total** | **≈ €6–13** | **≈ €36–61** | **≈ €71–157** |

One-off/annual: Apple developer $99/year and Google Play $25 only if you publish store apps (not needed — installable web apps work); legal templates (terms, privacy, DPA) ≈ €500–1,500 approximate; human security review ≈ €300–500 (earlier advice).

## 9. Infrastructure checklist

**Required before the pilot (first school, real data):**
- [ ] Railway project in **EU West (Amsterdam)**, app + Postgres; roles created with `scripts/setup-prod-roles.sh`
- [ ] Strong random `SESSION_SECRET`, `ENCRYPTION_KEY`, `CRON_SECRET` (≥ 32 chars) set only in Railway
- [ ] `NODE_ENV=production`, `APP_URL=https://…`, `TRUSTED_PROXY_HOPS=1`, `INTERNAL_SCHEDULER` on
- [ ] Database backups switched on + first restore drill done
- [ ] Domain + HTTPS (or Railway's own `*.up.railway.app` HTTPS address for the first weeks)
- [ ] Resend: domain verified (SPF/DKIM/DMARC) — or sandbox sender for internal testing only
- [ ] Platform admin created with `scripts/bootstrap-admin.ts`, long unique password; demo seed **not** run
- [ ] Uptime monitor on `/api/health/details`
- [ ] School's "online sign-up and booking" set as the school wants (F-04)

**Required before commercial launch (school #2 onward, paid):**
- [ ] DPA, privacy statement, terms (legal)
- [ ] Landing page with prices and contact; support e-mail
- [ ] Off-site daily backups, monthly restore drill
- [ ] Stripe test → live for iDEAL (if schools want online payment)
- [ ] Human security review
- [ ] Fix F-05 (`/join` school list), F-06 (2FA for owners/platform admin) planned

**Required before scaling (20+ schools):**
- [ ] Railway Pro or equivalent; 2 app instances; `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY`
- [ ] Resend Pro
- [ ] Automated subscription billing (Stripe Billing)
- [ ] Error tracking + alert routing; load test on the real host
- [ ] School offboarding/deletion procedure automated (F-10)
