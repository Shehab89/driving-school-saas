# AI and automation audit (incl. e-mail and notifications)

## 1. AI: what exists and its state

The only AI feature is the **WhatsApp assistant** (Claude through `@anthropic-ai/sdk`, `src/server/agent/*`). For the launch it is **off**: no Meta WhatsApp number, no `ANTHROPIC_API_KEY`, and WhatsApp was dropped by decision. Without those, no AI call can happen. Real-model tests are therefore **BLOCKED**; the logic was reviewed and the existing integration tests (fake model) were run.

| Check | Status | Evidence |
|---|---|---|
| AI can only act through a fixed tool list | Verified by code + tests | `tools.ts`: 15 tools; tools for unknown numbers vs. identified students are separate; a tool not offered is refused even if the model asks for it (`runner.ts`) |
| Cannot see another student / school | Verified | tools run in `withTenant(school)` with principal `ai_agent` bound to one student; `bookLesson` refuses another `studentId` (`whatsapp-agent.test.ts`) |
| Linking a phone to a student | Verified | 6-digit code e-mailed to the student's address; HMAC-keyed hash; 3 tries/day per chat and per address |
| Cannot book unavailable slots | Verified | bookings go through `bookLesson` → slot re-validated + database exclusion constraints |
| Cannot confirm in the same turn it proposed | Verified | `confirm_pending_action` refuses when the message id is the proposal's |
| Cannot confirm payments | Verified | no tool changes payment status; only webhooks/staff can |
| Claims success without backend confirmation | Mitigated | tool results come from the database; the reply text is the model's own and could still be wrong in wording (*Cannot verify* without a live model) |
| Prompt injection via user text / database content | Mitigated | injection cannot widen tool permissions (server-side checks); school's "info for assistant" text is school-controlled |
| Lesson length | **Fixed** with F-02 | the assistant now searches slots of the lesson type's length, which is what `bookLesson` now requires |
| Failure / fallback | Verified | model error → deterministic reply with real lesson data + hand-off to staff (`notifications.test.ts` "when the model fails…") |
| Human escalation | Verified | `request_human` tool; dashboard "asked for a person" |
| Loops / runaway cost | Partial | max 8 tool iterations per message; per-number limit on incoming messages per hour. **No monthly token budget per school** (F-16) |
| Model choice / cost | Info | default model from `AGENT_MODEL` (`.env.example`: `claude-opus-5-5`, the most expensive); COSTS.md estimates ≈ €8/school/month with Opus vs. less with a smaller model |
| Logging | Verified | model, token usage and tool calls stored per outgoing message |

**Before switching the assistant on:** add a per-school monthly token cap and alert (R-16), pick the model deliberately, sign Anthropic's DPA, do a light DPIA (GDPR report §3), and run a supervised trial with real conversations.

## 2. Automation (background jobs)

Jobs run every minute in-process (advisory lock so only one instance runs them) or via `GET /api/cron/tick` with `CRON_SECRET`.

| Job | Checked | Result |
|---|---|---|
| E-mail outbox (claim with `FOR UPDATE SKIP LOCKED`, retry with back-off 2^n min, failed after 5) | `jobs.test.ts` | Pass: two workers racing produce one e-mail; outage → retries → failed |
| Day-ahead and 30-minute reminders, no duplicates | `invoice-email-and-soon-reminders.test.ts`, `notifications.test.ts` | Pass |
| Overdue payments + one reminder | `jobs.test.ts`, `reports.test.ts` | Pass |
| Retention (erase, prune) | `privacy.test.ts` | Pass |
| Suspended schools excluded from reminders | code (`status IN ('trial','active')`) | Pass by review |
| Full tick on 100 schools / 486,000 lessons | load test | 1.85 s, OK |

## 3. E-mail and notifications

No e-mail provider is set up, so **real delivery tests are DEFERRED UNTIL EMAIL PROVIDER CONFIGURATION**. Locally the `console` provider plays the role of Mailpit: every e-mail is written to the server log, and the browser tests read activation and reset links from it (`auth.spec.ts`).

| Check | Status | Evidence |
|---|---|---|
| Templates: invite, activation, password reset/changed, lesson booked/moved/cancelled, reminders (day-ahead, 30 min), payment request/receipt/failed/refunded, invoice PDF + school copy, reschedule requests, announcements | Verified (rendering) | 26 template types in `templates.ts`; every value HTML-escaped |
| Correct recipient | Verified | tests check the student, instructor, and school copy recipients |
| Language | Verified | rendered in the recipient's language (EN/NL/AR); completeness of NL/AR dictionaries enforced by unit tests |
| Date/time | Verified | formatted in the school's time zone (DST test above) |
| Duplicate prevention | Verified | `dedupe_key` unique; reminders flagged per lesson |
| Failed delivery | Verified | retries + permanent failure + "Sent messages" page with problems filter; hard bounces suppress the address (Resend webhook, Svix-verified) |
| Secrets in stored e-mails | Verified | reset/activation URLs scrubbed after sending |

### Future e-mail configuration checklist
1. Buy the domain (`drivolt.nl`, free on 23 Dec 2026) — not done.
2. Resend account, region EU if offered; add the domain; publish the **SPF** (`include` record Resend shows), **DKIM** (CNAME/TXT records Resend shows) and a **DMARC** record, start with `v=DMARC1; p=none; rua=mailto:dmarc@<domain>`, move to `quarantine` after 2–4 weeks of clean reports.
3. Send from a subdomain such as `mail.<domain>` (keeps the main domain's reputation separate).
4. Set `EMAIL_PROVIDER=resend`, `RESEND_API_KEY`, `EMAIL_FROM="DriveDesk <no-reply@mail.<domain>>"`.
5. Create the Resend webhook to `/api/webhooks/resend` (bounces, complaints) and set `RESEND_WEBHOOK_SECRET`.
6. Send yourself every template once (invite, reset, booking, reminder, invoice) and check Gmail/Outlook spam folders and mail-tester.com score.
7. Watch the free-plan limit: **3,000 e-mails/month and 100/day** ([Resend pricing](https://resend.com/pricing.md)). One school with ~80 active students sends roughly 25–40 per day; a busy Monday plus invoices can approach 100. Move to Pro ($20/month, 50,000) at the second or third school.
