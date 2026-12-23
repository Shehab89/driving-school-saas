# Drivolt store privacy forms

Answers (the same for the student app and the staff app, except where noted) for Google Play's **Data safety** form and Apple's **App Privacy** labels, plus
the other policy questionnaires. They match the privacy statement at `/privacy`
(src/app/privacy/content.ts). If the app starts collecting something new (push tokens,
location, analytics), update this file, `/privacy` and both store forms together.

Facts the answers rest on (checked in the code, Dec 2026):

- The phone app is a shell around the web app; no analytics, no ads, no crash reporter.
  The only SDK is Firebase Cloud Messaging on Android (push only; analytics switched off).
  The phone stores the server address and its push token.
- Push notifications (lesson reminders): the app's push token is sent to the server when
  the user allows notifications; deleted on sign-out or when the push service reports the
  app removed. Delivered by Google FCM (Android) and Apple APNs (iPhone).
- No GPS/location access. Meeting points are addresses typed by the school or student.
- All traffic is HTTPS (store builds refuse plain http).
- Data is processed for the driving school (controller); Drivolt is the processor.
  Sub-processors Railway (hosting, EU), Resend (e-mail), Stripe (only online payments).
  Google and Apple treat these as **service providers**, not "sharing".
- Two cookies only: sign-in session and language.
- Accounts are created by the driving school, not by self sign-up in the app. Users can
  still ask for deletion: in-app and at `/account-deletion` (built in the full-review PR).

## Google Play: Data safety

**Does your app collect or share any of the required user data types?** Yes.
**Is all of the user data collected by your app encrypted in transit?** Yes.
**Do you provide a way for users to request that their data is deleted?** Yes →
URL `https://<live server>/account-deletion`.

Data **shared** with third parties: **none** (service providers excluded, per Google's definition).

Data **collected** (all: *collected*, *not optional* unless noted, *processed ephemerally: No*,
purpose **App functionality** + **Account management** where marked):

| Category | Data type | Why | Optional? |
|---|---|---|---|
| Personal info | Name | Account, lesson planning | Required |
| Personal info | Email address | Sign-in, reminders, invoices (Account management) | Required |
| Personal info | Phone number | School contacts student/instructor | Optional |
| Personal info | Address | Invoice address, lesson meeting points | Optional |
| Personal info | User IDs | Account ID (Account management) | Required |
| Financial info | Purchase history | Lesson payments and invoices | Required |
| Messages | Other in-app messages | Messages from the school to students | Optional |
| App activity | Other user-generated content | Lesson notes, progress per skill, exam results | Required |
| Device or other IDs | Device or other IDs | Push token, only to deliver lesson reminders | Optional (only if notifications are allowed) |
| Files and docs | Files and docs | School logo, student import file (**staff app only**; leave out for the student app) | Optional |

Not collected: location, health, photos/videos (other than the school logo upload above),
audio, contacts, calendar, web browsing, crash logs, diagnostics.
Payment card details are entered on Stripe's own page and never reach Drivolt.

## Apple: App Privacy ("nutrition labels")

**Do you or your third-party partners collect data from this app?** Yes.
**Tracking:** No (nothing is used to track users across other companies' apps or websites).

All types below: **Linked to the user's identity: Yes**, **Used for tracking: No**,
purpose **App Functionality** only.

| Apple category | Data type |
|---|---|
| Contact Info | Name |
| Contact Info | Email Address |
| Contact Info | Phone Number |
| Contact Info | Physical Address |
| Purchases | Purchase History |
| User Content | Other User Content (lesson notes, progress) |
| User Content | Customer Support (messages to the school) |
| Identifiers | User ID |
| Identifiers | Device ID (push token for lesson reminders) |

The app's privacy manifest (`ios/DriveDesk/PrivacyInfo.xcprivacy`) declares the same,
plus the one "required reason" API it uses (UserDefaults, reason CA92.1).

## Other Google Play Console declarations

| Question | Answer |
|---|---|
| App access | **All or some functionality is restricted** → give the reviewer logins (see REVIEW_NOTES.md) |
| Ads | **No**, the app contains no ads |
| Content rating (IARC questionnaire) | Category **Utility, Productivity, Communication or Other**; no violence, sex, drugs, gambling; **users can interact/exchange content: No** (messages only from the own driving school, no public posts); shares location: No; digital purchases: No → expected rating **PEGI 3 / Everyone** |
| Target audience | Student app: **16–17** and **18 and over**; staff app: **18 and over** (Dutch 2toDrive lets students start lessons at 16½). Not designed for children under 13, so the Families policy does not apply |
| News app | No |
| COVID-19 contact tracing | No |
| Data safety | As above |
| Government app | No |
| Financial features | None (no loans, banking, crypto) |
| Health apps | No |
| Advertising ID | **No** (the app does not use it; targetSdk 36 apps must declare this) |

## Other App Store Connect answers

| Question | Answer |
|---|---|
| Age rating (2025 questionnaire) | All "None"; no user-generated content shared publicly; no messaging with strangers; no web browsing to arbitrary sites → **4+** |
| Export compliance (encryption) | Uses only standard HTTPS → **exempt**; already set in Info.plist (`ITSAppUsesNonExemptEncryption = NO`) |
| Content rights | Does not contain third-party content |
| Sign in with Apple | Not required: there is no sign-in with Google/Facebook etc., only the school's own accounts (guideline 4.8) |
| Account deletion | Users can delete their account in the app (guideline 5.1.1(v)) |
| In-app purchase | None. Lesson payments are real-world services (3.1.3(e)); school subscriptions are sold outside the app and the app has no buy buttons for them |
| EU Digital Services Act trader status | **Trader** (selling to businesses): Apple shows the address, phone and e-mail you enter on the App Store in the EU |
