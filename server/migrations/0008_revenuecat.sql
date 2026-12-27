-- RevenueCat, which shows the owner who subscribes, renews and cancels. It knows an account only by its store token.
-- revenuecat_at is when RevenueCat took a subscription's purchase, null until it has. An account that goes while
-- RevenueCat knows it leaves its store token in revenuecat_forget, however it goes, until RevenueCat has deleted it.

ALTER TABLE subscription ADD COLUMN revenuecat_at INTEGER;

CREATE TABLE revenuecat_forget (
  customer TEXT PRIMARY KEY,
  since INTEGER NOT NULL
);

CREATE TRIGGER account_revenuecat_forget BEFORE DELETE ON account
WHEN OLD.store_token IS NOT NULL
  AND EXISTS (SELECT 1 FROM subscription WHERE account_id = OLD.id AND revenuecat_at IS NOT NULL)
BEGIN
  INSERT OR IGNORE INTO revenuecat_forget (customer, since) VALUES (OLD.store_token, unixepoch() * 1000);
END;
