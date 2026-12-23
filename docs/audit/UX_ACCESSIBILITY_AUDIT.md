# UX and accessibility audit

Method: production build, Chromium. 28 screens for 4 personas, desktop (1366×800) for the owner and phones (Pixel 7, iPhone 13) for instructor and students, in English, Dutch and Arabic (right-to-left). Each screen: HTTP status, load time, horizontal overflow, screenshot, and an automated **axe-core 4** check against WCAG 2.1 A/AA (with "reduce motion" on, so fade-in animations don't produce false contrast errors). The 55 browser tests also walk every screen of the student, instructor and solo apps on a phone in Arabic and Dutch (`tour.spec.ts`, `mobile.spec.ts`).

## 1. Personas

| Persona | Tasks checked | Result |
|---|---|---|
| School owner (desktop) | dashboard, calendar, add student, plan lesson, payments, bookkeeping, settings, cars, instructors, team | All work (browser tests `staff.spec.ts`, `business.spec.ts`). Dashboard shows "needs your attention", today's lessons, money owed; clear for a non-technical owner. Owner without staff gets the simpler solo app automatically |
| Office admin | students, schedule, payments; cannot open settings/team/billing | Works; owner-only pages refused (MT-10) |
| Instructor (phone) | today timeline, next lesson card with meeting point and "Call", calendar, students, feedback, availability | Works; large touch targets; feedback queue visible |
| Student (phone, NL/AR) | next lesson ticket, reschedule within 24 h rule, book, add to calendar, payments, feedback, profile, data download | Works in NL and AR (RTL) |

Load times on the local server (single user): 41–256 ms per page. No screen scrolls sideways on a phone.

## 2. Accessibility (axe-core, WCAG 2.1 AA)

| Rule | Before | After fixes | Fix |
|---|---|---|---|
| color-contrast (grey "muted" text 4.46:1 on grey, wordmark at 50 % opacity) | 70 elements | 3 | `--muted` #6b6f76 → #5f636a; wordmark uses the muted colour instead of opacity |
| aria-allowed-attr (`aria-pressed` on links in the calendar week strip and bookkeeping chips) | 12 | 0 | `aria-current` instead |
| aria-required-children (calendar view switch marked `tablist` without tabs) | 2 | 0 | `role="group"` with a label |
| aria-hidden-focus (focusable exam flag hidden from screen readers) | 2 | 0 | `role="img"` + label |
| scrollable-region-focusable (badge row) | 2 | 0 | row is keyboard-focusable |
| link-in-text-block (links only distinguished by colour) | 17 | 17 | open (R-17): underline links inside text |
| **Total** | **105** | **20** | |

Keyboard: actions are real links, buttons and forms (code review); the command palette and date picker were not tested with a keyboard only. `prefers-reduced-motion` is respected (CSS rule).

## 3. Usability findings

| ID | Severity | Finding | Recommendation |
|---|---|---|---|
| U-1 | Low | The portal shows a **WhatsApp** menu item and "asked for a person on WhatsApp" items although WhatsApp is not offered | hide WhatsApp navigation when the school has no WhatsApp number connected (R-18) |
| U-2 | Low | Lesson type names are shown as the school typed them (e.g. "Driving lesson" inside the Dutch student app) | the demo school was set up in English; check the lesson type names of the first (Dutch) school in Settings › Lesson types |
| U-3 | Low | The 403 page is plain English for a Dutch user in some cases (e.g. instructor opening the solo-only "Money" page) | translate the error pages |
| U-4 | Info | Dates and money are formatted per language (`zaterdag 19 december`, `€ 55,00`), times in the school's time zone | ok |
| U-5 | Info | No in-app help/onboarding checklist beyond empty states | a one-page "first day" guide for the pilot school (COMMERCIAL report) |

Remaining risk: automated tools find roughly a third of accessibility problems; no screen-reader session (NVDA/VoiceOver) was done.
