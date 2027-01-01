import { json, fail, str, id, now } from '../http';
import { all, first, run, audit } from '../db';
import { buildSite, slugify } from '../site_builder';
import { createOwner } from '../owner_auth';
import type { Ctx } from './system';

// "150 ج.م" -> 15000. Anything that is not a number stays 0 so the booking page
// never invents a price the owner did not state.
export function priceToCents(raw: string): number {
  const digits = String(raw || '').replace(/[^\d.]/g, '');
  const value = Number.parseFloat(digits);
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.round(value * 100);
}

export async function create({ env, request }: Ctx) {
  const b = (await request.json().catch(() => ({}))) as any;
  const name = str(b.name || '', 120).trim();
  const brief = str(b.brief || '', 4000).trim();
  const phone = str(b.phone || '', 30).replace(/[^0-9+]/g, '');
  if (!name) return fail('اسم العميل مطلوب', 422);
  if (!brief) return fail('بريف العميل مطلوب', 422);

  const started = Date.now();
  let site: any;
  try {
    site = await buildSite(env, brief, { template: b.template, title: name });
  } catch (e) {
    return fail(e instanceof Error ? e.message : String(e), 502, 'build_failed');
  }

  const clientId = id('cl');
  const tenantId = id('tn');
  const tenantSlug = `${slugify(name).replace(/-[a-z0-9]{5}$/, '')}-${clientId.slice(-4)}`;
  const waPhone = (site.phone || phone).replace(/[^0-9]/g, '');

  await run(
    env,
    `INSERT INTO bk_tenants (id, slug, name, phone) VALUES (?,?,?,?)`,
    tenantId,
    tenantSlug,
    name,
    waPhone,
  );

  let sort = 0;
  for (const item of site.items || []) {
    sort += 1;
    await run(
      env,
      `INSERT INTO bk_services (id, tenant_id, name, price_cents, minutes, active, sort) VALUES (?,?,?,?,?,?,?)`,
      id('sv'),
      tenantId,
      String(item.name || '').slice(0, 80),
      priceToCents(item.price),
      30,
      1,
      sort,
    );
  }

  // The owner gets their own login and their own URL; the shop starts with the
  // same items the site shows, priced from the same numbers.
  const login = `owner@${tenantSlug}`;
  const password = Math.random().toString(36).slice(2, 8) + Math.random().toString(36).slice(2, 6);
  await createOwner(env, tenantId, tenantSlug, login, password);
  for (const item of site.items || []) {
    await run(
      env,
      `INSERT INTO sh_products (id, tenant_id, name, price_cents, stock) VALUES (?,?,?,?,?)`,
      id('pr'),
      tenantId,
      String(item.name || '').slice(0, 80),
      priceToCents(item.price),
      10,
    );
  }

  await run(
    env,
    `INSERT INTO os_clients (id, name, phone, brief, site_id, site_url, tenant_id, tenant_slug, status, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
    clientId,
    name,
    waPhone,
    brief,
    site.site_id,
    site.url,
    tenantId,
    tenantSlug,
    'live',
    now(),
    now(),
  );
  await audit(env, {
    action: 'client.provisioned',
    resource_type: 'client',
    resource_id: clientId,
    detail: { site: site.url, tenant: tenantSlug, services: sort, ms: Date.now() - started },
  });

  return json({
    ok: true,
    client: {
      id: clientId,
      name,
      site_url: site.url,
      booking_url: `/book/${tenantSlug}`,
      tenant: tenantSlug,
      services: sort,
      theme: site.theme,
      template: site.template,
      owner_url: `/owner/${tenantSlug}`,
      owner_login: login,
      owner_password: password,
    },
    ms: Date.now() - started,
  }, 201);
}

export async function list({ env }: Ctx) {
  const rows = await all<any>(
    env,
    `SELECT c.*,
            (SELECT COUNT(*) FROM bk_bookings b WHERE b.tenant_id = c.tenant_id) AS bookings,
            (SELECT COALESCE(SUM(price_cents),0) FROM bk_bookings b
              WHERE b.tenant_id = c.tenant_id AND b.status IN ('confirmed','done')) AS earned
       FROM os_clients c ORDER BY c.created_at DESC LIMIT 50`,
  );
  return json({ clients: rows });
}

export async function patch({ env, params, request }: Ctx) {
  const b = (await request.json().catch(() => ({}))) as any;
  const status = String(b.status || '');
  if (!['live', 'paused', 'archived'].includes(status)) return fail('status must be live, paused or archived', 422);
  await run(env, `UPDATE os_clients SET status=?, updated_at=? WHERE id=?`, status, now(), params.id);
  return json({ ok: true, id: params.id, status });
}
