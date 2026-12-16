# Centralized donation release — production approval package

This release preserves existing live once/monthly Stripe cards and approved page designs. It adds gated native Stripe ACH, hosted wallets and PayPal Orders/Subscriptions using the existing ygvoice-contact Worker and CONTACT_LIMITS. No production database, additional Worker, financial dashboard or replacement credential is introduced.

## Exact release scope

Production Worker files: index.mjs, centralized-stripe-production.mjs, centralized-paypal-production.mjs, stripe-bank-state.mjs, paypal-subscriptions-native.mjs and project-paypal.mjs. Website files: donate.html (script hash only), donation-checkout.js, donation-thank-you.html (script hash only), donation-thank-you.js. Existing CSS, photographs, page body markup, header, sidebar and footer remain unchanged. Production-focused regression tests accompany the release. Sandbox code, test migrations and abandoned isolated-Worker drafts are excluded.

- Existing card fingerprints and webhook proof identity are preserved.
- ACH uses Stripe-hosted mandates, canonical bank Charge/PaymentIntent verification, pending/action/failure states, signed async reconciliation and stable initial monthly invoice identity.
- Hosted Apple Pay/Google Pay use the existing Stripe card-subscription lifecycle. Link remains excluded.
- PayPal reuses existing encrypted app credentials. Native Orders/Subscriptions retain purpose/project attribution, custom USD amounts and idempotency. Canonical subscription reads, integer-cent comparisons and signature-required confirmations mirror the verified sandbox fixes.
- Proof is persisted before a replay receipt, allowing safe webhook retries after a storage interruption.
- Preflight can read optional provider configuration while activation flags remain OFF. Configuration readiness does not activate a payment method. A monthly first payment plus a scheduled billing date is not an observed renewal.

## Evidence and current live findings

The historical evidence and latest owner-supplied PayPal success are consolidated in /workspace/work/payment-production-readiness-final.md. Cards have passed initial/renewal, 3DS, decline, refund and dispute cases. Once-only wallet and ACH evidence is preserved. Monthly PayPal reports monthlyVerified=true, initialPaymentVerified=true, renewalScheduled=true, errors=[]; a future calendar renewal remains separate.

Current public live preflight confirms acct_1UPjs09zTn6gsqhi, one-time/monthly cards, the existing signed proof and actual live Stripe event, with no verification errors. Existing live PayPal OAuth status reports available=true. Neither proves native live PayPal subscription/webhook configuration, ACH capability or wallet activation. The deployed card-v4 report lacks those fields.

The authenticated Mac retains the private reports and sandbox token. The final read-only audit is on the diagnostic branch: `node scripts/audit-production-donations.mjs --final`. It reviews existing monthly wallet/ACH invoice records and PayPal signed payments, records scheduled versus actual renewals, hashes input reports and reads current production version/binding metadata. It makes no payment, capture, refund, renewal advance, webhook configuration or deployment call. It preserves all inputs and writes a new timestamped report.

## Approval gates and activation order

1. Review the single read-only Mac audit. Missing renewal or settlement evidence is not automatically a failed test; inspect existing records without repeating payments. Do not mark processing ACH settled or a scheduled PayPal renewal observed.
2. Approve this exact release before deployment. Capture the current active Worker version and current main commit from the audit as rollback targets; do not use a stale historical version. Keep all existing credentials, variables and successful proof. Wrangler keep_vars remains enabled.
3. Deploy reviewed code with new methods still disabled and existing cards still enabled. Read the expanded preflight to verify live wallet/bank configuration and PayPal merchant/app association, native subscription access and the existing signed webhook destination. Only necessary missing configuration may be changed with approval; do not create duplicate destinations.
4. Activate only explicitly approved frequencies/methods after their evidence/configuration gates pass. Do not disable monthly cards. Monitor genuine first live deliveries for newly activated methods; do not create real donations merely for an audit.

Switches: retain CENTRALIZED_STRIPE_LIVE_ENABLED. New gates are CENTRALIZED_STRIPE_WALLETS_ENABLED, CENTRALIZED_STRIPE_ACH_LIVE_ENABLED, CENTRALIZED_STRIPE_ACH_MONTHLY_ENABLED, CENTRALIZED_PAYPAL_LIVE_ENABLED and CENTRALIZED_PAYPAL_MONTHLY_ENABLED. PayPal requires the correct existing app/merchant pin CENTRALIZED_PAYPAL_MERCHANT_ID and PAYPAL_CENTRALIZED_WEBHOOK_ID. Their presence alone does not establish validity. No switch is changed by this release preparation.

If rollback is required, preserve transaction/DO records and restore only the approved code revision or disable the newly activated method flags; never delete payment evidence or reset the existing working card integration. A rollback deployment must retain runtime variables and secrets.

Production deployment and activation remain unapproved. This document is a review package, not authorization to publish or enable payments.

## Validation of this production-only candidate

The clean branch based on main passed 263 local regression tests. The actual Cloudflare workerd routing/legacy compatibility check passed using intercepted provider fixtures. Worker --dry-run bundling succeeded and the secret scan reported no findings. These are code/release checks, not repeated financial transactions. The Donate and thank-you page body markup remains byte-identical to main, and no CSS files changed. Production readiness evidence for unavailable private reports remains explicitly unverified until the single authenticated read-only audit is supplied.
