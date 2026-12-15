-- Paste a Program: a third kind of AI request, counted like the others. SQLite can't change a CHECK, so the
-- table is made again with it.

CREATE TABLE ai_request_new (
  id INTEGER PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES account (id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('program', 'review', 'paste')),
  created_at INTEGER NOT NULL
);
INSERT INTO ai_request_new (id, account_id, kind, created_at) SELECT id, account_id, kind, created_at FROM ai_request;
DROP TABLE ai_request;
ALTER TABLE ai_request_new RENAME TO ai_request;
CREATE INDEX ai_request_account ON ai_request (account_id, kind);
