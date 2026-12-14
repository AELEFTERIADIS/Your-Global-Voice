# One centralized donation backend — existing infrastructure only

## Current boundary

This extends `ygvoice-donations-test` and its EXISTING D1 database
`32afbb53-9d54-45be-9a70-64c7d5832a9d`. It does not use the redundant
`ygvoice-stripe-checkout-test` Worker/database, change the contact Worker, connect
public website checkout, or change any approved visual design. No live keys work
with the new adapter. Stripe Sessions require STRIPE_CENTRALIZED_TEST_ENABLED=true;
the committed value remains false. All non-webhook endpoints require the existing
admin token. The token must NEVER be put in browser code.

The same purpose/project/amount/frequency/method contract serves every screen size.
`scripts/centralized-donation-intent.mjs` converts decimal USD without binary rounding.
Public browser wiring/abuse protection and live deployment remain a later release
gate; existing website checkout stays disabled while provider testing proceeds.

## Mandatory key incident action — before more remote payment tests

The organization reports an exposed sandbox key. Prior successful authentication
means it worked, not that it is safe. In the intended Stripe SANDBOX:
1. Revoke the exposed test key (do not merely create another key while leaving it active).
2. Create a replacement sandbox secret and store it ONLY in encrypted
   TEST_STRIPE_SECRET_KEY on the EXISTING ygvoice-donations-test Worker.
3. Independently verify the intended sandbox account ID. The organization independently confirmed the intended ID as
   acct_1UPjs98UB0tJCYmG. The replacement credential must still return that ID.
4. Do not restore/reuse a rollback version containing the exposed secret. Do not
   modify live Stripe keys, PayPal credentials or the production contact Worker.

No provider payment testing is performed by the implementation in this environment.
No secret values were supplied to this session, requested or stored in source.
If a key was exposed in another file/history/service, remove that exposure and
review Stripe request logs; do not paste the key here for identification.

## Read-only replacement-key verification before upgrading

After updating this development branch in the existing authenticated Mac checkout:

```bash
node scripts/check-existing-donation-readiness.mjs --expect-stripe-account acct_1UPjs98UB0tJCYmG
```

Proceed only if the sanitized output includes `credentialVerification.verified=true`.
A valid key for the previously reported acct_1UPjs09zTn6gsqhi account is rejected.
This command calls only the existing readiness route: no deployment, migration,
Checkout Session or payment is created. The replacement remains unverified until
this remote check succeeds. An old deployed expectedAccountMatched field is not
trusted: the operator independently checks the actual returned account ID.

## Upgrade from an authenticated Mac, only after the above

Use Node 24, the existing Cloudflare login and owner-only ~/.ygvoice-donation-test-token.
Use development branch feature/centralized-stripe-sandbox in a separate worktree:

```bash
git fetch origin feature/centralized-stripe-sandbox
git worktree add ../ygvoice-stripe-sandbox origin/feature/centralized-stripe-sandbox
cd ../ygvoice-stripe-sandbox
node scripts/upgrade-existing-stripe-sandbox.mjs --account-confirmed acct_1UPjs98UB0tJCYmG --exposed-key-revoked-and-replaced
```

Do NOT supply those confirmation flags until both actions are actually complete.
The script records the current POST-ROTATION rollback version and private metadata,
verifies readiness/account identity, checks exact baseline SQL constraints and
permanent designation relationships, exports the existing test database locally,
and applies only migration 0003 via a private single-file migration directory.
It never replays migration 0001 or creates another Worker/database. Wrangler applies
the one migration transactionally. A partial/different existing schema stops the
upgrade; it does not drop/rebuild tables. Private backups are under
~/.ygvoice-readiness-backups/central-stripe-<timestamp>/; never share/export these
logs, token files or the database dump into chat/public GitHub.

The additive migration retains `donations` as the canonical gift ledger:
- Operations is another general-purpose designation with its own stable ID, not
  another cause or an alias of overall mission. Existing IDs/parents are unchanged.
- Checkout options, subscription/invoice relationships and settlement/refund/dispute
  evidence are separate normalized tables referencing the SAME gift records.
- The first subscription invoice uses the initial pending gift; each renewal creates
  a deterministic, separately attributed gift in `donations`. No second gift ledger.
- Attribution/options/payment relationships are immutable; receipt/event IDs unique.

After migration the same existing test Worker is deployed, preserving other secrets
and with STRIPE_CENTRALIZED_TEST_ENABLED=false. No payment Session is created by the
upgrade. If it fails, retain the printed rollback path and error; never rerun initial
migrations, drop tables or blindly roll back credentials. Code rollback retains
additive tables and all gift/event rows; use only the saved post-rotation version.

## Sandbox webhook setup (only after disabled upgrade succeeds)

In the SAME Stripe sandbox, Workbench → Webhooks / Event destinations → create a
webhook for YOUR account (not connected accounts). URL:

https://ygvoice-donations-test.andyelft.workers.dev/test/stripe/webhook

Use the offered **2026-09-30.endive** version for a v1 snapshot webhook destination
(not a thin/v2 notification destination). The Worker accepts signed snapshots for
that exact version and the original 2024-06-20 version. It reads only the stable
event envelope and object ID, then retrieves the actual Session, invoice, subscription,
PaymentIntent and Charge using an explicit Stripe-Version: 2024-06-20 REST header.
It does NOT read version-dependent invoice/payment fields from the webhook snapshot.
REST API and webhook destination versions are deliberately independent; no global
Stripe account API-version change or database migration is required for this fix.
Unknown snapshot versions, live-mode events and wrong account contexts still fail
closed. A direct provider failure under the pinned REST version remains retryable
and must be investigated rather than treating an unverified invoice as paid.

Select only these implemented events:
- checkout.session.completed
- checkout.session.async_payment_succeeded
- checkout.session.async_payment_failed
- checkout.session.expired
- invoice.paid
- invoice.payment_failed
- customer.subscription.updated
- customer.subscription.deleted
- charge.refunded
- charge.dispute.created
- charge.dispute.closed

Store this destination's signing secret as encrypted TEST_STRIPE_WEBHOOK_SECRET on
EXISTING ygvoice-donations-test. Do not use the secret from Stripe CLI forwarding,
a different destination, a different sandbox or live mode. Do not put the webhook
behind an interactive Access login. It is authenticated by Stripe-Signature over
the untouched raw request bytes, with five-minute tolerance and multiple-v1 support.
No admin token/Origin header is required for this route. Invalid signatures return
400; reconciliation/database failures return 503 so Stripe retries. The handler
also verifies the sandbox API key's account against STRIPE_EXPECTED_ACCOUNT_ID.

Once the replacement key, account, schema and webhook secret are verified, set
STRIPE_CENTRALIZED_TEST_ENABLED=true ONLY on this test Worker. This does not enable
the public Donate page or production. The repository deliberately keeps false;
a later code deployment resets to false until testing is intentionally resumed.

## One shared checkout request

Authenticated JSON POST /test/donations:

```json
{"provider":"stripe","designationId":"animal-welfare","amountCents":2500,"frequency":"once","paymentMethod":"card","requestId":"<new UUID, retained for retries>"}
```

Purposes: general-support, human-rights-dignity, humanitarian-assistance,
animal-welfare, environmental-conservation, support-operations.
Use projectId=voices-for-dignity with its human-rights-dignity cause, or send that
project's stable designationId directly. General support uses the selected cause
ID. Unknown projects or conflicting parents are rejected; none are invented.
Frequency is once/monthly; method is card/ach. Amount is integer USD cents,
$1–$10,000 server limit. The mobile form's larger historical input maximum does
not change the server limit; unsupported values are rejected, not silently reduced.
Monthly PayPal is NOT implemented or advertised by this Stripe extension; existing
one-time PayPal Sandbox creation/capture/reconciliation remains intact and gains
the operations designation. Do not pass Stripe monthly fields to the PayPal adapter.

card permits eligible Apple Pay/Google Pay in Stripe-HOSTED Checkout; those are not
separate secret-bearing integrations or extra backend method IDs. Visibility still
requires actual eligible browser/device/wallet tests. ach allows us_bank_account
and Stripe's hosted mandate/verification flow. No bank/card credentials reach YGV.

Sessions and one-time PaymentIntents/subscriptions carry immutable donation ID,
designation/cause/project and frequency metadata. Invoices resolve their stored
subscription; they do not assume metadata is automatically copied onto invoices.
Requests are persisted before provider calls; idempotency conflicts fail. Old
unattached requests older than 23 hours require manual reconciliation to avoid
recreating a payment after Stripe's idempotency retention window.

## Minimal smoke test after configuration

Create a request ONCE, preserving the file/UUID for retries:

```bash
node --input-type=module -e 'import{writeFileSync}from"node:fs";writeFileSync("stripe-smoke.json",JSON.stringify({provider:"stripe",designationId:"animal-welfare",amountCents:2500,frequency:"once",paymentMethod:"card",requestId:crypto.randomUUID()}),{flag:"wx"})'
node scripts/run-centralized-stripe-sandbox.mjs stripe-smoke.json
```

Open the returned Stripe test Checkout URL. Complete it using Stripe test payment
details only (for card smoke tests, 4242 4242 4242 4242, future expiry, test CVC).
Return-page arrival is never payment proof. After webhook delivery:

```bash
node scripts/run-centralized-stripe-sandbox.mjs stripe-smoke.json --report
```

The report reads canonical gifts and signed-event evidence; it does not create
another Session or perform capture. Keep .session.json private and owner-only.
A Stripe Dashboard sample event may return ignored=true because it has no YGV
attribution; that checks transport, not an actual donation ledger entry.

## Verification gates, not yet claimed remotely

Local SQLite + mocked API tests cover all seven designations, both frequencies,
card/ACH, exact amounts, account/secret/mode guards, tampered metadata and signatures,
pending/failure/success transitions, recurring first invoice and renewal deduplication,
refunds, dispute loss/win, transaction rollback/retry, immutable relationships and
unrelated events. Real account capabilities, browser wallet visibility, bank mandate/
verification, ACH delays/returns, real test invoice renewals and webhook delivery
still require the configured sandbox. Use Stripe test clocks for renewals where
supported; do not claim mocked time or test Dashboard toggles prove those flows.

Disputed/returned funds are conservatively excluded from completed gifts until a
verified won/closed outcome; refunds remain recorded against original gross gifts.
Reports label amounts as gross. Do not sum failed/pending rows or treat these as
production accounting exports/receipts. No public receipt/confirmation email is added.

Live checkout remains a SEPARATE release gate: public request abuse protection,
shared approved UI wiring without admin secrets, end-to-end provider acceptance,
production credential separation, monitoring and explicit live enablement approval.
No standalone per-device payment integration is proposed.

## Redundant resources

The extra ygvoice-stripe-checkout-test Worker/database remain unused and are not
referenced by this config or module imports. Delete only after this retained test
system passes remote tests, no routes/service bindings/webhook destinations point
to the extra Worker, and its database is confirmed empty/unneeded (preserve any
required data first). No resource or credential is deleted automatically.
