# Platform console (`/platform`)

The screens the people who run Drivolt use to manage the whole service. Modelled on the
admin back-offices of subscription SaaS products (MRR/ARR tiles, customer health scores,
a "needs attention" queue, customer 360 pages with internal notes, a status page and an
immutable audit log).

| Page | What it is for |
| --- | --- |
| `/platform` | Overview: monthly recurring revenue (and per year), paying schools and average per school, trial-to-paid rate, late payments, schools that left, lessons and students, growth over 6 months, and a list of what needs attention (trials ending or ended, late payments, closed schools whose data must be deleted within 30 days, owners who never accepted, failed e-mails, paused schools). |
| `/platform/schools` | All schools with search, filters (status, plan), sort (also by health), health score and CSV download. New school form (plan and trial length come from the platform settings). |
| `/platform/schools/:id` | Tabs: overview (usage vs plan limits, owner/office accounts with two-step status, recovery link, two-step reset), plan and billing (plan, status, extend trial, paid-until date), school details, internal notes (pinned notes show on top; platform only), support access (only under the owner's grant), status with reason and end of contract (export and delete). |
| `/platform/plans` | Plans and prices: price, instructor/student limits, features, offered or not; counts and revenue per plan. The default plan cannot be withdrawn. |
| `/platform/team` | Platform admins: invite, turn off/on, sign out everywhere, reset two-step. Never yourself, never the last active admin. |
| `/platform/settings` | Notice shown on every school's portal (with an end date), default plan and trial days for new schools, support e-mail, two-step sign-in rules. |
| `/platform/health` | Status page: database, background-job heartbeats, e-mail queue and failures, which outside services are set up, version, memory, database size. |
| `/platform/audit` | Audit log with filters (platform only / everyone, period, search, school), paging and CSV. Inside schools only the action and the role are shown, never details or students' e-mails. |

Health score (0–100): lessons in the last 30 days (up to 40), owner signed in within 7 days (30) or 30 days (15),
paying (20) or on trial (12), no failed e-mails in 7 days (10). Paused schools are capped at 20, closed at 0.
Healthy ≥ 70, watch 40–69, at risk < 40.

Privacy stays as before: counts and the owner's business contact for every school; anything inside a school only
under the owner's time-boxed support grant. Every change is written to the audit log.
