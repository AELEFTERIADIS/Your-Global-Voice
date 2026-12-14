# Existing centralized donation foundation: readiness only

Target only `ygvoice-donations-test`, existing `DONATION_DB` and its current secrets.
Do not deploy `worker/wrangler.toml`, the separately drafted Stripe Worker/config,
any website files, or any database migration for this readiness check.

## Evidence

Organization reports active version `dff3c4c8` (about one month old), test mode true,
existing D1 binding, and encrypted admin/Stripe/PayPal credentials. This is dashboard
confirmation of configuration presence, not authentication or payment evidence.
The schema screenshot mentioned in the message was not accessible in this session.
Current Cloudflare versions, table constraints and key validity remain unverified.

The existing code already implements sandbox Stripe and PayPal creation, persistent
request/provider idempotency, exact cents and designation verification, authenticated
reconciliation, and a D1 ledger. These are reused; none is replaced by this patch.

## Minimal extension now

An admin-authenticated JSON `POST /test/readiness` route performs:
- fixed-name PRAGMA queries for existing ledger column names, no donor rows;
- Stripe GET /v1/balance using the existing test key, requiring livemode=false;
- Stripe GET /v1/account returning only the nonsecret account ID when readable;
- existing PayPal Sandbox OAuth using existing credentials; returned tokens discarded.

No checkout Session, order, payment, subscription or D1 record is created. Production,
frontend files, payment restrictions, current checkout/reconcile handlers, Wrangler
bindings and database migrations are unchanged. No new secrets are required.

Stripe `authenticated` establishes that the CURRENTLY DEPLOYED key was accepted in
sandbox at request time. It does not prove that it is the latest key from your rotation,
that it is the intended sandbox, that it can create Sessions, or that wallets/ACH/
recurring collection work. Match returned accountId to the intended Stripe sandbox.
An absent account ID leaves account identity unverified. A 401 means rejection; 403
means missing permission, not necessarily a revoked key. A restricted test key may
lack Balance read permission; review its scopes instead of blindly rotating it.

## Run on the existing authorized Mac

Use the published development branch `feature/donation-readiness-check`; do not merge
it to main or deploy GitHub Pages. In the existing repository checkout:

```bash
git fetch origin feature/donation-readiness-check
git worktree add ../ygvoice-readiness origin/feature/donation-readiness-check
cd ../ygvoice-readiness
npx --yes wrangler@4.173.1 login
node scripts/prepare-existing-donation-readiness.mjs --deploy
```

Requires Node 24 and existing Cloudflare authorization. Skip login if already signed
into the correct account. If multiple Cloudflare accounts require selection, set
CLOUDFLARE_ACCOUNT_ID to the intended nonsecret account ID, not an API key.

The operator script uses pinned Wrangler 4.173.1. Before deploying, it:
- uses the existing ~/.ygvoice-donation-test-token, or prompts for the EXISTING
  admin token with hidden input and writes it owner-only if the file is absent;
- reads current deployment/version metadata, confirming one 100% version;
- saves the full rollback version, private version metadata and ROLLBACK.txt under
  ~/.ygvoice-readiness-backups/<timestamp>/ (never in the repository);
- validates the expected existing D1 binding and encrypted test-secret names;
- reads/saves current table column inventory and schema SQL, never donor rows;
- refuses unrecognized bindings, schema drift, a changed deployment, or a baseline
  other than the dashboard-confirmed dff3c4c8 prefix;
- updates only ygvoice-donations-test with --keep-vars and no migrations;
- verifies the new version's bindings and runs the safe readiness request.

Cloudflare retains the prior version's code in version history. The saved rollback
reference and metadata are NOT a separate offline copy of that code. This command
cannot compare a remote bundled source artifact to all local source modules; it
updates the existing test service from the reviewed repository code while retaining
its rollback version. Production and website files are never deployed.

Omit --deploy for read-only preflight only. The readiness report alone can be rerun:

```bash
node scripts/check-existing-donation-readiness.mjs
```

Fixed endpoint: https://ygvoice-donations-test.andyelft.workers.dev/test/readiness
This address comes from the existing verification script, not a guessed hostname.
Confirm it against the dashboard if it differs from your existing Worker URL.

Share only the sanitized report, not private metadata/log files or token contents.
404 means the readiness route is not installed; 403 means admin access is rejected.
Network failure leaves validity unverified. A credential rejection does not trigger
rotation or erase a stored credential. To restore the test service code, run the
exact command saved in the private ROLLBACK.txt; no data migration is involved.
Do not use the older payment-verification runner as a substitute: that runner
intentionally creates sandbox donations.

If Stripe rejects the key after rotation, update ONLY TEST_STRIPE_SECRET_KEY on the
EXISTING ygvoice-donations-test Worker from the intended sandbox via Cloudflare's
encrypted-secret UI. Preserve PayPal, admin, contact and production credentials.
Rerun readiness. Do not copy a key through chat or revoke a key used elsewhere.

## Remaining shared-backend work, after readiness/schema verification

- Add Support Our Operations as a permanent independent designation without changing
  existing IDs/parents or misattributing it to an unrelated cause. Review current
  schema constraints before choosing the migration; do not rerun 0001.
- Extend existing request model/ledger for one-time and monthly Stripe donations,
  immutable subscription attribution and canonical per-invoice payment records.
- Add signature-verified webhook reconciliation, deduplication and out-of-order/
  retry handling. Count the first monthly invoice only once, not again at Checkout return.
- Add ACH mandate/verification and pending/failure/return states; wallet checks on
  eligible actual devices. Dashboard availability alone does not establish these.
- Define one normalized API contract and provider adapters reused by desktop/tablet/
  mobile, then connect existing controls without changing their visual presentation.
- Verify all supported selections/amounts, receiver account, failures, refunds and
  recurring renewals in sandbox before any production enablement.

## Redundant resource deletion gate

`ygvoice-stripe-checkout-test` and `ygvoice-stripe-checkout-test-db` are not needed
for this reuse approach. They are NOT yet confirmed safe to delete remotely.
Delete only after verifying:
- the existing test Worker has the intended valid sandbox Stripe credential, with
  the key retained in the organization's secure credential management;
- no custom domains/routes, service bindings, schedules, webhook destinations,
  active sessions or other consumers depend on the redundant Worker;
- the redundant database is not bound to any other Worker and has no records or
  schema needed for retention (export/preserve anything required before deletion);
- the existing centralized test system passes readiness and its retained test flows.

No resources, data or credentials are deleted by this patch. Deleting a Worker is
not a reason to revoke a Stripe key that is still used by the retained Worker.

The earlier standalone Stripe drafts remain local, uncommitted and superseded.
Do not deploy their config or apply their alternative schema.
