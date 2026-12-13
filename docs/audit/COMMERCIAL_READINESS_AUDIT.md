# Commercial readiness audit

Verified product capabilities are separated from business assumptions. No market data was invented; market figures come only from your own earlier feasibility study (`/mnt/project-files/driving-school/FEASIBILITY.md`) and are marked as such.

## 1. What a driving school can do today (verified by tests)

Daily operations are covered end to end: students (import from Excel, self sign-up), instructors and their hours, cars and maintenance, calendar with booking/moving/cancelling under the 24 h rule, meeting points, lesson feedback and progress per skill, CBR exam planning, packages/credits, payment requests with cash/PIN/bank (online with Stripe later), Dutch invoices with BTW as PDF, bookkeeping overview and exports, reminders the day before and 30 minutes before, student app and instructor app (installable on the phone), NL/EN/AR. For a one-person school the app automatically becomes a simple "My school" app.

**Assessment:** enough for a small Dutch school to run its daily work in it. That is a product statement from the tests, not proof that schools will pay — only the pilot can show that.

## 2. Checklist

| Item | State | Note |
|---|---|---|
| Landing page / marketing site | **Missing** | the root URL goes to sign-in. A one-page site (what it is, price, contact) is needed before outreach to school #2 |
| Branding | Present | logo, app icons, school's own logo on e-mails and sign-in |
| Pricing page | Missing (public) | plans exist in the app (Solo €30, Team €64, School €114 per month excl. BTW); show them on the landing page |
| Subscription plans in the app | Present, manual billing | PAYMENT_SUBSCRIPTION_AUDIT.md §B |
| Free trial | Present but not enforced | 30-day trial created, nothing happens at the end (F-08) |
| Demo | Present | clickable demo artifact with fake data; local seed script with demo data |
| Contact information / customer support | Partial | in-app "Support" page for owners (grant access); **no support e-mail or phone shown** — add once the domain/e-mail exists |
| Onboarding | Partial | empty states guide; student import; no guided first-day checklist (recommend a 1-page PDF/Doc for the pilot school) |
| Transactional e-mails | Implemented, not live | needs Resend + domain (AI_AUTOMATION_AUDIT.md §3) |
| Product documentation | Partial | technical docs in `docs/`; install-on-phone guide (AR/NL); no end-user manual |
| Terms and conditions | **Missing** | needed before charging: liability, availability, payment terms, termination; Dutch law (*legal*) |
| Privacy statement + DPA | **Missing** | see GDPR report — needed before real data |
| Customer feedback mechanism | Partial | students rate lessons; no "send feedback to DriveDesk" button for schools |
| Support procedures | Partial | `docs/OPERATIONS.md` incidents/routine; no response-time promise |
| Error reporting | Partial | logs + health check; no alerting (F-12) |

## 3. Gaps that could stop adoption (assumptions to test in the pilot, not verified facts)

- Online payment by iDEAL is common in NL; the first school starts with cash/PIN/bank, which is fine for a pilot but most schools will expect iDEAL (needs Stripe live).
- No direct CBR connection (only manual exam planning) — competitors may offer more; your earlier research covers this.
- No WhatsApp messages (dropped for now) — reminders by e-mail only. Many Dutch students read WhatsApp more than e-mail; watch whether reminders are read.
- No recurring weekly lessons — schools with fixed weekly slots must book each lesson.

## 4. Verdict

Commercially ready for a **hand-held pilot with one school** that you know personally, priced at €30/month with a monthly invoice from your bookkeeping. Not ready for paid acquisition or self-service sign-ups of schools: landing page, terms, privacy statement, DPA, support contact and the e-mail domain come first.
