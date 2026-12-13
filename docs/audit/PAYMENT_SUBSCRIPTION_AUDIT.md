# Payment and subscription audit

There are two different money flows. They are in very different states.

| Flow | Who pays whom | State |
|---|---|---|
| **A. Lesson payments** | student → driving school | Implemented: manual (cash, PIN, bank transfer) + online through Stripe Checkout on the school's own Stripe Connect account |
| **B. SaaS subscription** | driving school → you (DriveDesk) | **Not automated.** Plans and prices exist in the database (Solo €30, Team €64, School €114 per month excl. BTW); the platform admin sets a school's plan and status by hand. No automatic charging, no invoices to schools, no dunning, trial end not enforced |

No Stripe keys exist, so **every real Stripe test is BLOCKED** (no sandbox account). No charge was created.

## A. Lesson payments

| Check | Status | Evidence |
|---|---|---|
| Manual payment recording (cash/PIN/bank), method stored, receipt + invoice | Pass | `payment-methods.test.ts`, `staff.spec.ts` |
| Payment request after lesson / at booking / packages (credits) | Pass | `billing-models.test.ts` |
| Pay link `/pay/<token>`: 48-hex random token, status read only from the database | Pass (review) + `payments.test.ts` |
| Checkout amount from the database, never from the browser | Pass (review) | `checkout.ts` |
| Webhook signature (Stripe `constructEvent` on raw body) | Pass | `stripe-webhook.test.ts` (unit) |
| Webhook idempotency / duplicates | Pass | `UNIQUE (provider, event_id)`; "a verified webhook marks the payment paid exactly once" (`payments.test.ts`) |
| Amount/currency mismatch refused and audited | Pass | `billing.ts applyProviderEvent`; `payments.test.ts` |
| Failed payment → status failed, student told, link still works | Reviewed only | `billing.ts` (no dedicated test; covered when Stripe test mode is available) |
| Refunds (owner only), card refund waits for webhook, disputes won/lost | Pass | `billing-models.test.ts`, `stripe-webhook.test.ts`; partial refunds via Stripe are ignored by design (handled manually) |
| Student cannot mark own payment as paid / change price | Pass | permissions; MT-2; `pricing.test.ts`; F-02 closes the lesson-length loophole |
| Financial data hidden from students (other than own) and instructors | Pass | MT-2, MT-3 |
| VAT (BTW 21% / exempt note), invoice numbering per school, Dutch PDF | Pass | `vat.test.ts`, `invoices.test.ts`, `invoice-pdf.test.ts` |
| iDEAL / card checkout end to end with Stripe test mode | **Blocked** | needs a Stripe test account + `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` and Connect enabled |

Note on VAT: driving lessons for a car licence (rijopleiding B) are usually **subject to 21% BTW** in the Netherlands, but some schools use the small-business scheme (KOR). The app supports both (rate per school, exemption note). The school's accountant decides (*not a software question*).

## B. Subscription billing (you charging schools)

What exists: `plans` table, `school_subscriptions` (status `trialing/active/past_due/cancelled`, `trial_ends_at` 30 days), plan limits enforced when adding instructors/students (`plan-limits.ts`), platform page to change plan/status. Since this audit, setting a school to `suspended` cuts off its users immediately (F-01).

What is missing (F-08):
1. Automatic monthly charge (SEPA direct debit / iDEAL) and invoices from you to the school.
2. Trial expiry: nothing happens after 30 days.
3. Upgrade/downgrade proration, cancellation, renewal reminders, dunning on failed payments.
4. Your own invoices to schools must carry your KvK and BTW number.

**Recommendation for the first 1–5 schools:** do not build this yet. Send a monthly invoice from your bookkeeping tool (e.g. Moneybird or e-Boekhouden) for €30 + 21% BTW = **€36.30**, collect by SEPA transfer or direct debit, and use the platform page to suspend a school that does not pay. Build automated billing with **Stripe Billing** (subscriptions + SEPA Direct Debit + customer portal + webhooks `invoice.paid`, `invoice.payment_failed`, `customer.subscription.updated/deleted` mapped to `school_subscriptions`) when you reach about 10 schools. Expected effort: 3–5 days including tests.

## Before switching on online lesson payments (first school starts with cash/PIN/bank)

1. Stripe platform account (your company), Connect enabled, **test mode first**.
2. Set `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`; create a webhook endpoint `https://<domain>/api/webhooks/stripe` for **events on connected accounts** (checkout.session.completed, checkout.session.async_payment_succeeded/failed, charge.refunded, charge.dispute.created/closed).
3. The school connects its own Stripe account in Payment settings.
4. Run one iDEAL test payment, one failed payment, one refund, and re-send the same webhook from the Stripe dashboard to see it is ignored the second time.
5. Then switch to live keys.
