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

## Minimal extension of the existing LIVE Voices for Dignity foundation

`worker/project-checkout.mjs` remains the existing project endpoint implementation. Its Stripe Session transport is now exported and reused by the new centralized route; legacy amount rules, project attribution, response contract, origin/rate checks and idempotency key remain intact. `worker/index.mjs` delegates only `/api/donations/*` to the added adapter. Existing contact and PayPal routes, Worker identity, namespace and configuration are unchanged.

The new adapter accepts only server-validated Stripe card requests, approved purposes/projects (including operations), exact USD cents and one-time/monthly frequency. It carries matching metadata to Checkout and PaymentIntent/Subscription objects. Stripe remains the system of record and manages recurring charges, refunds and disputes. Existing `CONTACT_LIMITS` objects provide request serialization, immutable retry identity, rate limits and minimal event receipts in a distinct `central-donation:` namespace. No D1 database or other infrastructure is created or repurposed.

Production requests require `CENTRALIZED_STRIPE_LIVE_ENABLED=true`; absent means OFF, independent of the existing legacy `STRIPE_CHECKOUT_ENABLED` flag. Eligibility additionally requires a verified `sk_live_` credential in the existing `STRIPE_SECRET_KEY`, independently confirmed `CENTRALIZED_STRIPE_ACCOUNT_ID`, active card capability/configuration, all three unverified wallets disabled on the default Stripe payment-method configuration, the configured enabled live webhook and a valid signing-secret verification probe. ACH and PayPal are never accepted by the centralized production route. Source publication does not set the activation flag.

`node scripts/stage-centralized-production.mjs` performs a code-only deployment to the existing production Worker from audited baseline `f07d14b1-2335-4aad-8334-00db7a7a1a31`, preserving all current bindings/flags/secrets and a rollback version. It refuses an already-enabled centralized live flag, concurrent changes or changed baseline, and skips deployment if this revision is already staged. No migrations or payments. Static Donate API metadata/CSP is prepared in the existing Pages build; no layout/CSS changes are made. The website is not published by this command.

Essential owner actions after staging, consolidated:

1. Independently confirm the reported LIVE account belongs to Your Global Voice; set the nonsecret `CENTRALIZED_STRIPE_ACCOUNT_ID` on existing `ygvoice-contact`. Reuse `STRIPE_SECRET_KEY` if its live identity/capabilities verify; do not replace a working credential gratuitously.
2. If absent, create ONE live Stripe webhook destination at `https://ygvoice-contact.andyelft.workers.dev/api/donations/stripe/webhook`, using the same 11 event names and accepted API version as the sandbox contract. Store its signing secret as encrypted `STRIPE_WEBHOOK_SECRET` on that same Worker. Do not reuse the sandbox signing secret. A signed test delivery is accepted as signature/configuration proof only and never recorded as a live gift. `actualLiveEventObserved` separately reports a real verified centralized event.
3. Ensure the default live Stripe payment-method configuration enables card and disables Link, Apple Pay and Google Pay for this card-only launch. The preflight reads rather than changes these settings. No new hosted checkout configuration is required if existing settings already satisfy the checks.
4. Re-run the same staging command to read `/api/donations/preflight`; already-staged code/configuration is not recreated. Share only the sanitized report. Explicit final activation approval is required after `readyForActivationApproval=true` and final release review; the source supplies no automatic live-enable step.

Normal status and preflight use existing origin and IP rate boundaries. Signed webhook bodies are size-bounded, timestamp checked and verified before parsing, then authoritative provider objects under the pinned REST version supply attribution/amounts. Test deliveries prove secret alignment without confirming payment. Receipts are deduplicated by event ID and contain no donor/card details. Browser redirects never confirm payment. An explicit live release must merge/publish the reviewed form connection and set the dedicated flag only after approval; staging does neither.

### Production credential diagnostic correction (revision v2)

An all-false v1 preflight with a null account can result from the early standard-key-only format check; it does not prove separate account/configuration failures. Revision v2 recognizes both Stripe standard and restricted live credentials, reports only a nonsecret `credentialKind`, and separates authentication rejection, permission denial and network/provider failures by check. Test keys still cannot enter the live adapter. No key is replaced automatically.

The same staging command can upgrade the recognized disabled v1 revision to v2, retaining every deployed binding, secret and flag and preserving rollback metadata. Already-staged v2 is not redeployed. No completed payment scenarios are repeated.

For live-mode credentials that authenticate, preflight also sends an intentionally invalid Checkout request (`mode=ygv_invalid_permission_probe`, with no line items or URLs). This is a nonfinancial authorization/validation probe: it cannot create a valid Session or charge. Only Stripe's expected mode-validation response passes; permission errors remain blockers. No raw provider error text or credential values enter the report. Preflight is therefore not exclusively GET-only, but performs no valid payment creation or configuration changes.

## Single permanent production procedure (supersedes the individual commands)

Use only `node scripts/complete-production-readiness.mjs` from the reviewed release on the already authenticated owner Mac, with stdin from `/dev/tty`. This procedure stages the existing Worker only when needed, preserves rollback snapshots, checks current state, and completes the remaining phases in the same Terminal session. It does not run sandbox scenarios or repeat successful payment tests. Completed settings are detected remotely and skipped on resume. It never publishes Pages or sets the centralized live flag.

The only owner interaction is conditional: independently confirm an unmatched receiving account; securely supply an intended live key if the existing credential cannot serve live donations; complete only missing native Stripe permissions/card-only settings/webhook destination; and provide the destination's signing secret locally if it still needs encryption or signature alignment. Secret input is hidden. No secret is placed in command arguments, reports or repository files. If a dedicated live key is required, it is stored in optional `CENTRALIZED_STRIPE_SECRET_KEY`; the working legacy `STRIPE_SECRET_KEY` is never overwritten by this procedure. A working existing key is reused without another prompt. The only other permitted secret operation is the new production webhook signing secret, with explicit owner authorization before replacing an existing mismatched value.

No new Worker, database, Durable Object namespace, payment account or checkout platform is created. Existing `ygvoice-contact` and `CONTACT_LIMITS` are the permanent shared production foundation. Provider-hosted Stripe remains responsible for payment processing, subscriptions, refunds and disputes. Future projects add their approved parented identity to `worker/donation-registry.mjs` and the website's project choices; all use the same `/api/donations/checkout` contract, account, credentials and webhook. There is no per-project payment setup or new payment endpoint requirement. Existing legacy project functionality remains available.

The procedure waits for code/secret propagation, distinguishes permissions from transient service failures, encrypts only missing required values through the existing authenticated Wrangler session, and verifies a signed NONFINANCIAL webhook probe. That probe checks the supplied signing secret against the deployed endpoint; it is not an actual Stripe-originated live payment event. `actualLiveEventObserved` remains separately reported. The owner must copy the signing secret from the exact configured destination. No live donation is created to prove readiness.

A ready result includes a locally prepared copy of the actual Pages artifact and a single sanitized `~/.ygvoice-production-verification/final-readiness.json`. A paused or failed phase produces a non-ready report and retains prior successful configuration; the same procedure resumes from the current state. No automated live-enable operation exists. Final release and activation require explicit approval after the report and reviewed artifact are checked. Unverified methods stay blocked by both UI availability and backend/provider gates.

## Confirmed pre-Stripe runtime failure and minimal compatibility fix

The production configuration uses compatibility date `2025-10-01` and `nodejs_compat`, without `fetch_redirect_error`. Workerd rejects `redirect: 'error'` under those settings with `TypeError: Invalid redirect value. Use "follow" or "manual". To use "error", enable the fetch_redirect_error compatibility flag.` This occurs before any outbound HTTP request. The generic preflight catch had mislabeled it `provider_or_network_error`; therefore Stripe had no request to log and no Stripe HTTP status existed for that failure. Changing key permissions could not fix that runtime exception.

Revision v4 changes only the production Stripe fetch redirect policy to `manual`, including the shared legacy Session transport and nonfinancial permission probe. Existing non-2xx checks reject redirects; no credentials are forwarded to their targets. No compatibility date/flag, key, account, namespace or provider configuration change is required. The existing procedure accepts a recognized disabled v3 stage and applies this code correction while preserving all settings and completed evidence.

`scripts/check-production-runtime.mjs` runs the actual bundled Worker and `ContactLimits` Durable Object under the production compatibility settings with all outbound traffic intercepted by a local fixture. It verifies the account/balance/configuration/webhook fetch path, the legacy project route, redirect rejection, origin enforcement and the disabled centralized checkout gate. It is part of CI using the existing pinned Wrangler toolchain; no real credentials, provider requests, deployments or cloud resources are used.

Preflight now includes `stripeRequests`: method, endpoint, HTTP status (null when no response), Stripe request ID, sanitized Stripe error fields or a pre-response Worker/network exception. Error messages redact keys and email addresses. The procedure selects the actual failed request in its stop reason, excluding a successful intentional validation probe. Worker failures before the preflight identify the local phase separately. These fields distinguish an HTTP error from a request that never reached Stripe without another blind configuration change.

## Last isolated verification when live settings already pass

`scripts/probe-production-webhook.mjs` is a standalone local Node utility for only the remaining signing-secret probe. It reads current production prerequisites first, refuses an unconfirmed account or enabled checkout, and skips the secret prompt/POST if the proof already passes. Otherwise it accepts the exact existing LIVE destination signing secret through hidden Terminal input, signs one `livemode:false` body and sends it to the existing deployed webhook. It requires `ignoredTestEvent:true` and `paymentConfirmed:false`, then reads current readiness again. It never changes configuration, invokes Wrangler, stages code, creates provider payment objects or enables checkout. No secret goes into command arguments, files, environment variables or output.

The output reports native signature proof and readiness separately from actual Stripe-originated live event delivery. The latter is not established by this client-generated probe. Root verification must re-read current readiness before requesting final activation approval. No actual live donation is needed for this step.
