-- Egytronic OS schema (Cloudflare D1)
-- All tables are namespaced os_ because the account is at the D1 database cap
-- and the OS shares the Egytronic production database with the contact portal.
-- Idempotent: safe to re-run.

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS os_agents (
  id            TEXT PRIMARY KEY,
  slug          TEXT NOT NULL UNIQUE,
  name_ar       TEXT NOT NULL,
  name_en       TEXT NOT NULL,
  role          TEXT NOT NULL,
  department    TEXT NOT NULL,
  reports_to    TEXT,
  avatar        TEXT,
  provider      TEXT NOT NULL DEFAULT 'gemini',
  model         TEXT NOT NULL DEFAULT 'gemini-2.0-flash',
  prompt        TEXT NOT NULL,
  tools         TEXT NOT NULL DEFAULT '[]',
  permissions   TEXT NOT NULL DEFAULT '[]',
  skills        TEXT NOT NULL DEFAULT '[]',
  connectors    TEXT NOT NULL DEFAULT '[]',
  status        TEXT NOT NULL DEFAULT 'active',
  is_builtin    INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS os_outcomes (
  id             TEXT PRIMARY KEY,
  title          TEXT NOT NULL,
  description    TEXT,
  success_criteria TEXT NOT NULL DEFAULT '[]',
  status         TEXT NOT NULL DEFAULT 'draft',
  owner_agent_id TEXT REFERENCES os_agents(id) ON DELETE SET NULL,
  verifier_agent_id TEXT REFERENCES os_agents(id) ON DELETE SET NULL,
  verified       INTEGER NOT NULL DEFAULT 0,
  progress       INTEGER NOT NULL DEFAULT 0,
  client         TEXT,
  created_at     TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at     TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS os_tasks (
  id          TEXT PRIMARY KEY,
  title       TEXT NOT NULL,
  detail      TEXT,
  status      TEXT NOT NULL DEFAULT 'todo',
  priority    INTEGER NOT NULL DEFAULT 2,
  department  TEXT,
  agent_id    TEXT REFERENCES os_agents(id) ON DELETE SET NULL,
  outcome_id  TEXT REFERENCES os_outcomes(id) ON DELETE SET NULL,
  session_id  TEXT,
  created_by  TEXT NOT NULL DEFAULT 'owner',
  due_at      TEXT,
  position    INTEGER NOT NULL DEFAULT 0,
  source      TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_os_tasks_status ON os_tasks(status);

CREATE TABLE IF NOT EXISTS os_sessions (
  id          TEXT PRIMARY KEY,
  agent_id    TEXT REFERENCES os_agents(id) ON DELETE SET NULL,
  task_id     TEXT,
  status      TEXT NOT NULL DEFAULT 'queued',
  trigger     TEXT,
  model       TEXT,
  started_at  TEXT,
  ended_at    TEXT,
  log         TEXT,
  result      TEXT,
  tokens      INTEGER NOT NULL DEFAULT 0,
  github_run  TEXT,
  run_token   TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_os_sessions_status ON os_sessions(status);
CREATE INDEX IF NOT EXISTS idx_os_sessions_token ON os_sessions(run_token);

CREATE TABLE IF NOT EXISTS os_messages (
  id              TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL DEFAULT 'main',
  role            TEXT NOT NULL,
  content         TEXT NOT NULL,
  agent_id        TEXT,
  meta            TEXT,
  created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_os_messages_conv ON os_messages(conversation_id);

CREATE TABLE IF NOT EXISTS os_audit (
  id            TEXT PRIMARY KEY,
  actor         TEXT NOT NULL DEFAULT 'system',
  action        TEXT NOT NULL,
  resource_type TEXT,
  resource_id   TEXT,
  detail        TEXT,
  ip            TEXT,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_os_audit_created ON os_audit(created_at);

CREATE TABLE IF NOT EXISTS os_approvals (
  id            TEXT PRIMARY KEY,
  kind          TEXT NOT NULL DEFAULT 'change',
  title         TEXT NOT NULL,
  summary       TEXT,
  risk          TEXT NOT NULL DEFAULT 'low',
  status        TEXT NOT NULL DEFAULT 'pending',
  requested_by  TEXT,
  task_id       TEXT,
  decided_by    TEXT,
  decision_note TEXT,
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  decided_at    TEXT
);

CREATE TABLE IF NOT EXISTS os_skills (
  id          TEXT PRIMARY KEY,
  slug        TEXT NOT NULL UNIQUE,
  name_ar     TEXT NOT NULL,
  name_en     TEXT NOT NULL,
  description TEXT,
  category    TEXT,
  body        TEXT NOT NULL,
  files       TEXT NOT NULL DEFAULT '[]',
  source      TEXT NOT NULL DEFAULT 'project',
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS os_connectors (
  id            TEXT PRIMARY KEY,
  slug          TEXT NOT NULL UNIQUE,
  name          TEXT NOT NULL,
  provider_type TEXT NOT NULL DEFAULT 'http',
  transport     TEXT NOT NULL DEFAULT 'http',
  url           TEXT,
  auth_type     TEXT NOT NULL DEFAULT 'bearer',
  status        TEXT NOT NULL DEFAULT 'active',
  risk          TEXT NOT NULL DEFAULT 'read',
  config        TEXT NOT NULL DEFAULT '{}',
  last_status   TEXT,
  last_at       TEXT,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS os_triggers (
  id            TEXT PRIMARY KEY,
  slug          TEXT NOT NULL UNIQUE,
  name          TEXT NOT NULL,
  type          TEXT NOT NULL DEFAULT 'cron',
  cron          TEXT,
  event_key     TEXT,
  agent_id      TEXT REFERENCES os_agents(id) ON DELETE SET NULL,
  prompt        TEXT,
  session_mode  TEXT NOT NULL DEFAULT 'new',
  enabled       INTEGER NOT NULL DEFAULT 1,
  last_fired_at TEXT,
  last_status   TEXT,
  runs          INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS os_swarms (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  objective   TEXT,
  agent_ids   TEXT NOT NULL DEFAULT '[]',
  task_ids    TEXT NOT NULL DEFAULT '[]',
  status      TEXT NOT NULL DEFAULT 'planned',
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS os_templates (
  id            TEXT PRIMARY KEY,
  name          TEXT NOT NULL,
  repo          TEXT NOT NULL UNIQUE,
  url           TEXT,
  stars         INTEGER NOT NULL DEFAULT 0,
  stack         TEXT,
  license       TEXT,
  license_class TEXT NOT NULL DEFAULT 'permissive',
  category      TEXT,
  use_case      TEXT,
  description   TEXT,
  department    TEXT,
  customization TEXT NOT NULL DEFAULT '[]',
  verified      INTEGER NOT NULL DEFAULT 0,
  fetched_at    TEXT,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_os_templates_category ON os_templates(category);

CREATE TABLE IF NOT EXISTS os_products (
  id            TEXT PRIMARY KEY,
  name          TEXT NOT NULL,
  template_id   TEXT REFERENCES os_templates(id) ON DELETE SET NULL,
  repo          TEXT,
  stack         TEXT,
  license       TEXT,
  use_case      TEXT,
  department    TEXT,
  price_egp     INTEGER,
  status        TEXT NOT NULL DEFAULT 'ready',
  customization TEXT NOT NULL DEFAULT '[]',
  demo_url      TEXT,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS os_memory (
  id         TEXT PRIMARY KEY,
  path       TEXT NOT NULL UNIQUE,
  title      TEXT NOT NULL,
  content    TEXT NOT NULL,
  tags       TEXT NOT NULL DEFAULT '[]',
  author     TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS os_providers (
  id       TEXT PRIMARY KEY,
  name     TEXT NOT NULL,
  env      TEXT,
  models   TEXT NOT NULL DEFAULT '[]',
  priority INTEGER NOT NULL DEFAULT 10,
  enabled  INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS os_settings (
  key        TEXT PRIMARY KEY,
  value      TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS os_runs (
  id         TEXT PRIMARY KEY,
  session_id TEXT,
  status     TEXT NOT NULL DEFAULT 'queued',
  detail     TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
