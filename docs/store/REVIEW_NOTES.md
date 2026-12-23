# Drivolt: notes for the store reviewers

Both stores need working logins, because nothing in Drivolt works without an account
from a driving school. Before the first submission, create a **demo school** on the live
server (school name "Drivolt Demo", fake students and lessons only, never real people)
and fill in the logins below in the store forms. Keep these accounts working for as long
as the app is in the stores: a reviewer who cannot sign in rejects the update.

| Role | E-mail | Password | Opens |
|---|---|---|---|
| Student | `review.student@drivolt.nl` | (set on the live server) | student app |
| Instructor | `review.instructor@drivolt.nl` | (set on the live server) | staff app |
| School owner | `review.owner@drivolt.nl` | (set on the live server) | staff app (owner sees the whole school) |

The student app's reviewer gets the student login; the staff app's reviewer gets the
instructor and owner logins.

Give the demo school one or two future lessons, a lesson package, an exam and a paid
invoice, so every screen has something to show.

## App Store Connect → App Review Information → Notes

Paste the matching text (English) and fill in the passwords.

Student app:

```
Drivolt Student is the app for students of Dutch driving schools that use Drivolt.
Driving schools subscribe to Drivolt outside the app and create accounts for their
students. There is no public sign-up, which is why we provide a demo account.
Instructors and school staff use our separate app, Drivolt Instructor.

Demo login (school "Drivolt Demo", fake data):
- Student: review.student@drivolt.nl / <password>

What to try: see the next lesson, book a lesson (Book), see progress, payments and
invoices (the PDF opens the share sheet), add a lesson to the calendar.
```

Staff app:

```
Drivolt Instructor is the app for driving instructors and driving school staff in the
Netherlands. What a person sees depends on their role. Driving schools subscribe to
Drivolt outside the app; there is no public sign-up, which is why we provide demo
accounts. Students use our separate app, Drivolt Student.

Demo logins (school "Drivolt Demo", fake data):
- Instructor: review.instructor@drivolt.nl / <password>
- Owner:      review.owner@drivolt.nl / <password>

What to try:
1. Instructor: today's lessons with meeting points (opens Maps), record the lesson
   result, book the next lesson.
2. Owner: calendar of all instructors, students, CBR exams, invoices.
```

Add to both:

```
Payments: students pay their driving school for real-world driving lessons
(guideline 3.1.3(e)). There are no digital goods or in-app purchases.
Phone features: push notifications remind students and instructors before each lesson
and when a lesson moves; tapping one opens the lesson. Invoices open in the share sheet,
meeting points open in Maps.
Account deletion: Profile > Delete my account (guideline 5.1.1(v)).
The app is available in Dutch, English and Arabic (follows the phone's language).
```

## Google Play Console → App content → App access

Choose **All or some functionality is restricted**, then add the logins for that app (student app: Student; staff app: Instructor and School owner):

- Name: `Student` — username `review.student@drivolt.nl`, password …,
  "Sign in with the e-mail and password. No other steps."
- Name: `Instructor` — `review.instructor@drivolt.nl`, password …
- Name: `School owner` — `review.owner@drivolt.nl`, password …

## Known review risks and how they are handled

| Risk | Where | Handling |
|---|---|---|
| "Minimum functionality / just a website" (Apple 4.2, Google webview policy) | Both, mostly Apple | The app adds phone features: downloads to the share sheet, Maps/phone/e-mail links, offline screen, pull to refresh. **Push notifications for lesson reminders** (built in, see RELEASE.md) are the main phone-only feature; mention them in the review notes. If Apple still rejects under 4.2, reply in Resolution Center with the business context above. |
| Several similar apps (Apple 4.3) | Apple | Two apps with different users and different screens (student vs staff); each review note names the other app. The school-portal shell stays a test build. |
| Login not working | Both | Keep the demo accounts above alive; never delete the demo school. |
| Server address question on first start | Both | Store builds have the live server built in and never ask (the release build refuses to build without an https server address). |
| Account deletion | Both | In-app deletion + public `/account-deletion` page. |
| Personal Google account: 12 testers for 14 days | Google | See the Arabic guide: run the closed test with the first school's instructors and students, or use an organisation account. |
