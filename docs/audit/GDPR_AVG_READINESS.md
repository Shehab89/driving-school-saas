# GDPR / AVG technical readiness

**This is not legal advice and does not say the product is "GDPR-compliant".** It says what the software technically supports, checked in the code and with tests. Items marked *legal review* need a privacy lawyer or DPO. Sources: GDPR text (Regulation (EU) 2016/679, <https://eur-lex.europa.eu/eli/reg/2016/679/oj>), Autoriteit Persoonsgegevens (<https://autoriteitpersoonsgegevens.nl/>), AP DPIA list (Staatscourant 2019, 64418) and the AP's 2026 draft list of DPIA exemptions for small businesses (consultation closed 10 August 2026; not yet in force as of this audit — [source](https://www.dutchitchannel.nl/news/754459/ap-versoepelt-dpia-plicht-voor-ondernemers)).

Status key: **Verified** (implemented and tested) · **Partial** · **Missing** · **External** (needs configuration or a contract outside the code) · **Legal** (needs legal review) · **Cannot verify**.

## 1. Roles (Art. 4, 24, 28)

- Each driving school = **controller** for its students', instructors' and staff data.
- You (DriveDesk operator) = **processor** for the schools. Art. 28(3) requires a written **data processing agreement (verwerkersovereenkomst)** with each school covering: instructions only, confidentiality, security (Art. 32), sub-processors with prior authorisation, help with data subject requests, breach notice, **deletion or return of all data at the end of the contract**, audits. → **Missing (Legal)**: there is no DPA template yet. Needed before the first school uses real data.
- Sub-processors when used: hosting (Railway; choose the EU region), Resend (e-mail; US company — check its DPA and transfer mechanism), Stripe (payments; also an independent controller), PDOK (Dutch government geocoder: receives typed meeting-point addresses only), later Meta and Anthropic. → **External/Legal**.

## 2. Checklist

| # | Topic | Status | What exists / what is missing |
|---|---|---|---|
| 1 | Personal data collected | Verified | name, e-mail, phone, optional birth date, licence category, availability, meeting points, lessons, progress, feedback, invoices, payments, message log. No special-category data is asked for; free-text notes could contain health info — tell schools not to (*Legal*) |
| 2 | Data minimisation | Partial | fields are mostly needed; birth date optional. Instructor free-text notes are unrestricted |
| 3 | Purpose limitation | Partial | no marketing use; announcements go to the school's own students only |
| 4 | Retention | Verified (code) | nightly job: archived students erased after the school's period (default 24 months), message log 13 months, WhatsApp 24 months, used links 30 days (`privacy.ts`). Active-but-inactive students are never archived automatically |
| 5 | Export (Art. 15/20) | Verified | student self-service JSON download and staff download, logged, 10/hour; tested `privacy.test.ts`, MT-2 shows another student cannot download it |
| 6 | Erasure (Art. 17) | Verified | owner-only anonymisation; invoices keep the billed name (7-year tax duty); refused while lessons/money are open |
| 7 | Account / school deletion at end of contract | Verified (2026-12-17) | owner downloads all data as ZIP (CSV per table + invoice PDFs); platform admin can export a closed school and delete it permanently after typing its ID; deletion record without personal data in `school_deletions`. Procedure: `docs/legal/SCHOOL_OFFBOARDING.md`. Tests: `school-offboarding.test.ts`, `privacy.spec.ts` |
| 8 | Privacy notice | Done, draft text (2026-12-17) | public `/privacy` in EN/NL/AR incl. cookies; linked from sign-in, sign-up (names the school as controller via `?school=`), student profile, account and settings. Operator details from `OPERATOR_*` / `PRIVACY_EMAIL` env vars. *Legal*: lawyer review of the text |
| 9 | Cookie consent | Verified (not needed) | only strictly necessary cookies: session (`dsa_session`) and language. No analytics, no tracking, no third-party scripts or fonts (CSP blocks them). Under the Dutch Telecommunicatiewet functional cookies need no consent; mention them in the privacy notice |
| 10 | Analytics | Verified | none |
| 11 | Third-party integrations | External | see §1 |
| 12 | Processors' DPAs | External/Legal | sign Railway, Resend, Stripe DPAs when accounts are opened |
| 13 | DPA with schools | Draft (Legal) | Dutch template `docs/legal/VERWERKERSOVEREENKOMST.md` (also as .docx in project files); lawyer review before signing |
| 14 | Access logging | Verified | per-school audit log (append-only), data exports logged, support views logged and visible to the school |
| 15 | Encryption | Partial/External | HTTPS (host), WhatsApp tokens encrypted (AES-256-GCM), passwords scrypt. Encryption at rest of the database and backups depends on the host (check Railway volume encryption — *Cannot verify* from code) |
| 16 | Breach response | Draft | `docs/legal/DATA_BREACH_PROCEDURE.md`: 24 h notice to the school, 72 h AP route, NL e-mail template, register. Name a backup person |
| 17 | AI data processing | Not active | WhatsApp/AI off. When switched on: Anthropic (US) receives chat text and lesson data of that student → DPA + transfer basis + mention in privacy notice |
| 18 | External AI providers | Not active | as above |
| 19 | International transfers | External | Resend and Stripe are US companies (EU-US Data Privacy Framework / SCCs — check at sign-up). Choose EU regions where offered |
| 20 | Backup retention and erasure | Partial | erased people remain in backups until they expire; documented. Railway backups must be switched on (see infrastructure plan) |

Rights support summary: access ✔, portability ✔ (JSON), rectification ✔ (profile + staff edit), erasure ✔, restriction ✔ (disable login without erasing), objection to messages ✔ (per-category switches), audit trail ✔.

## 3. Is a DPIA needed?

Not decided by code review; this is the controller's (the school's) and your own call (*Legal*). Facts that matter:
- Data of many young people (students are often 16–18), but **no special-category data**, no profiling with legal effect, no large-scale monitoring, no location tracking (only typed meeting points; no GPS).
- The AP list of processing that always needs a DPIA (Stcrt. 2019, 64418) covers e.g. large-scale location data, profiling, camera surveillance; ordinary customer/student administration of a small business is not on it.
- **When WhatsApp + AI is switched on**, an AI system that talks with minors and books lessons on their behalf is new technology on personal data → do a (light) DPIA before enabling it.

Recommendation: for the pilot, a one-page DPIA screening note (why no full DPIA is needed) kept on file; full DPIA before the AI assistant goes live.

## 4. Required before the pilot school puts in real student data

1. Sign a DPA with the school (template from a lawyer or a Dutch model such as the NL Digital "Data Pro Code" processing agreement — *Legal*).
2. Privacy statement page + link on sign-in/sign-up pages (R-04, small code change once the text exists).
3. Choose the EU region at the host; enable backups; restrict who can read them.
4. Write down the breach procedure (72 h to the AP, Art. 33) and who decides.
