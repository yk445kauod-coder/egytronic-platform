-- Egytronic OS v2 — execution layer.
-- The v1 tables modelled a company. These make it actually run: real tool
-- calls, real files, a live event stream, reviews, a credential vault, CRM,
-- docs and channels.

CREATE TABLE IF NOT EXISTS os_artifacts (
  id          TEXT PRIMARY KEY,
  session_id  TEXT NOT NULL,
  task_id     TEXT,
  path        TEXT NOT NULL,
  content     TEXT NOT NULL,
  mime        TEXT NOT NULL DEFAULT 'text/plain',
  bytes       INTEGER NOT NULL DEFAULT 0,
  author      TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_artifacts_session ON os_artifacts(session_id, path);

CREATE TABLE IF NOT EXISTS os_events (
  id          TEXT PRIMARY KEY,
  session_id  TEXT NOT NULL,
  seq         INTEGER NOT NULL,
  kind        TEXT NOT NULL,
  agent       TEXT,
  payload     TEXT NOT NULL DEFAULT '{}',
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_events_session ON os_events(session_id, seq);

CREATE TABLE IF NOT EXISTS os_reviews (
  id          TEXT PRIMARY KEY,
  session_id  TEXT NOT NULL,
  task_id     TEXT,
  lens        TEXT NOT NULL,
  reviewer    TEXT NOT NULL,
  verdict     TEXT NOT NULL,
  score       INTEGER NOT NULL DEFAULT 0,
  notes       TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_reviews_task ON os_reviews(task_id);

CREATE TABLE IF NOT EXISTS os_integrations (
  id          TEXT PRIMARY KEY,
  provider    TEXT NOT NULL,
  label       TEXT NOT NULL,
  secret_enc  TEXT NOT NULL,
  meta        TEXT NOT NULL DEFAULT '{}',
  status      TEXT NOT NULL DEFAULT 'unverified',
  last_check  TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at  TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(provider, label)
);

CREATE TABLE IF NOT EXISTS os_crm_contacts (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  company     TEXT,
  email       TEXT,
  phone       TEXT,
  source      TEXT,
  stage       TEXT NOT NULL DEFAULT 'lead',
  value       REAL NOT NULL DEFAULT 0,
  currency    TEXT NOT NULL DEFAULT 'EGP',
  notes       TEXT,
  task_id     TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS os_crm_activities (
  id          TEXT PRIMARY KEY,
  contact_id  TEXT NOT NULL,
  kind        TEXT NOT NULL,
  body        TEXT NOT NULL,
  actor       TEXT NOT NULL DEFAULT 'owner',
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_activities_contact ON os_crm_activities(contact_id, created_at);

CREATE TABLE IF NOT EXISTS os_docs (
  id          TEXT PRIMARY KEY,
  title       TEXT NOT NULL,
  icon        TEXT NOT NULL DEFAULT 'file',
  body        TEXT NOT NULL DEFAULT '',
  tags        TEXT NOT NULL DEFAULT '[]',
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS os_channels (
  id          TEXT PRIMARY KEY,
  slug        TEXT NOT NULL UNIQUE,
  name        TEXT NOT NULL,
  topic       TEXT,
  kind        TEXT NOT NULL DEFAULT 'standing',
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS os_channel_posts (
  id          TEXT PRIMARY KEY,
  channel_id  TEXT NOT NULL,
  author_type TEXT NOT NULL DEFAULT 'human',
  author      TEXT NOT NULL,
  body        TEXT NOT NULL,
  meta        TEXT NOT NULL DEFAULT '{}',
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_posts_channel ON os_channel_posts(channel_id, created_at);

-- sessions gain a kind so the UI knows how to render the run
ALTER TABLE os_sessions ADD COLUMN kind TEXT NOT NULL DEFAULT 'task';
-- tasks gain the requested capability (web, ecommerce, mobile, crm, ...)
ALTER TABLE os_tasks ADD COLUMN capability TEXT;
