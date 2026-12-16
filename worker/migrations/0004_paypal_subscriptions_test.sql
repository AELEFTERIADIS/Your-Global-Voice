-- SANDBOX ONLY. Add native recurring references to the EXISTING donation ledger.
CREATE TABLE IF NOT EXISTS donation_paypal_subscriptions (
 id TEXT PRIMARY KEY, donation_id TEXT NOT NULL UNIQUE REFERENCES donations(id),
 plan_id TEXT NOT NULL, status TEXT NOT NULL, approval_url TEXT, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS donation_paypal_subscription_payments (
 transaction_id TEXT PRIMARY KEY, subscription_id TEXT NOT NULL REFERENCES donation_paypal_subscriptions(id),
 donation_id TEXT NOT NULL UNIQUE REFERENCES donations(id), status TEXT NOT NULL,
 amount_cents INTEGER NOT NULL CHECK(amount_cents BETWEEN 100 AND 1000000),
 currency TEXT NOT NULL CHECK(currency='USD'), occurred_at TEXT NOT NULL
);
CREATE TRIGGER IF NOT EXISTS paypal_recurring_payment_identity BEFORE UPDATE ON donation_paypal_subscription_payments
WHEN NEW.transaction_id<>OLD.transaction_id OR NEW.subscription_id<>OLD.subscription_id OR NEW.donation_id<>OLD.donation_id OR NEW.amount_cents<>OLD.amount_cents OR NEW.currency<>OLD.currency
BEGIN SELECT RAISE(ABORT,'PayPal recurring payment identity is immutable'); END;
