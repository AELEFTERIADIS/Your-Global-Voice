-- Additive seeds for the existing sandbox ledger only. No historical records change.
-- Apply only after review; this draft does not execute remote migrations.
INSERT INTO donation_designations(id,kind,name,cause_id) VALUES
('stray-food-nutrition','project','Hope for Stray Dogs & Cats — Food & Nutrition','animal-welfare'),
('stray-clean-water','project','Hope for Stray Dogs & Cats — Clean Water','animal-welfare'),
('stray-veterinary-care','project','Hope for Stray Dogs & Cats — Veterinary Care','animal-welfare'),
('stray-spay-neuter','project','Hope for Stray Dogs & Cats — Spaying & Neutering','animal-welfare'),
('stray-rescue-emergency','project','Hope for Stray Dogs & Cats — Emergency Rescue','animal-welfare'),
('stray-shelter-adoption','project','Hope for Stray Dogs & Cats — Shelter & Adoption','animal-welfare'),
('hope-for-stray-dogs-and-cats','project','Hope for Stray Dogs & Cats','animal-welfare')
ON CONFLICT(id) DO NOTHING;
