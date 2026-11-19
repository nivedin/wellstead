-- An account can be signed in to with Google, Apple or both: one identity row each.
-- account isn't rebuilt or changed, so the Worker from before keeps working while the new one deploys.
-- account.google_sub stays NOT NULL UNIQUE: the account's Google subject, or 'none:' || id when it has none,
-- which no Google subject equals. The Worker from before finds Google users by it, so a rollback still works.

CREATE TABLE identity (
  provider TEXT NOT NULL CHECK (provider IN ('google', 'apple')),
  subject TEXT NOT NULL,
  account_id TEXT NOT NULL REFERENCES account (id) ON DELETE CASCADE,
  email TEXT NOT NULL DEFAULT '',
  -- Apple's, kept to withdraw the app's access when the account goes; and when it was given.
  refresh_token TEXT,
  refresh_token_at INTEGER,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (provider, subject),
  UNIQUE (account_id, provider)
) WITHOUT ROWID;

-- The Worker from before makes accounts by google_sub alone.
CREATE TRIGGER account_google_identity AFTER INSERT ON account
WHEN NEW.google_sub NOT LIKE 'none:%'
BEGIN
  INSERT OR IGNORE INTO identity (provider, subject, account_id, email, created_at)
  VALUES ('google', NEW.google_sub, NEW.id, NEW.email, NEW.created_at);
END;

-- After the trigger, so an account the Worker from before makes meanwhile gets its identity either way.
INSERT OR IGNORE INTO identity (provider, subject, account_id, email, created_at)
  SELECT 'google', google_sub, id, email, created_at FROM account WHERE google_sub NOT LIKE 'none:%';

-- Apple sign-in nonces already used, until the token they came in can no longer be accepted.
CREATE TABLE used_nonce (
  hash TEXT PRIMARY KEY,
  expires_at INTEGER NOT NULL
) WITHOUT ROWID;
CREATE INDEX used_nonce_expires ON used_nonce (expires_at);
