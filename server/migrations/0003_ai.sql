-- Wellstead Plus: each AI request an account has made, to count it against what the account may make.
-- A request is recorded before Claude is asked, so two at once can't both take the last one, and removed
-- if no answer came. Nothing of what was asked or answered is kept. Goes with the account.

CREATE TABLE ai_request (
  id INTEGER PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES account (id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('program', 'review')),
  created_at INTEGER NOT NULL
);
CREATE INDEX ai_request_account ON ai_request (account_id, kind);
