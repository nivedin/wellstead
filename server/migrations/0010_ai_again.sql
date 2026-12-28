-- The same request asked for again, as after a lost connection, is the one already counted: `mark` tells it from
-- another (a hash, from which nothing that was asked can be read, let go after a day), and `asked` is how many times
-- it's been asked for.
ALTER TABLE ai_request ADD COLUMN mark TEXT;
ALTER TABLE ai_request ADD COLUMN asked INTEGER NOT NULL DEFAULT 1;
