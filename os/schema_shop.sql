-- Egytronic shop + booking + owner layer (Cloudflare D1)
-- Rebuilt from the live database so a fresh account can be provisioned from
-- this file alone. Idempotent: safe to re-run against an existing database.


CREATE TABLE IF NOT EXISTS bk_bookings (id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, service_id TEXT NOT NULL, code TEXT NOT NULL, name TEXT NOT NULL, phone TEXT NOT NULL, slot_at TEXT NOT NULL, price_cents INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'pending', note TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')));

CREATE TABLE IF NOT EXISTS bk_services (id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, name TEXT NOT NULL, price_cents INTEGER NOT NULL DEFAULT 0, minutes INTEGER NOT NULL DEFAULT 30, active INTEGER NOT NULL DEFAULT 1, sort INTEGER NOT NULL DEFAULT 0);

CREATE TABLE IF NOT EXISTS bk_tenants (id TEXT PRIMARY KEY, slug TEXT NOT NULL UNIQUE, name TEXT NOT NULL, phone TEXT, hours TEXT DEFAULT '12:00-21:00', created_at TEXT NOT NULL DEFAULT (datetime('now')), demo INTEGER NOT NULL DEFAULT 0);

CREATE TABLE IF NOT EXISTS cl_login_fails (
  id TEXT PRIMARY KEY,
  tenant_slug TEXT NOT NULL,
  ip TEXT NOT NULL,
  ts TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS cl_owners (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  tenant_slug TEXT NOT NULL,
  login TEXT NOT NULL UNIQUE,
  pass_hash TEXT NOT NULL,
  pass_salt TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS clients (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  name TEXT NOT NULL,
  email TEXT,
  phone TEXT,
  company TEXT,
  status TEXT NOT NULL DEFAULT 'lead',   -- lead | active | paused | done
  value INTEGER,                          -- EGP, optional
  notes TEXT
, next_action_at TEXT, source TEXT);

-- acked_at: written by the service worker when a push event fires on the device.
CREATE TABLE IF NOT EXISTS push_subs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  member TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  last_ok TEXT,
  failures INTEGER NOT NULL DEFAULT 0
, last_delivery TEXT, last_note TEXT, tenant_id TEXT NOT NULL DEFAULT '', kind TEXT NOT NULL DEFAULT '', ref TEXT NOT NULL DEFAULT '');

CREATE TABLE IF NOT EXISTS sh_coupons (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  code TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'percent',
  value INTEGER NOT NULL DEFAULT 0,
  min_total_cents INTEGER NOT NULL DEFAULT 0,
  max_uses INTEGER NOT NULL DEFAULT 1000,
  used INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sh_hits (id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, ip TEXT NOT NULL, ts TEXT NOT NULL DEFAULT (datetime('now')));

CREATE TABLE IF NOT EXISTS sh_order_items (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL,
  product_id TEXT NOT NULL,
  name TEXT NOT NULL,
  price_cents INTEGER NOT NULL,
  qty INTEGER NOT NULL
, variant TEXT NOT NULL DEFAULT '');

CREATE TABLE IF NOT EXISTS sh_orders (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  code TEXT NOT NULL,
  customer TEXT NOT NULL,
  phone TEXT NOT NULL,
  address TEXT,
  total_cents INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'new',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
, subtotal_cents INTEGER NOT NULL DEFAULT 0, discount_cents INTEGER NOT NULL DEFAULT 0, shipping_cents INTEGER NOT NULL DEFAULT 0, coupon TEXT NOT NULL DEFAULT '', payment TEXT NOT NULL DEFAULT 'cod', note TEXT NOT NULL DEFAULT '', paid_at TEXT);

CREATE TABLE IF NOT EXISTS sh_products (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  name TEXT NOT NULL,
  price_cents INTEGER NOT NULL DEFAULT 0,
  stock INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
, category TEXT NOT NULL DEFAULT 'عام', description TEXT NOT NULL DEFAULT '', sku TEXT NOT NULL DEFAULT '', image_url TEXT NOT NULL DEFAULT '', compare_cents INTEGER NOT NULL DEFAULT 0);

CREATE TABLE IF NOT EXISTS sh_settings (
  tenant_id TEXT PRIMARY KEY,
  shipping_cents INTEGER NOT NULL DEFAULT 5000,
  free_over_cents INTEGER NOT NULL DEFAULT 100000,
  city TEXT NOT NULL DEFAULT 'القاهرة',
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
, telegram_chat TEXT NOT NULL DEFAULT '', telegram_token TEXT NOT NULL DEFAULT '');

CREATE TABLE IF NOT EXISTS sh_variants (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  product_id TEXT NOT NULL,
  name TEXT NOT NULL,
  extra_cents INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  sort INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE UNIQUE INDEX IF NOT EXISTS bk_slot ON bk_bookings(tenant_id, slot_at) WHERE status IN ('pending','confirmed');

CREATE INDEX IF NOT EXISTS cl_login_fails_lookup ON cl_login_fails(tenant_slug, ip, ts);

CREATE INDEX IF NOT EXISTS cl_owners_tenant ON cl_owners(tenant_id);

CREATE UNIQUE INDEX IF NOT EXISTS sh_coupons_code ON sh_coupons(tenant_id, code);

CREATE INDEX IF NOT EXISTS sh_hits_lookup ON sh_hits (kind, ip, ts);

CREATE INDEX IF NOT EXISTS sh_orders_tenant ON sh_orders(tenant_id, created_at);
