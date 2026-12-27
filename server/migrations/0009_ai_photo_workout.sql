-- From a Photo and AI Review of a workout: two more kinds of AI request, and of answers reported. SQLite can't change
-- a CHECK, so both tables are made again with it.

CREATE TABLE ai_request_new (
  id INTEGER PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES account (id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('program', 'review', 'paste', 'photo', 'workout')),
  created_at INTEGER NOT NULL,
  plus INTEGER NOT NULL DEFAULT 0
);
INSERT INTO ai_request_new (id, account_id, kind, created_at, plus)
  SELECT id, account_id, kind, created_at, plus FROM ai_request;
DROP TABLE ai_request;
ALTER TABLE ai_request_new RENAME TO ai_request;
CREATE INDEX ai_request_account ON ai_request (account_id, kind);

CREATE TABLE ai_report_new (
  id INTEGER PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES account (id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('program', 'review', 'paste', 'photo', 'workout')),
  reason TEXT NOT NULL CHECK (reason IN ('offensive', 'unsafe', 'other')),
  answer TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
INSERT INTO ai_report_new (id, account_id, kind, reason, answer, created_at)
  SELECT id, account_id, kind, reason, answer, created_at FROM ai_report;
DROP TABLE ai_report;
ALTER TABLE ai_report_new RENAME TO ai_report;
CREATE INDEX ai_report_account ON ai_report (account_id, created_at);
