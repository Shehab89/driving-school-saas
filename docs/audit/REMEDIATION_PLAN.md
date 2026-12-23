# Remediation plan

Audit date: 13 December 2026. Branch audited: `claude/project-thread-a8rsus` (release PR #11 + Solo €30 plan, PR #12). Fixes made during the audit are on `claude/project-thread-tovptc`.

Effort: **S** = under half a day · **M** = 1–3 days · **L** = a week or more. "Owner" says who has to act: **Code** (a code change), **Shehab** (an account, a setting or a decision), **Legal** (text a lawyer or template should check).

Launch blocker column: **Pilot** = must be done before the first school goes live · **Commercial** = before selling to more schools · **No** = improvement.

## 1. Done during the audit (verified)

| ID | Issue | Fix | Verified by |
|---|---|---|---|
| R-01 | F-01 High: users of a suspended/closed school kept access for up to 14 days | Session check now refuses any user whose school is not `trial` or `active` | `tests/e2e/security-isolation.spec.ts` MT-11 failed before, passes after |
| R-02 | F-02 Medium: a student could book a lesson of any length | Students and the assistant get exactly the lesson type's length; staff unchanged | `tests/integration/audit-self-booking-length.test.ts` (4 tests) |
| R-06 | F-03 Medium: 105 accessibility issues on 28 screens | Contrast of muted text, correct ARIA on calendar/date chips, labelled journey flag, focusable badge list | axe re-scan: 105 → 20 (remaining: R-17) |

## 2. Open items

| Priority | ID | Issue | Required fix | Effort | Owner | Launch blocker |
|---|---|---|---|---|---|---|
| P0 | R-03 | F-11: no backups configured on any host yet | Railway Hobby has no automatic backup schedule → run `scripts/backup-db.sh` daily to storage outside Railway (or use Pro and enable schedules) and do one restore drill on the real host | S | Shehab + Code | **Pilot** |
| P0 | R-04 | F-09: no privacy statement or terms of use in the app | Write privacy statement (NL) + school processing agreement (DPA, verwerkersovereenkomst); add a link on sign-in/sign-up pages | S code, M text | Legal + Code | **Pilot** |
| P0 | R-13 | PR #12 (Solo €30) is not in the release branch PR #11 | Merge PR #12 and this audit PR into the release branch before go-live | S | Shehab | **Pilot** |
| P0 | R-14 | Production environment values | Set strong `SESSION_SECRET`, `ENCRYPTION_KEY`, `CRON_SECRET`, `TRUSTED_PROXY_HOPS=1` (F-13), `APP_URL` on https; WhatsApp/AI keys left empty | S | Shehab | **Pilot** |
| P1 | R-05 | F-04: self sign-up without e-mail verification, on by default | For the pilot: switch "online sign-up and booking" off unless the school wants it. Code: verify e-mail before a new student can book | S setting, M code | Shehab / Code | Pilot (setting) · Commercial (code) |
| P1 | R-07 | F-05: `/join` lists every school | Show nothing without an exact school link | S | Code | Commercial (before school #2) |
| P1 | R-08 | F-10: no school offboarding | Platform action: export school data (ZIP) then delete it after a grace period; written in the DPA | M | Code | Commercial |
| P1 | R-09 | F-06: no two-factor sign-in | TOTP for owners and the platform admin | M | Code | Commercial |
| P1 | R-10 | F-12: no monitoring or alerting | Free uptime monitor on `/api/health/details` + free error tracker | S | Shehab | Pilot (recommended) |
| P1 | R-12 | No written breach procedure | One page: who decides, 72 h AP notification, breach register template, school contact list | S | Shehab | Commercial |
| P2 | R-11 | Platform role bypasses RLS in 16 code paths | Keep a test per path; re-review each new use; consider a narrower role | M | Code | No |
| P2 | R-15 | F-07: 14-day sessions, no idle timeout | 12 h idle timeout for staff | S | Code | No |
| P2 | R-16 | F-16: AI assistant has no token budget | Per-school monthly cap + alert before WhatsApp/AI is switched on | S | Code | Before AI goes on |
| P2 | R-17 | 17 links in text are only shown by colour | Underline links inside text | S | Code | No |
| P2 | R-18 | F-15/U-1: WhatsApp menu items shown although WhatsApp is not offered | Hide WhatsApp navigation when the school has no WhatsApp number | S | Code | No |
| P2 | R-19 | F-08: trial end not enforced, subscription billing manual | Fine for a hand-held pilot (invoice by hand); automate with Stripe Billing before many schools | M | Code + Shehab | Commercial |
| P3 | R-20 | F-17: sign-up reveals an existing account | Neutral message + e-mail | S | Code | No |
| P3 | R-21 | U-2/U-3: lesson type names in one language; 403 page in English | Translate | S | Code | No |
| P3 | R-22 | Human security review | Limited external review (~€300–500) of auth, RLS and platform paths | M | Shehab | Before school #2 (advice) |

## 3. Order of work

1. **Before the first school (pilot):** R-13, R-14, R-03, R-04, R-05 (setting off), R-10.
2. **Before school #2:** R-07, R-12, R-22.
3. **Before selling widely:** R-05 (code), R-08, R-09, R-19.
4. **Anytime:** R-11, R-15, R-16, R-17, R-18, R-20, R-21.
