-- Existing test database only; nonsecret provider configuration identifiers.
CREATE TABLE donation_provider_settings (
 name TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT NOT NULL
);
