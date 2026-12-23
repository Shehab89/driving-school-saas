# Publishing Drivolt on Google Play and the App Store

One app is published: **Drivolt**. Everyone signs in and the server sends each role
(student, instructor, school owner, solo instructor) to its own screens.

| | Google Play | App Store |
|---|---|---|
| App ID (can never change after the first upload) | `com.drivolt.app` | `com.drivolt.app` |
| Built from | `android/`, flavour `drivolt` | `ios/`, target `Drivolt` |
| Store build | GitHub Actions → "Android apps" → Run workflow, tick **store_build** | GitHub Actions → "iPhone apps" → Run workflow, tick **testflight** |
| Output | `drivolt-<version>.aab` in the run's Artifacts → upload in Play Console | Uploaded straight to TestFlight |

The single-role apps (`com.drivolt.student`, `.instructor`, `.school`) stay test builds
for direct installs; publishing them as well would risk Apple guideline 4.3 (copies).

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
release → upload the `.aab`. `versionCode` is 100 + the run number, so it always grows.

## Apple signing (once)

Uses Apple's cloud-managed signing with an App Store Connect API key; no certificates
to handle by hand.

1. App Store Connect → Users and Access → Integrations → **App Store Connect API** →
   generate a **Team key** with role **App Manager**. Download the `.p8` (only once!).
2. Membership page → **Team ID** (10 characters).
3. App Store Connect → Apps → **+ New App**: platform iOS, name *Drivolt*, primary
   language Dutch, bundle ID `com.drivolt.app` (register it first under Certificates,
   Identifiers & Profiles → Identifiers if it is not in the list), SKU `drivolt-ios`.
4. Repository secrets:

| Secret | Value |
|---|---|
| `APPLE_TEAM_ID` | Team ID |
| `ASC_KEY_ID` | Key ID shown next to the key |
| `ASC_ISSUER_ID` | Issuer ID shown above the keys |
| `ASC_KEY_P8` | the whole text of the `.p8` file, including the BEGIN/END lines |

Store build: Actions → **iPhone apps** → Run workflow → tick *testflight* → after
10–30 minutes the build is in App Store Connect → TestFlight → add it to the version
→ Submit for Review.

The TestFlight job has not run yet (it needs the account); expect one round of fixes
on the first run.

## Every later release

Web-only changes reach the apps without a store release (the apps show the live web
app). A new store build is needed only when `android/` or `ios/` change, or for a new
icon/name. Raise `version_name` each time (1.0.1, 1.1.0, …).

## Next: push notifications

Planned to strengthen review (Apple 4.2) and replace e-mail-only reminders on phones:
Firebase Cloud Messaging (Android, free) and APNs (iPhone, included in the Apple
membership). Needs a Firebase project and an APNs key; when added, update
PRIVACY_FORMS.md (device push token) and `/privacy`.
