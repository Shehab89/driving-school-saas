# Drivolt: notes for the store reviewers

Both stores need working logins, because nothing in Drivolt works without an account
from a driving school. Before the first submission, create a **demo school** on the live
server (school name "Drivolt Demo", fake students and lessons only, never real people)
and fill in the logins below in the store forms. Keep these accounts working for as long
as the app is in the stores: a reviewer who cannot sign in rejects the update.

| Role | E-mail | Password | Opens |
|---|---|---|---|
| Student | `review.student@drivolt.nl` | (set on the live server) | student app |
| Instructor | `review.instructor@drivolt.nl` | (set on the live server) | instructor app |
| School owner | `review.owner@drivolt.nl` | (set on the live server) | school portal |

Give the demo school one or two future lessons, a lesson package, an exam and a paid
invoice, so every screen has something to show.

## App Store Connect → App Review Information → Notes

Paste this (English) and fill in the passwords:

```
Drivolt is a business app for driving schools in the Netherlands. Driving schools
subscribe to Drivolt outside the app; the school then creates accounts for its students
and instructors. There is no public sign-up, which is why we provide demo accounts.

Demo logins (school "Drivolt Demo", fake data):
- Student:    review.student@drivolt.nl / <password>
- Instructor: review.instructor@drivolt.nl / <password>
- Owner:      review.owner@drivolt.nl / <password>

What to try:
1. Sign in as the student: see the next lesson, book a lesson (Book), see progress,
   payments and invoices (PDF opens the share sheet).
2. Sign in as the instructor: today's lessons with meeting points (opens Maps),
   record the lesson result, book the next lesson.
3. Sign in as the owner: calendar, students, CBR exams, invoices.

Payments: students pay their driving school for real-world driving lessons
(guideline 3.1.3(e)). There are no digital goods or in-app purchases.

Account deletion: Profile > Delete my account (guideline 5.1.1(v)).
The app is available in Dutch, English and Arabic (follows the phone's language).
```

## Google Play Console → App content → App access

Choose **All or some functionality is restricted**, then add one instruction per role:

- Name: `Student` — username `review.student@drivolt.nl`, password …,
  "Sign in with the e-mail and password. No other steps."
- Name: `Instructor` — `review.instructor@drivolt.nl`, password …
- Name: `School owner` — `review.owner@drivolt.nl`, password …

## Known review risks and how they are handled

| Risk | Where | Handling |
|---|---|---|
| "Minimum functionality / just a website" (Apple 4.2, Google webview policy) | Both, mostly Apple | The app adds phone features: downloads to the share sheet, Maps/phone/e-mail links, offline screen, pull to refresh. **Strongest fix: push notifications for lesson reminders** (planned next; see docs/store/RELEASE.md). If Apple rejects under 4.2, reply in Resolution Center with the business context above and add push. |
| Several near-identical apps (Apple 4.3) | Apple | Only **one** app is published (Drivolt, `com.drivolt.app`). The single-role apps stay test builds. |
| Login not working | Both | Keep the demo accounts above alive; never delete the demo school. |
| Server address question on first start | Both | Store builds have the live server built in and never ask (the release build refuses to build without an https server address). |
| Account deletion | Both | In-app deletion + public `/account-deletion` page. |
| Personal Google account: 12 testers for 14 days | Google | See the Arabic guide: run the closed test with the first school's instructors and students, or use an organisation account. |
