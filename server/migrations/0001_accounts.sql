-- One row per person, found by their Google account's stable id.
CREATE TABLE account (
  id TEXT PRIMARY KEY,
  google_sub TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL,
  name TEXT NOT NULL,
  given_name TEXT NOT NULL,
  photo TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

-- One per signed-in phone. Only a hash of the token is kept, so a leak of this table signs no one in.
CREATE TABLE session (
  token_hash TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES account (id),
  created_at INTEGER NOT NULL,
  used_at INTEGER NOT NULL
);
CREATE INDEX session_account ON session (account_id);
