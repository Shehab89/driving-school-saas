# Review before Google Play and App Store release

Date: 23 December 2026. Branch reviewed: `claude/project-thread-fva5r2` (PR #15, on top of #11–#14). Fixes are on `claude/project-thread-w1rncd`.

## Verdict

**Ready for store submission once the items in section 4 are done; ready for the one-school pilot now.** No high-severity problem was found. One store blocker was found and fixed (account deletion in the app). The rest of what is open needs accounts, money or a lawyer, not code.

## 1. What was tested

| Area | How | Result |
|---|---|---|
| Every feature and screen | Full test suites: 104 unit, 228 integration, 63 browser tests (desktop + phone), including a walk through every screen in Dutch and Arabic | All pass |
| Security | Re-checked the 13 Dec audit: tenant isolation attacks (13), role boundaries, CSP, rate limits, webhooks, `npm audit` | All pass; 1 new dependency warning fixed |
| GDPR | Privacy statement, export, erasure, retention job, school offboarding, store deletion rules | One gap fixed (self-service account deletion) |
| Design / UX | Screenshots of student, instructor, solo-school and portal apps on a phone, NL and AR | Consistent, readable, right-to-left correct; no sideways scroll |

## 2. Fixed in this PR

| ID | Issue | Fix | Test |
|---|---|---|---|
| S-01 | **Store blocker.** Students can create an account in the app (`/join`), but could not delete it there. Apple guideline 5.1.1(v) and Google Play's account-deletion policy require deletion from inside the app and a web page for it. | Profile → **Delete my account** (password + confirmation). Nothing open → erased at once and signed out. Lesson planned or payment open → request recorded, school e-mailed, staff see a banner on the student, and the nightly job erases it as soon as nothing is open. The student can withdraw before that. Public page **`/account-deletion`** (EN/NL/AR) for the store forms. | `tests/integration/account-deletion.test.ts` (5), `tests/e2e/privacy.spec.ts` (2 new) |
| S-02 | (R-07) Bare `/join` listed every school using the service when more than one takes sign-ups. With one public store app, anyone could see the customer list. | Asks for the school ID instead; never lists schools. | `tests/integration/signup.test.ts` |
| S-03 | (R-18) WhatsApp inbox in the portal menu although WhatsApp is switched off. | Menu item shows only when the school set WhatsApp up or has chats. | e2e tour |
| S-04 | `npm audit`: moderate ReDoS in `semver` (via `sharp`). | Updated to 7.8.6; 0 vulnerabilities. | `npm audit --omit=dev` |
| S-05 | A browser test failed on some calendar dates (School B fixture depended on the weekday). | Test now creates its own lesson. | e2e |
| S-06 | Privacy statement did not mention self-service deletion. | Updated in EN/NL/AR, version 23 Dec 2026. | e2e |

## 3. Still open from earlier audits (code)

| ID | Issue | Advice |
|---|---|---|
| R-05 / F-04 | Self sign-up without e-mail check | Keep "online sign-up" off for schools that don't need it; add e-mail verification before selling widely |
| R-09 / F-06 | No two-factor sign-in for owners/platform admin | Before school #2 |
| R-15 / F-07 | 14-day sessions, no idle timeout | Acceptable in a phone app; reconsider for shared office PCs |
| R-20 / F-17 | Sign-up reveals that an e-mail is registered | Low; sign-up is rate-limited |
| R-21 | Lesson-type names are one language (the school types them) | Low |

## 4. Needs Shehab (money, accounts, lawyer) before store submission

1. **Server online** with `PRIVACY_EMAIL`, `OPERATOR_NAME`, `OPERATOR_KVK`, `OPERATOR_ADDRESS` set; the privacy and account-deletion pages show placeholders until then. Stores reject apps whose privacy URL doesn't work.
2. **Daily off-site backups** + one restore test (promised as "≤ 30 days" in the privacy text).
3. **Lawyer check** of the privacy statement and the processing agreement (DPA); accept the Railway and Resend DPAs (EU region).
4. **Store accounts**: Google Play ($25 once) and Apple Developer ($99/year), KvK/D-U-N-S for an organisation account.
5. **Domain** for the final name (Drivolt) and the e-mail sender.
6. A **demo account** for the store reviewers (student + instructor) on the live server.
