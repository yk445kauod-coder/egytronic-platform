-- "Keep in touch": a name, an interest, and an optional email.
-- The production database already carries this table, so this file only has to
-- be safe on a fresh one.

CREATE TABLE IF NOT EXISTS subscribers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  visitor_id TEXT,
  name TEXT NOT NULL DEFAULT '',
  email TEXT,
  interest TEXT NOT NULL DEFAULT 'all',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_subscribers_visitor ON subscribers (visitor_id);
CREATE INDEX IF NOT EXISTS idx_subscribers_created ON subscribers (created_at);
CREATE UNIQUE INDEX IF NOT EXISTS idx_subscribers_email ON subscribers (email) WHERE email IS NOT NULL;
