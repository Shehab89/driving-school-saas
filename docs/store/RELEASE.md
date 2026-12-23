# Publishing Drivolt on Google Play and the App Store

Two apps are published (Shehab's decision, 23 Dec 2026):

| | Student app | Staff app |
|---|---|---|
| Store name (all languages) | Drivolt Student | Drivolt Instructor |
| Who | students | instructors, school owners, admins: several accounts with different permission levels; a one-person school's owner has the highest level |
| App ID, both stores (can never change after the first upload) | `com.drivolt.student` | `com.drivolt.instructor` |
| Opens | `/student` | `/instructor` |
| Built from | `android/` flavour `student`, `ios/` target `DriveDeskStudent` | flavour `instructor`, target `DriveDeskInstructor` |

| | Google Play | App Store |
|---|---|---|
| Store build | GitHub Actions → "Android apps" → Run workflow, tick **store_build** | GitHub Actions → "iPhone apps" → Run workflow, tick **testflight** |
| Output | `drivolt-student-<version>.aab` and `drivolt-staff-<version>.aab` in the run's Artifacts → upload each in its own Play Console app | Both uploaded straight to TestFlight |

The school-portal shell (`com.drivolt.school`) stays a test build. The two apps have
clearly different users and screens, which keeps Apple guideline 4.3 (copies) low-risk.

Texts: [LISTING.md](LISTING.md). Privacy forms: [PRIVACY_FORMS.md](PRIVACY_FORMS.md).
Reviewer logins and notes: [REVIEW_NOTES.md](REVIEW_NOTES.md). Graphics: `docs/store/graphics/`.

## Before the first store build

1. **Live server** on https with its final address (e.g. `https://app.drivolt.nl`).
   Set it once as repository variable `DRIVEDESK_SERVER_URL` (Settings → Secrets and
   variables → Actions → Variables), or type it in the workflow's `server_url` box.
   Store builds refuse to build without an https address, so users and reviewers never
   see the "server address" question.
2. `/privacy` shows the operator's real name, KvK and address (env `OPERATOR_NAME`,
   `OPERATOR_KVK`, `OPERATOR_ADDRESS`, `PRIVACY_EMAIL`).
3. Demo school + reviewer logins (REVIEW_NOTES.md).

## Android upload key (once)

Google Play signs the app for users with its own key (Play App Signing). We sign
uploads with an **upload key**; if it is ever lost, Google can reset it.

Make it (any computer with Java, or ask Claude to make it):

```
keytool -genkeypair -v -keystore drivolt-upload.jks -alias upload -keyalg RSA -keysize 4096 -validity 10000 -dname "CN=Drivolt"
base64 -w0 drivolt-upload.jks > drivolt-upload.jks.b64     # macOS: base64 -i drivolt-upload.jks
```

Add four **repository secrets** (Settings → Secrets and variables → Actions → New
repository secret). The repository is public, so the key must never be committed:

| Secret | Value |
|---|---|
| `ANDROID_UPLOAD_KEYSTORE_BASE64` | contents of `drivolt-upload.jks.b64` |
| `ANDROID_UPLOAD_KEYSTORE_PASSWORD` | the keystore password |
| `ANDROID_UPLOAD_KEY_ALIAS` | `upload` |
| `ANDROID_UPLOAD_KEY_PASSWORD` | the key password (same as above if keytool didn't ask) |

Keep the `.jks` file and passwords in a password manager as well.

Store build: Actions → **Android apps** → Run workflow → tick *store_build*, version
e.g. `1.0.0` → download `drivolt-google-play-bundle` → Play Console → Test and
release → upload each `.aab` to its own app. `versionCode` is 100 + the run number, so it always grows.

## Apple signing (once)

Uses Apple's cloud-managed signing with an App Store Connect API key; no certificates
to handle by hand.

1. App Store Connect → Users and Access → Integrations → **App Store Connect API** →
   generate a **Team key** with role **App Manager**. Download the `.p8` (only once!).
2. Membership page → **Team ID** (10 characters).
3. App Store Connect → Apps → **+ New App**, twice: name *Drivolt Student*, bundle ID
   `com.drivolt.student`, SKU `drivolt-student`; and *Drivolt Instructor*, bundle ID
   `com.drivolt.instructor`, SKU `drivolt-staff`. Primary language Dutch. (Register
   the bundle IDs first under Certificates, Identifiers & Profiles → Identifiers if they
   are not in the list.)
4. Repository secrets:

| Secret | Value |
|---|---|
| `APPLE_TEAM_ID` | Team ID |
| `ASC_KEY_ID` | Key ID shown next to the key |
| `ASC_ISSUER_ID` | Issuer ID shown above the keys |
| `ASC_KEY_P8` | the whole text of the `.p8` file, including the BEGIN/END lines |

Store build: Actions → **iPhone apps** → Run workflow → tick *testflight* → after
10–30 minutes both builds are in App Store Connect → TestFlight → add it to the version
→ Submit for Review.

The TestFlight job has not run yet (it needs the account); expect one round of fixes
on the first run.

## Every later release

Web-only changes reach the apps without a store release (the apps show the live web
app). A new store build is needed only when `android/` or `ios/` change, or for a new
icon/name. Raise `version_name` each time (1.0.1, 1.1.0, …).

## Push notifications (lesson reminders)

Built in (free services only). The apps ask for permission after sign-in, register the
phone with the server, and show reminders 30 minutes before a lesson (and the day-ahead
reminder, moved/cancelled lessons, earlier free slots; instructors: next lesson). Tapping
one opens that lesson. E-mail reminders keep going as before. Until the keys below are
set, the apps work exactly as before, without push.

**Android: Firebase (free "Spark" plan, no card needed)**

1. https://console.firebase.google.com → Add project "Drivolt" (Google Analytics: **off**).
2. Project settings → General → Add app → Android, twice: package `com.drivolt.student`
   and `com.drivolt.instructor` (optionally `com.drivolt.school`). Skip the
   google-services.json download and SDK steps.
3. Copy into GitHub repository **variables** (not secrets; these values are inside every
   app anyway): `FIREBASE_PROJECT_ID` (Project ID), `FIREBASE_API_KEY` (Web API key),
   `FIREBASE_SENDER_ID` (Project number), `FIREBASE_APP_ID_STUDENT`,
   `FIREBASE_APP_ID_INSTRUCTOR`, `FIREBASE_APP_ID_SCHOOL` (each app's "App ID").
4. Project settings → Service accounts → Generate new private key → put the whole JSON
   on the **server** as env `FCM_SERVICE_ACCOUNT` (this one *is* secret), and set
   `PUSH_PROVIDER=live`.

**iPhone: APNs (included in the Apple Developer membership)**

1. developer.apple.com → Certificates, Identifiers & Profiles → **Keys** → + → tick
   *Apple Push Notifications service (APNs)* → download the `.p8` (once only).
2. On the server: `APNS_KEY` (the .p8 text), `APNS_KEY_ID`, `APNS_TEAM_ID`,
   `PUSH_PROVIDER=live`.
3. Push is switched on for the two bundle IDs automatically by Xcode's cloud signing
   (entitlement `aps-environment` in `ios/project.yml`).

Privacy: the push token is in PRIVACY_FORMS.md, `/privacy` and the iPhone privacy
manifest. Google (FCM) and Apple (APNs) are listed as recipients in `/privacy`.
