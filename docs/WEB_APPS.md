# Browser versions: Drivolt Student and Drivolt Instructor

Before (and next to) the store apps, both apps work in a phone browser and can be put on the
home screen. Nothing to install from a store, no developer account, no cost.

| App | Sign-in | Opens | Manifest |
| --- | --- | --- | --- |
| Drivolt Student | `/login/student` | `/student` | `/student.webmanifest` |
| Drivolt Instructor | `/login/instructor` | `/instructor` | `/instructor.webmanifest` |

## Who sees what in Drivolt Instructor

- **Instructor**: Today, Calendar, Students, Feedback, Availability.
- **Owner or office admin of a school with a team**: the same plus a **School** tab
  (`/instructor/school`) with what their role may do: whole-school calendar, students,
  instructors, CBR exams, payments, messages, cars, reports, bookkeeping; the owner also
  gets prices, team and school settings. Links open the school portal pages.
- **One-person school (solo)**: the owner's single app (Today, Students, Money, More), the
  highest level.

## Install

- Android / desktop Chrome and Edge: the home and profile pages show **Install app**
  (the browser's `beforeinstallprompt`).
- iPhone / iPad: the card shows the Safari steps (Share, *Add to Home Screen*).
- The card is hidden inside the store apps (user agent `DriveDeskAndroid` / `DriveDeskiOS`)
  and once the app runs from the home screen. *Not now* hides it on the home page for 14 days.

## Lesson reminders (Web Push)

Same reminders as the phone apps (lesson soon, moved, cancelled, place opened up), sent
through the browser's own push service (Google for Chrome, Apple for Safari, Mozilla for
Firefox). Free, no account. iPhone needs iOS 16.4+ and the app opened from the home screen.

Server setup, once per environment (dev and production each their own pair):

```sh
npx web-push generate-vapid-keys
```

Set `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` (and optionally `VAPID_SUBJECT`, a `mailto:` or
`https:` contact) plus `PUSH_PROVIDER=live`. Without the keys the reminder button is not shown.
Keep the pair: new keys mean every browser has to turn reminders on again.

How it works: `public/sw.js` (service worker, caches nothing) shows the message and opens the
lesson when tapped; `src/components/web-app-card.tsx` subscribes and posts to
`/api/push/devices` with `platform: "web"`; the server stores the endpoint and keys in
`push_devices` (migration 028) and sends with the `web-push` package. A dead browser
(404/410 from the push service) is removed, and signing out removes the browser via the
`push_token` cookie.
