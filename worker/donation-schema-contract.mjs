// Baseline constraints from migration 0001; data is never inspected or rewritten.
const baseline=[
 {
  "name": "designation_identity_immutable",
  "sql": "CREATE TRIGGER designation_identity_immutable BEFORE UPDATE ON donation_designations\nWHEN NEW.id <> OLD.id OR NEW.kind <> OLD.kind OR NEW.cause_id IS NOT OLD.cause_id\nBEGIN SELECT RAISE(ABORT, 'Designation identity is immutable'); END"
 },
 {
  "name": "designation_parent_insert",
  "sql": "CREATE TRIGGER designation_parent_insert BEFORE INSERT ON donation_designations\nWHEN NEW.kind = 'project' AND NOT EXISTS (SELECT 1 FROM donation_designations WHERE id = NEW.cause_id AND kind = 'cause')\nBEGIN SELECT RAISE(ABORT, 'Project parent must be a cause'); END"
 },
 {
  "name": "donation_designations",
  "sql": "CREATE TABLE donation_designations (\n  id TEXT PRIMARY KEY,\n  kind TEXT NOT NULL CHECK (kind IN ('general', 'cause', 'project')),\n  name TEXT NOT NULL,\n  cause_id TEXT REFERENCES donation_designations(id),\n  CHECK ((kind = 'project' AND cause_id IS NOT NULL) OR (kind <> 'project' AND cause_id IS NULL))\n)"
 },
 {
  "name": "donation_events",
  "sql": "CREATE TABLE donation_events (\n  id INTEGER PRIMARY KEY,\n  donation_id TEXT NOT NULL REFERENCES donations(id),\n  provider TEXT NOT NULL CHECK (provider IN ('stripe', 'paypal')),\n  provider_event_id TEXT NOT NULL,\n  event_type TEXT NOT NULL,\n  occurred_at TEXT NOT NULL,\n  received_at TEXT NOT NULL,\n  UNIQUE (provider, provider_event_id)\n)"
 },
 {
  "name": "donation_identity_immutable",
  "sql": "CREATE TRIGGER donation_identity_immutable BEFORE UPDATE ON donations\nWHEN NEW.id <> OLD.id OR NEW.request_id <> OLD.request_id OR NEW.designation_id <> OLD.designation_id OR NEW.provider <> OLD.provider OR NEW.amount_cents <> OLD.amount_cents OR NEW.currency <> OLD.currency OR NEW.created_at <> OLD.created_at\nBEGIN SELECT RAISE(ABORT, 'Donation identity is immutable'); END"
 },
 {
  "name": "donations",
  "sql": "CREATE TABLE donations (\n  id TEXT PRIMARY KEY,\n  request_id TEXT NOT NULL UNIQUE,\n  designation_id TEXT NOT NULL REFERENCES donation_designations(id),\n  provider TEXT NOT NULL CHECK (provider IN ('stripe', 'paypal')),\n  amount_cents INTEGER NOT NULL CHECK (typeof(amount_cents) = 'integer' AND amount_cents BETWEEN 100 AND 1000000),\n  currency TEXT NOT NULL DEFAULT 'USD' CHECK (currency = 'USD'),\n  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'completed', 'partially_refunded', 'refunded', 'failed', 'cancelled')),\n  checkout_reference TEXT,\n  created_at TEXT NOT NULL,\n  UNIQUE (provider, checkout_reference)\n)"
 },
 {
  "name": "event_provider_matches",
  "sql": "CREATE TRIGGER event_provider_matches BEFORE INSERT ON donation_events\nWHEN NOT EXISTS (SELECT 1 FROM donations WHERE id = NEW.donation_id AND provider = NEW.provider)\nBEGIN SELECT RAISE(ABORT, 'Event provider mismatch'); END"
 },
 {
  "name": "events_no_delete",
  "sql": "CREATE TRIGGER events_no_delete BEFORE DELETE ON donation_events BEGIN SELECT RAISE(ABORT, 'Events are append-only'); END"
 },
 {
  "name": "events_no_update",
  "sql": "CREATE TRIGGER events_no_update BEFORE UPDATE ON donation_events BEGIN SELECT RAISE(ABORT, 'Events are append-only'); END"
 }
];
const normalize=sql=>sql.trim().replace(/\s+/g,' ');
export async function inspectDonationConstraints(db){
 const rows=(await db.prepare("SELECT name,sql FROM sqlite_master WHERE type IN ('table','trigger') AND name NOT LIKE 'sqlite_%'").all()).results;
 const mismatches=baseline.filter(x=>!rows.some(r=>r.name===x.name&&normalize(r.sql)===normalize(x.sql))).map(x=>x.name);
 return {verified:mismatches.length===0,mismatches,donorRowsRead:false};
}

const extension=[
 {
  "name": "checkout_options_immutable",
  "sql": "CREATE TRIGGER checkout_options_immutable BEFORE UPDATE ON donation_checkout_options\nBEGIN SELECT RAISE(ABORT,'Checkout options are immutable'); END"
 },
 {
  "name": "donation_checkout_options",
  "sql": "CREATE TABLE donation_checkout_options (\n donation_id TEXT PRIMARY KEY REFERENCES donations(id),\n frequency TEXT NOT NULL CHECK(frequency IN ('once','monthly')),\n payment_method TEXT NOT NULL CHECK(payment_method IN ('card','ach'))\n)"
 },
 {
  "name": "donation_checkout_rate_limits",
  "sql": "CREATE TABLE donation_checkout_rate_limits(bucket INTEGER PRIMARY KEY,count INTEGER NOT NULL)"
 },
 {
  "name": "donation_stripe_disputes",
  "sql": "CREATE TABLE donation_stripe_disputes (\n id TEXT PRIMARY KEY, payment_intent_id TEXT NOT NULL REFERENCES donation_stripe_payments(payment_intent_id),\n status TEXT NOT NULL, amount_cents INTEGER NOT NULL CHECK(amount_cents>0),\n observed_event_created INTEGER NOT NULL DEFAULT 0\n)"
 },
 {
  "name": "donation_stripe_invoices",
  "sql": "CREATE TABLE donation_stripe_invoices (\n id TEXT PRIMARY KEY, subscription_id TEXT NOT NULL REFERENCES donation_stripe_subscriptions(id),\n donation_id TEXT NOT NULL UNIQUE REFERENCES donations(id), status TEXT NOT NULL,\n observed_event_created INTEGER NOT NULL DEFAULT 0\n)"
 },
 {
  "name": "donation_stripe_payments",
  "sql": "CREATE TABLE donation_stripe_payments (\n payment_intent_id TEXT PRIMARY KEY, donation_id TEXT NOT NULL UNIQUE REFERENCES donations(id),\n invoice_id TEXT UNIQUE REFERENCES donation_stripe_invoices(id), charge_id TEXT NOT NULL UNIQUE,\n refunded_cents INTEGER NOT NULL DEFAULT 0 CHECK(refunded_cents>=0),\n disputed INTEGER NOT NULL DEFAULT 0 CHECK(disputed IN (0,1))\n)"
 },
 {
  "name": "donation_stripe_subscriptions",
  "sql": "CREATE TABLE donation_stripe_subscriptions (\n id TEXT PRIMARY KEY, donation_id TEXT NOT NULL UNIQUE REFERENCES donations(id),\n status TEXT NOT NULL, observed_event_created INTEGER NOT NULL DEFAULT 0\n)"
 },
 {
  "name": "stripe_dispute_identity",
  "sql": "CREATE TRIGGER stripe_dispute_identity BEFORE UPDATE ON donation_stripe_disputes\nWHEN NEW.id<>OLD.id OR NEW.payment_intent_id<>OLD.payment_intent_id OR NEW.amount_cents<>OLD.amount_cents\nBEGIN SELECT RAISE(ABORT,'Dispute attribution is immutable'); END"
 },
 {
  "name": "stripe_invoice_identity",
  "sql": "CREATE TRIGGER stripe_invoice_identity BEFORE UPDATE ON donation_stripe_invoices\nWHEN NEW.id<>OLD.id OR NEW.donation_id<>OLD.donation_id OR NEW.subscription_id<>OLD.subscription_id\nBEGIN SELECT RAISE(ABORT,'Invoice attribution is immutable'); END"
 },
 {
  "name": "stripe_payment_identity",
  "sql": "CREATE TRIGGER stripe_payment_identity BEFORE UPDATE ON donation_stripe_payments\nWHEN NEW.donation_id<>OLD.donation_id OR NEW.invoice_id IS NOT OLD.invoice_id OR NEW.charge_id<>OLD.charge_id\nBEGIN SELECT RAISE(ABORT,'Payment identity is immutable'); END"
 },
 {
  "name": "stripe_subscription_identity",
  "sql": "CREATE TRIGGER stripe_subscription_identity BEFORE UPDATE ON donation_stripe_subscriptions\nWHEN NEW.id<>OLD.id OR NEW.donation_id<>OLD.donation_id\nBEGIN SELECT RAISE(ABORT,'Subscription attribution is immutable'); END"
 }
];
export async function inspectCentralizedStripeConstraints(db){
 const rows=(await db.prepare("SELECT name,sql FROM sqlite_master WHERE type IN ('table','trigger') AND name NOT LIKE 'sqlite_%'").all()).results;
 const mismatches=extension.filter(x=>!rows.some(r=>r.name===x.name&&normalize(r.sql)===normalize(x.sql))).map(x=>x.name);
 return {verified:mismatches.length===0,mismatches,donorRowsRead:false};
}
