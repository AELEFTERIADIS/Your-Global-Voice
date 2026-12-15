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

## Investigate only the two original card exceptions

Run `node scripts/inspect-existing-card-scenarios.mjs` on the authenticated operator Mac. It requires the original run and both original transaction IDs. It reads authoritative Stripe Session, PaymentIntent and Charge objects under the pinned REST version. The report includes only sanitized status, received amount, card last four digits, wallet type, 3DS result and decline code. Successful payments, the original run file and original Sessions are never replaced.

If the existing endpoint lacks diagnostics version 1, the command preserves the current test Worker version, uploads this code-only update to that same Worker using a temporary configuration with no vars section and `--keep-vars`, then verifies the binding inventory stayed identical. There are no migrations, resource creation, credential changes, checkout creation or website deployment. Re-running on an already updated Worker skips the deployment.

The diagnostic cannot turn a settled payment into a declined payment or assume 3DS happened. Any required fresh failed-scenario test must retain a link to the original anomaly and be restricted to the failed scenario; do not replay the successful purpose, custom amount, subscription, refund or dispute matrix.

## Final production verification gates

Before requesting live activation approval, verify all of the following against the intended live receiving account and the exact reviewed release:

- Real account identity and USD/card capabilities; production secrets and webhook signing secret stored only in the existing backend environment, isolated from sandbox credentials. No live credentials belong in HTML, JavaScript or Git.
- Native hosted Checkout validates server-side designation/project, amount and monthly frequency, retains idempotent retry behavior, and carries matching metadata into payments/subscriptions. No custom subscription scheduler or financial-management interface is required.
- Signed production webhook delivery, replay deduplication and exact ledger attribution; successful browser redirects are never payment confirmation. Production and sandbox records must not be mixed.
- Public checkout gateway authenticates/validates browser origins and allowed methods, rate-limits requests, prevents arbitrary provider redirects and never exposes the operator admin token. The current loopback gateway is a sandbox review tool, not this production gateway.
- Unverified ACH/PayPal and wallet methods stay unavailable both in website controls and provider-hosted Checkout; restricting the website radio buttons alone is insufficient.
- Resolve the two failed card scenarios using provider evidence, retain the successful refund/dispute evidence, check the approved forms on desktop/tablet/mobile, and verify cancellation/return behavior without treating it as settlement.
- Preserve the reviewed rollback release and temporary checkout notice. Obtain explicit final activation approval before exposing live Checkout. Any real charge-based production smoke test needs explicit authorization; do not create an unsolicited live donation.

These are verification requirements, not a statement that live activation is ready or that production checks have passed.

## Confirmed Link interference and two-scenario retry

The operator's diagnostics showed both original exception cases settled through Link with card ending 4242. Neither was the intended direct-card scenario. Preserve both original payments as invalid scenario tests; they are not evidence that Stripe bypassed 3DS or accepted the declining test card.

`node scripts/retry-failed-card-scenarios.mjs` checks the two originals first and permits one saved retry for each confirmed Link/4242 anomaly. It never replays successful purposes, project/custom-amount, monthly/renewal, refund or dispute tests. Retry UUIDs and original transaction links are persisted separately in `card-scenario-retries.json`; the original run remains untouched. Re-running resumes those same requests and skips verified retries. It makes no deployments, migrations or provider configuration changes.

The browser helper now uses an ephemeral browser and a separate clean context for each Checkout, a unique test email, and no saved Link profile. It checks the intended card field immediately before submission and unchecks optional save/remember controls where identifiable. It does not bypass provider challenges. Success requires authoritative direct-card evidence: card 3220 authenticated with signed attributed settlement, or card 0002 declined with zero received funds. Wallet payments, mismatched cards, exemptions and browser-only observations cannot pass. Any newly settled invalid retry stops rather than creating another replacement automatically.

Share only `card-scenario-retries-report.json`, not the private attempt file or Session URLs. The supplementary report resolves only these two failed scenarios; retain it alongside the original successful run. Live activation and the production gates above remain pending.

## Production audit after resolved sandbox card exceptions

The operator's supplemental report confirmed the two isolated retries: direct card ending 3220 authenticated and settled with one signed event; direct card ending 0002 declined with zero received funds. Preserve these alongside the original successful purpose/project/custom-amount, monthly renewal, refund and dispute evidence. Do not repeat that payment matrix for production readiness.

`node scripts/audit-production-donations.mjs` performs only read-only metadata/status checks. It reads the active `ygvoice-contact` version, lists binding names/types and existing D1 identities, and requests the public Donate page and legacy project checkout status. It never reads or prints secret values, creates Checkout Sessions, charges cards, deploys, migrates, or changes configuration. Run it in the already authenticated operator environment; share only `~/.ygvoice-production-verification/read-only-audit.json`.

Verified source-level blockers at this review: `worker/index.mjs` has the legacy project Stripe route but no centralized production donation route; the centralized adapter requires sandbox credentials/test mode; the frontend requires a sandbox API response. The existing production Wrangler source has no D1 binding. These are repository findings, not claims about uninspected deployed code. A live key swap is not an activation procedure. Determine existing production bindings/ledger availability before preparing the smallest reviewed extension to the same service. No new resources are authorized by the audit. Production approval must wait for verified implementation and receiving-account/webhook/method restrictions.
