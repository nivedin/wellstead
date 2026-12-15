-- Wellstead Plus, bought in the App Store. Apple keeps the record of who paid for what; this is the account each
-- subscription belongs to and what Apple last said about it, kept current by Apple's notifications and asked
-- again when it seems to have run out. Goes with the account.

CREATE TABLE subscription (
  original_transaction_id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES account (id) ON DELETE CASCADE,
  product_id TEXT NOT NULL,
  environment TEXT NOT NULL CHECK (environment IN ('Production', 'Sandbox')),
  -- When it stops giving Plus: the end of what was paid for, or of its grace period; 0 once refunded.
  active_until INTEGER NOT NULL,
  renews INTEGER NOT NULL,
  checked_at INTEGER NOT NULL
);
CREATE INDEX subscription_account ON subscription (account_id);

-- What a purchase tells the App Store the account is, so Apple's record of it leads back here. A random id of its
-- own: the account's id never leaves the server.
ALTER TABLE account ADD COLUMN store_token TEXT;
CREATE UNIQUE INDEX account_store_token ON account (store_token);

-- Marks the requests made with Plus, which count against their month. Any request of a kind, with Plus or not, uses
-- up that kind's free try.
ALTER TABLE ai_request ADD COLUMN plus INTEGER NOT NULL DEFAULT 0;
