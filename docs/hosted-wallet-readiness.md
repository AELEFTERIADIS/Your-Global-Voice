# Apple Pay and Google Pay on existing Stripe-hosted Checkout

No new Worker, database, checkout endpoint, domain integration, or payment credentials are required. Wallets use the existing card Checkout Session, donation metadata, monthly subscription settings, signed webhook, and verified thank-you page. Stripe renders eligible wallet buttons inside its hosted page; the approved website remains unchanged.

The production guard defaults to cards only. `CENTRALIZED_STRIPE_WALLETS_ENABLED=true` permits Apple Pay and Google Pay only when the existing default live Stripe Payment Method Configuration reports the method available and enabled. Link remains required OFF. ACH and PayPal remain unavailable through centralized checkout. Turning this flag on while the two wallets remain OFF does not interrupt cards. Turning on wallets in Stripe before setting the flag will fail the existing card-only guard: deploy the guarded code and set the flag first, after wallet testing is approved.

## Existing sandbox tests only

From the existing authenticated Mac checkout, run:

```
node scripts/run-stripe-sandbox-verification.mjs --wallet-only
```

This requires the existing saved run and existing owner-only admin token file. It checks the intended sandbox account, resumes only Apple Pay and Google Pay cases, and preserves the completed card/ACH/PayPal tests. Completed wallet settlements are inspected without creating replacements. Authentication on an eligible wallet-equipped Safari or Chrome device is manual; a simulated browser click cannot establish wallet eligibility or authorize a wallet payment. Test success requires Stripe's Charge to report the matching `card.wallet.type` and the existing signed webhook ledger to confirm settlement. A settled ordinary card is not wallet evidence. Monthly setup continues to use the existing verified subscription flow; wallet-specific recurring behavior must be verified before claiming it tested.

No live wallet setting is changed by these scripts. Review the wallet evidence before production opt-in. The existing restricted live Stripe key needs no additional write permissions for hosted wallets when their configuration is saved in the Stripe Dashboard. No website payment-method-domain registration is introduced for the existing fully Stripe-hosted redirect flow.
