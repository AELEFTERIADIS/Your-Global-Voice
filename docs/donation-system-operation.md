# Shared donation sandbox implementation

The approved desktop, tablet and mobile Donate controls use one shared intent module and the existing `ygvoice-donations-test` Worker/D1 ledger. No production payment activation is included. Public checkout remains restricted; the private review gateway injects its API configuration only when running locally.

## Verification and operation

Run `node scripts/complete-donation-sandbox.mjs` on the already authenticated operator Mac. It uses the existing owner-only `~/.ygvoice-donation-test-token`, checks the existing integration revision, and skips deployment/migrations when already current. Otherwise it preserves rollback metadata, exports the existing database, applies only missing additive migrations, and upgrades the existing test Worker. The expected Stripe sandbox account is `acct_1UPjs98UB0tJCYmG`.

The runner reuses/configures the PayPal sandbox webhook, opens the actual Donate page through a loopback-only gateway, and resumes persisted sandbox tests without intentionally duplicating payment requests. Secrets stay server-side. Use `--report` to inspect existing test evidence without creating Sessions or capturing newly approved PayPal orders. Provider authentication, wallet eligibility and bank consent can require the account holder.

Stripe supports sandbox one-time/monthly card and ACH Checkout; eligible Apple Pay/Google Pay use hosted card Checkout. PayPal supports sandbox one-time payments only; monthly PayPal is explicitly unavailable. Signed webhooks, authoritative provider reads, attribution, idempotency, refunds, recurring invoices and pending ACH are checked separately. A redirect or browser submission is never proof of payment.

## Release boundaries

Local regression and browser tests use simulated providers and do not establish real remote payment success. The consolidated runner reports actual remaining sandbox evidence and manual gates. Native iPhone Safari and actual remote payment outcomes remain unverified until performed in the appropriate environment. A public live API gateway, production receiving-account authorization and explicit final activation approval remain release requirements. This implementation must not be represented as accepting live donations.

Production Worker configuration, approved page designs and existing infrastructure are preserved. Old untracked standalone Stripe Worker drafts are excluded from this release. Do not delete redundant cloud resources until their bindings, traffic and data have been independently checked.
