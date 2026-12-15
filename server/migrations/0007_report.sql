-- Reports of answers from Claude, sent from the app: what was reported, as the app showed it, and why. The only
-- answers the server keeps, for a person to read; they go with the account. And ai_blocked_at, set by hand, turns
-- Claude off for an account that misuses it.

CREATE TABLE ai_report (
  id INTEGER PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES account (id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('program', 'review', 'paste')),
  reason TEXT NOT NULL CHECK (reason IN ('offensive', 'unsafe', 'other')),
  answer TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX ai_report_account ON ai_report (account_id, created_at);

ALTER TABLE account ADD COLUMN ai_blocked_at INTEGER;
