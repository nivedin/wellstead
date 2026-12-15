-- Wellstead Plus bought on Google Play too. Each subscription says which store it's from; for Google Play,
-- original_transaction_id holds the purchase token, what Google knows it by, and environment is Sandbox for a
-- licence tester's purchase. Those there already are Apple's.

ALTER TABLE subscription ADD COLUMN store TEXT NOT NULL DEFAULT 'apple' CHECK (store IN ('apple', 'google'));
