-- TEST ONLY: additive extension of EXISTING ygvoice-donations-test database.
-- Run only this file after schema preflight + export; never rerun migration 0001.
INSERT INTO donation_designations(id,kind,name,cause_id)
VALUES ('support-operations','general','Support Our Operations',NULL)
ON CONFLICT(id) DO NOTHING;
CREATE TABLE donation_checkout_options (
 donation_id TEXT PRIMARY KEY REFERENCES donations(id),
 frequency TEXT NOT NULL CHECK(frequency IN ('once','monthly')),
 payment_method TEXT NOT NULL CHECK(payment_method IN ('card','ach'))
);
CREATE TRIGGER checkout_options_immutable BEFORE UPDATE ON donation_checkout_options
BEGIN SELECT RAISE(ABORT,'Checkout options are immutable'); END;
CREATE TABLE donation_stripe_subscriptions (
 id TEXT PRIMARY KEY, donation_id TEXT NOT NULL UNIQUE REFERENCES donations(id),
 status TEXT NOT NULL, observed_event_created INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE donation_stripe_invoices (
 id TEXT PRIMARY KEY, subscription_id TEXT NOT NULL REFERENCES donation_stripe_subscriptions(id),
 donation_id TEXT NOT NULL UNIQUE REFERENCES donations(id), status TEXT NOT NULL,
 observed_event_created INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE donation_stripe_payments (
 payment_intent_id TEXT PRIMARY KEY, donation_id TEXT NOT NULL UNIQUE REFERENCES donations(id),
 invoice_id TEXT UNIQUE REFERENCES donation_stripe_invoices(id), charge_id TEXT NOT NULL UNIQUE,
 refunded_cents INTEGER NOT NULL DEFAULT 0 CHECK(refunded_cents>=0),
 disputed INTEGER NOT NULL DEFAULT 0 CHECK(disputed IN (0,1))
);
CREATE TRIGGER stripe_payment_identity BEFORE UPDATE ON donation_stripe_payments
WHEN NEW.donation_id<>OLD.donation_id OR NEW.invoice_id IS NOT OLD.invoice_id OR NEW.charge_id<>OLD.charge_id
BEGIN SELECT RAISE(ABORT,'Payment identity is immutable'); END;
CREATE TABLE donation_stripe_disputes (
 id TEXT PRIMARY KEY, payment_intent_id TEXT NOT NULL REFERENCES donation_stripe_payments(payment_intent_id),
 status TEXT NOT NULL, amount_cents INTEGER NOT NULL CHECK(amount_cents>0),
 observed_event_created INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE donation_checkout_rate_limits(bucket INTEGER PRIMARY KEY,count INTEGER NOT NULL);
CREATE INDEX stripe_invoice_subscription ON donation_stripe_invoices(subscription_id);
CREATE TRIGGER stripe_subscription_identity BEFORE UPDATE ON donation_stripe_subscriptions
WHEN NEW.id<>OLD.id OR NEW.donation_id<>OLD.donation_id
BEGIN SELECT RAISE(ABORT,'Subscription attribution is immutable'); END;
CREATE TRIGGER stripe_invoice_identity BEFORE UPDATE ON donation_stripe_invoices
WHEN NEW.id<>OLD.id OR NEW.donation_id<>OLD.donation_id OR NEW.subscription_id<>OLD.subscription_id
BEGIN SELECT RAISE(ABORT,'Invoice attribution is immutable'); END;
CREATE TRIGGER stripe_dispute_identity BEFORE UPDATE ON donation_stripe_disputes
WHEN NEW.id<>OLD.id OR NEW.payment_intent_id<>OLD.payment_intent_id OR NEW.amount_cents<>OLD.amount_cents
BEGIN SELECT RAISE(ABORT,'Dispute attribution is immutable'); END;
