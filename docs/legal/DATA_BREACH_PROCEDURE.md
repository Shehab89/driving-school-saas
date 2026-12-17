# Data breach procedure (datalekprocedure)

> DRAFT for review. Based on GDPR art. 33–34 and the Autoriteit Persoonsgegevens (AP) guidance
> on reporting data breaches (<https://autoriteitpersoonsgegevens.nl/themas/beveiliging/datalekken>).
> DriveDesk is the **processor**; each driving school is the **controller** and decides whether to
> report to the AP and to the people involved. Our promise in the processing agreement (art. 8):
> tell the school **within 24 hours** of discovering a breach.

## What counts as a breach

Any security incident in which personal data is lost, seen or changed by someone who should not,
or becomes unavailable. Examples for DriveDesk:
- a student or school sees another student's or school's data (isolation bug);
- a leaked database password, API key or backup file;
- an e-mail with lesson or invoice details sent to the wrong person in bulk;
- a lost laptop or phone with a signed-in admin session or an export ZIP;
- the database deleted or corrupted without a working backup (loss of availability).

## Who

- **Decides and coordinates:** the DriveDesk owner (Shehab) — contact on `PRIVACY_EMAIL`.
- **Backup person:** [name / phone], in case the owner cannot be reached for 12 hours.

## Steps

| When | What |
|---|---|
| 0–1 h | **Contain.** Stop the leak: rotate the leaked secret (`SESSION_SECRET` signs everyone out, database password, Resend/Stripe keys), set the affected school to *suspended* on /platform, or take the app offline in Railway if the leak is ongoing. Do not delete evidence (logs, audit log). |
| 0–4 h | **Find out.** What happened, since when, which schools, which kinds of data, how many people. Useful sources: Railway logs, the `audit_logs` table (per school), `notifications` (sent e-mails), Resend logs. Write it down in the register (below) as you go. |
| within 24 h | **Tell each affected school** by e-mail to the owner (and by phone if possible), using the template below. Also when not everything is known yet: send what you know, and follow up. |
| within 72 h of the school knowing | The **school** reports to the AP if the breach is likely to be a risk for people (<https://autoriteitpersoonsgegevens.nl/> → "Datalek melden"). Help the school with the facts. If the risk is high (e.g. passwords, addresses of minors, data that could be used for fraud), the school also tells the people involved; we can send that e-mail for the school from the app. |
| after | **Fix and learn.** Fix the cause, add a test that would have caught it, and note in the register what changed. |

Breaches about DriveDesk's **own** data (school owners' accounts, our billing) we report to the AP ourselves, within 72 hours.

## Template e-mail to the school (NL)

> Onderwerp: Melding beveiligingsincident DriveDesk – [datum]
>
> Beste [naam],
>
> Op [datum/tijd] hebben we ontdekt dat [korte beschrijving]. Het gaat om gegevens van [aantal]
> [leerlingen/medewerkers] van uw rijschool: [soorten gegevens]. Het incident liep van [begin] tot
> [einde / nog bezig]. We hebben [maatregelen] genomen.
>
> U bent verwerkingsverantwoordelijke en beslist of u dit meldt bij de Autoriteit Persoonsgegevens
> (binnen 72 uur) en aan de betrokkenen. Wij helpen u daarbij met alle informatie die u nodig heeft.
> Ons advies: [wel/niet melden, omdat ...].
>
> Vragen? Bel [telefoon] of mail [e-mail].
>
> Met vriendelijke groet, [naam], DriveDesk

## Register (keep every incident, also the ones not reported)

Keep this as a spreadsheet or in this file. One row per incident:

| # | Discovered (date/time) | What happened | Schools | Kinds of data | People (approx.) | Contained (date/time) | Schools told (date/time) | Reported to AP by school? | Consequences | Measures taken |
|---|---|---|---|---|---|---|---|---|---|---|
| | | | | | | | | | | |
