# Shared donation sandbox implementation

The approved desktop, tablet and mobile Donate controls use one shared intent module and the existing `ygvoice-donations-test` Worker/D1 ledger. No production payment activation is included. Public checkout remains restricted; the private review gateway injects its API configuration only when running locally.

## Verification and operation

Run `node scripts/complete-donation-sandbox.mjs` on the already authenticated operator Mac. It uses the existing owner-only `~/.ygvoice-donation-test-token` and checks the existing integration revision without deploying, migrating or configuring providers. An incompatible revision stops safely for review. The expected Stripe sandbox account is `acct_1UPjs98UB0tJCYmG`.

The runner opens the actual Donate page through a loopback-only gateway and resumes persisted card sandbox tests without intentionally duplicating payment requests. PayPal configuration is deferred. Secrets stay server-side. Use `--report` to inspect existing test evidence without creating Sessions or capturing newly approved PayPal orders. Provider authentication, wallet eligibility and bank consent can require the account holder.

Stripe supports sandbox one-time/monthly card and ACH Checkout; eligible Apple Pay/Google Pay use hosted card Checkout. PayPal supports sandbox one-time payments only; monthly PayPal is explicitly unavailable. Signed webhooks, authoritative provider reads, attribution, idempotency, refunds, recurring invoices and pending ACH are checked separately. A redirect or browser submission is never proof of payment.

## Release boundaries

Local regression and browser tests use simulated providers and do not establish real remote payment success. The consolidated runner reports actual remaining sandbox evidence and manual gates. Native iPhone Safari and actual remote payment outcomes remain unverified until performed in the appropriate environment. A public live API gateway, production receiving-account authorization and explicit final activation approval remain release requirements. This implementation must not be represented as accepting live donations.

Production Worker configuration, approved page designs and existing infrastructure are preserved. Old untracked standalone Stripe Worker drafts are excluded from this release. Do not delete redundant cloud resources until their bindings, traffic and data have been independently checked.

## Card-only resume

`node scripts/complete-donation-sandbox.mjs --card-only` requires the existing run `d27fceb5-52fe-4989-b13f-81337c4b75dc`. It does not upgrade/deploy, apply migrations, or configure PayPal webhooks. Successful card Sessions are checked for existing evidence rather than recreated; ACH, wallets and PayPal are excluded from this run and their saved records remain intact. The private gateway advertises/enforces card-only requests. The full multi-method activation report remains separate from the card-only local evidence checklist.

A settled decline case is retained as an anomaly, not a pass, and is not automatically charged again. A settled 3DS case is rechecked for actual authenticated Charge evidence, not assumed authenticated. If those checks remain unresolved, this runner reports blockers rather than silently replacing the Sessions. Unverified hosted-wallet availability still requires explicit verification/restriction before a production card-only release. No live switch is included.

## Simplified hosted-checkout workflow

The default consolidated command now uses the card-only existing run. It never deploys Workers, migrates databases, creates webhook destinations or repeats credential configuration. `--all-methods` is an explicit sandbox verification option for later work, not a production activation setting. The separate existing upgrade/setup utilities remain available for reviewed maintenance.

The private gateway defaults to card-only. Unverified ACH and PayPal are not accepted by that gateway. Native Stripe-hosted wallets require their own verification/restriction before a production release; card-only API selection does not itself hide wallets inside Stripe Checkout.

Use Stripe Dashboard for native subscription management, refunds and disputes, and PayPal's native management for supported PayPal payments. No custom donor billing portal, subscription scheduler or financial accounting system is introduced. The existing D1 records serve attribution, retry safety and signed payment confirmation; test-only renewal/refund endpoints remain test utilities, not production financial-management APIs. Cause/project metadata, exact custom amounts and Stripe monthly Checkout are unchanged.
