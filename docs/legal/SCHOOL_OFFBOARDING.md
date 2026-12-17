# End of contract: returning and deleting a school's data

GDPR art. 28(3)(g) and the processing agreement (art. 10): when a school stops, it gets all its
data back and DriveDesk deletes everything within **30 days**.

## Steps

1. **Before the last day** – ask the owner to download everything: *Settings → Privacy → Download
   all data (ZIP)* (`GET /api/school/export`, owner only, 3 per hour, logged as
   `school.data_exported`). The ZIP holds `LEESMIJ-README.txt`, `data/<table>.csv` for every table of
   the school (Excel-ready, UTF-8), `facturen/*.pdf` (all invoices: the school must keep these 7 years)
   and the logo. Password hashes, link tokens and encrypted API tokens are left out.
2. **Last day** – on `/platform`, set the school to **closed**. Everyone of the school is signed out
   and can no longer sign in. `schools.closed_at` is set (cleared if the school is reopened).
3. **If the owner did not download in time** – on `/platform/schools/<id>` (section *End of contract*)
   download the same ZIP (`GET /api/platform/schools/<id>/export`, only for closed schools, logged).
   Send it by a safe route: a password-protected link (e.g. a shared drive link that expires), with the
   password by phone or SMS — not as a plain e-mail attachment.
4. **Within 30 days of closing** – on the same page type the school ID and a reason without personal
   data (e.g. "Contract ended 31-01-2027, export sent 02-02-2027") and press *Delete all data of this
   school permanently*. In one transaction this removes the school row and, by cascade, every row
   that belongs to the school (students, staff accounts, lessons, invoices, payments, messages, audit
   log …); the code checks afterwards that no table has rows left for that school. A row in
   `school_deletions` (school id, slug, dates, who, reason, row counts — no personal data) remains as
   proof.
5. **Confirm** to the owner by e-mail that the data was deleted on [date], and that copies in backups
   expire within 30 days.
6. **Outside the app** – also delete: the school's Stripe Connect link in our Stripe dashboard (the
   school keeps its own Stripe account), any e-mails with the export or school data in our mailbox,
   and the school's contact from our own administration once our invoices to them are older than
   7 years (our own tax duty).

## Not deleted

- `email_suppressions` (addresses that bounced or complained) is a platform list without school link;
  it prevents sending to dead or complaining addresses and holds only the address.
- Database backups: they expire by themselves (keep backup retention ≤ 30 days on Railway).

Tests: `tests/integration/school-offboarding.test.ts`, `tests/e2e/privacy.spec.ts`.
