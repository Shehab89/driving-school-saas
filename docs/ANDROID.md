# Drivolt Android apps

Three Android apps, built from one small project in `android/`:

| App | Package | Opens |
|---|---|---|
| Drivolt (store app) | `com.drivolt.app` | `/` (server picks the role's home) |
| Drivolt Student | `com.drivolt.student` | `/student` |
| Drivolt Instructor | `com.drivolt.instructor` | `/instructor` |
| Drivolt School | `com.drivolt.school` | `/admin` |

Each app is a full-screen view of the Drivolt web app on the school's server
(a WebView shell, no app logic of its own), so every feature and fix in the web
app reaches the Android apps without a new release. Test builds get `.test` added
to the package name, so they install next to a Play Store version.

## Server address

The apps don't contain a fixed server. In order:

1. Build setting `serverUrl` (`-PserverUrl=https://...`, or the `DRIVEDESK_SERVER_URL`
   repository variable / "server_url" input of the GitHub workflow).
2. If the build has none, the app asks for the address on first start and remembers it.
3. The "No connection" screen has a "Change address" button.

`http://` is allowed so a test phone can open a development server on the local
network (e.g. `http://192.168.1.20:3000`). The live server must use `https://`.

## What the shell handles

- Sign-in cookie kept between app starts.
- File inputs (student import from Excel/CSV) open Android's file picker.
- Downloads (invoice PDF, bookkeeping ZIP, `.ics`) go to the phone's Downloads, with the sign-in cookie.
- Links to other sites (Google Maps route, CBR, Stripe dashboard, `tel:`, `mailto:`) open in the phone's own apps.
- Back button goes back in the app; a "No connection" screen with Try again.
- The user agent ends with `DrivoltAndroid/<version>` so the server can recognise the apps.
- Texts in English, Dutch and Arabic (follows the phone's language).

Not supported inside the shell: web push notifications (Android WebView has none).
Reminders and invoices go by e-mail, which is unaffected.

## Building

GitHub Actions (`.github/workflows/android.yml`) builds the three test APKs on
every push that touches `android/`, and on demand ("Run workflow", optionally with
a server address). Download them from the run's **Artifacts** section.

Locally (Android Studio or SDK installed): `cd android && ./gradlew assembleDebug -PserverUrl=https://...`.
APKs land in `android/app/build/outputs/apk/<app>/debug/`.

Launcher icons are generated from the brand mark: `npm run app:icons`
(set `CHROMIUM_PATH` if Playwright's own browser isn't installed).

## Publishing on Google Play (later)

Needs the school owner's own Google Play developer account (one-off USD 25) and an
upload key. The release build signs only from environment variables
(`DRIVEDESK_KEYSTORE_FILE`, `DRIVEDESK_KEYSTORE_PASSWORD`, `DRIVEDESK_KEY_ALIAS`,
`DRIVEDESK_KEY_PASSWORD`), never from files in git. Build with
`./gradlew bundleRelease -PserverUrl=https://<live server> -PversionCode=<n>`.
The package names above can't change once an app is published.


Store publishing (one app, Drivolt): see [docs/store/RELEASE.md](store/RELEASE.md).
