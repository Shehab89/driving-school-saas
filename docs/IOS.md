# Drivolt iPhone apps

Same three apps as Android (see `docs/ANDROID.md`), built from `ios/`:

| App | Bundle ID | Opens |
|---|---|---|
| Drivolt (store app) | `com.drivolt.app` | `/` (server picks the role's home) |
| Drivolt Student | `com.drivolt.student` | `/student` |
| Drivolt Instructor | `com.drivolt.instructor` | `/instructor` |
| Drivolt School | `com.drivolt.school` | `/admin` |

A Swift `WKWebView` shell around the web app (no third-party code). The Xcode
project is generated from `ios/project.yml` with XcodeGen, so there is no
hand-edited `.xcodeproj` in git.

## Server address

Build setting `DRIVEDESK_SERVER_URL` (or the `DRIVEDESK_SERVER_URL` repository
variable / "server_url" workflow input). With none, the app asks on first start;
the "No connection" screen has "Change address". http is only allowed for local
network addresses (test builds against a development server).

## What the shell handles

Sign-in kept between starts, file and photo uploads, downloads (invoice PDF,
bookkeeping ZIP, `.ics`) open the share sheet, other sites / `tel:` / `mailto:` /
Maps open outside, swipe back, pull to refresh, web page confirm dialogs, texts in
English, Dutch and Arabic. User agent ends with `DrivoltiOS/<version>`.

## Building and testing

- GitHub Actions (`.github/workflows/ios.yml`) builds all three for the iOS
  Simulator on a macOS runner and starts each one. No Apple account needed.
- On a Mac: `brew install xcodegen && cd ios && xcodegen && open Drivolt.xcodeproj`.

## Without the App Store

The web app is already an installable web app on iPhone: open it in Safari, tap
Share, then "Add to Home Screen". It gets the Drivolt icon and opens full screen.

## Publishing on the App Store (later)

1. Apple Developer Program in the owner's name (USD 99 per year).
2. In App Store Connect create the three apps with the bundle IDs above.
3. Signing for CI: an App Store Connect API key and a distribution certificate as
   GitHub secrets; then a workflow step archives and uploads to TestFlight.
4. Apple review guideline 4.2 (minimum functionality) can reject apps that only
   show a website. Before submitting, add phone-only value, most usefully push
   notifications for lesson reminders, and a privacy policy URL.

Bundle IDs can't change once an app is published.


Store publishing (one app, Drivolt): see [docs/store/RELEASE.md](store/RELEASE.md).
