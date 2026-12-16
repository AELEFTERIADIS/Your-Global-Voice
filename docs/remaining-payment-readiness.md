# Remaining payment release — review status

No production deployment or settings change is authorized by this document. The candidate reuses `ygvoice-contact`, `CONTACT_LIMITS`, `ygvoice-donations-test`, its existing D1 database, and existing Stripe/PayPal credentials. No new infrastructure or payment dependencies are added.

## Completed evidence: preserve; do not repeat

- Stripe card purposes (overall mission, four causes, operations), project attribution and custom amounts.
- Monthly card payment and renewal; signed events, unique records and constraints.
- Successful isolated 3DS/decline retries; signed refund and dispute tests. Original incorrectly labelled Link scenarios remain archived separately.
- Apple Pay and Google Pay: operator-confirmed actual wallet verification; successful Google retry saved separately.
- One-time ACH: operator reports successful $10 bank settlement, unique donation and signed async-success. `complete-remaining-sandbox.mjs` validates and archives the existing `ach-isolated-report.json` without making another payment. It requires actual PaymentMethod/Charge types `us_bank_account`, exact received amount, unique record and signed asynchronous success.
- Live card availability and the real $10 General Support card donation/thank-you page were verified previously. Preserve their current live behavior.

The Cloud workspace cannot read the Mac's private evidence files. No private report is represented as independently reviewed here; the finalizer checks those exact files in the authenticated Mac context before starting outstanding PayPal work.

## One consolidated sandbox continuation

`node scripts/complete-remaining-sandbox.mjs` uses the existing owner-only Mac token and Cloudflare authentication. It backs up the active sandbox revision and existing database before the one additive recurring-reference migration. It upgrades only `ygvoice-donations-test`, retains bindings with `--keep-vars`, and extends the same PayPal webhook without replacing existing events. No Stripe CLI, new credentials, Worker or database is required.

Independent missing workflows run concurrently, with each saved ID persisted before provider creation:

- Monthly ACH: reconcile the saved attempt first; replace only a signed-expired, nonpending attempt. Verify the initial and one idempotently requested sandbox renewal invoice against the actual bank PaymentMethod/Charge, exact amount, settlement and signed invoice events. Processing is never success.
- Monthly Apple Pay/Google Pay: verify the actual initial wallet and signed recurring payment records. Preserve successful one-time wallet proof; do not overwrite it. These are missing monthly agreements, not repeated one-time tests.
- PayPal once: reuse prior successful records; approve/capture only missing cases, verify canonical recipient/amount/attribution and native signed capture, then one refund check.
- PayPal monthly: reuse PayPal's native product, amount-specific MONTH plan and Subscriptions API. Require active subscription, actual signed first sale, exact gross amount, unique donation and scheduled next billing date. Actual future calendar renewal is reported separately; it cannot be truthfully observed today. Native PayPal manages billing, retries and cancellation.

Only buyer approvals in the existing authenticated browser are manual. The command opens the necessary hosted sandbox approvals and performs capture, polling, signature/record verification and reporting automatically. Interrupted runs resume saved requests. `--report` never creates/captures/advances payments. It writes `remaining-methods-report.json` beside, not over, the original successful evidence. Incomplete or failed scopes are explicit and never qualify for activation.

## Prepared production code — NOT deployed

- Existing live cards and proof fingerprints remain unchanged. Source adds no credentials or infrastructure; all newly introduced payment-method switches default OFF.
- ACH uses existing Stripe-hosted collection/mandates and PaymentIntent/Charge Read permissions. Canonical bank type, exact amount, refund/dispute state and asynchronous settlement are checked. The thank-you page distinguishes processing, bank action and failure from verified success. Initial monthly invoice identity remains stable across renewals.
- `CENTRALIZED_STRIPE_ACH_LIVE_ENABLED` gates once; `CENTRALIZED_STRIPE_ACH_MONTHLY_ENABLED` additionally gates monthly. Account ACH capability and payment configuration must also pass.
- Apple Pay/Google Pay use existing hosted-wallet opt-in; Link remains OFF. Their recurring payments use Stripe's card subscription lifecycle, not another wallet billing system.
- Centralized PayPal reuses the existing encrypted app credentials, OAuth transport and CONTACT_LIMITS. Orders once and native Subscriptions monthly preserve cause/project/amount attribution and idempotency. Confirmation requires signed canonical payment. Monthly sale history and future schedule are distinct from an observed later renewal.
- PayPal once gate: `CENTRALIZED_PAYPAL_LIVE_ENABLED`; additional monthly gate: `CENTRALIZED_PAYPAL_MONTHLY_ENABLED`. Require the owner-confirmed merchant associated with the existing app (`CENTRALIZED_PAYPAL_MERCHANT_ID`) and same app's `PAYPAL_CENTRALIZED_WEBHOOK_ID` at `https://ygvoice-contact.andyelft.workers.dev/api/donations/paypal/webhook`. Capture events plus native subscription/sale events are required for monthly. The merchant association of a PayPal app cannot be established merely by assigning a variable.
- Approved page body, CSS, photographs, dimensions and successful confirmation design are unchanged. Shared JavaScript connects the existing controls to available provider methods and truthful pending states.

## Essential final approval gates

1. Accept actual missing sandbox evidence from the single authenticated Mac continuation. This Cloud environment has no sandbox admin token or Cloudflare credentials, and its sandbox hostname is not allowed; local fixture passes are not provider transaction evidence.
2. Read-only verify live wallet/bank capabilities and configuration, existing PayPal app merchant association, Subscriptions access and correct live signed webhook destination. Preserve current card flags, credentials and proof. No unnecessary setup repetition.
3. Owner approves the exact release and activation scope. Publish candidate with new methods OFF; confirm existing cards remain available; activate only verified, explicitly approved methods. No production deployment is authorized yet.
4. Real provider delivery for newly enabled live methods can only be confirmed after an actual payment. Do not claim this in advance.

## Current verification

- Local suite: 285 tests passed, including native recurring amount/cadence validation, idempotency, unique signed monthly records, default-OFF gates and signature-required production confirmation.
- Actual Cloudflare workerd runtime routing/legacy compatibility passed with intercepted fixtures; no financial request was made.
- Secret scanner: no findings. The earlier flag was a synthetic PayPal order-token fixture, corrected without changing credentials.
- Public production readiness still reports the official live account, existing signed-webhook proof and once/monthly cards available. No production setting was changed.
