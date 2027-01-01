import { json, fail, str, now } from '../http';
import { all, first, run } from '../db';
import type { Ctx } from './system';

const STATUSES = new Set(['pending', 'confirmed', 'done', 'cancelled']);

async function tenant(env: any, slug: string) {
  const t = await first<any>(env, `SELECT * FROM bk_tenants WHERE slug=?`, slug || 'maadi-dental');
  if (!t) throw new Error(`tenant ${slug} not found`);
  return t;
}

export async function list({ env, url }: Ctx) {
  const t = await tenant(env, str(url.searchParams.get('tenant') || '', 60));
  const date = str(url.searchParams.get('date') || '', 10) || new Date().toISOString().slice(0, 10);
  const to = str(url.searchParams.get('to') || '', 10) || date;
  const rows = await all<any>(
    env,
    `SELECT b.id, b.code, b.name, b.phone, b.slot_at, b.price_cents, b.status, b.created_at,
            s.name AS service
       FROM bk_bookings b LEFT JOIN bk_services s ON s.id = b.service_id
      WHERE b.tenant_id=? AND substr(b.slot_at,1,10) BETWEEN ? AND ?
      ORDER BY b.slot_at`,
    t.id,
    date,
    to,
  );
  const month = date.slice(0, 7);
  const money = await first<any>(
    env,
    `SELECT
       SUM(CASE WHEN status IN ('confirmed','done') THEN price_cents ELSE 0 END) AS earned,
       SUM(CASE WHEN status='pending' THEN price_cents ELSE 0 END) AS pending,
       COUNT(*) AS total
     FROM bk_bookings WHERE tenant_id=? AND substr(slot_at,1,7)=?`,
    t.id,
    month,
  );
  return json({ tenant: { slug: t.slug, name: t.name, phone: t.phone }, date, to, bookings: rows, month, money });
}

export async function patch({ env, params, request }: Ctx) {
  const body = (await request.json().catch(() => ({}))) as any;
  const status = String(body.status || '');
  if (!STATUSES.has(status)) return fail('status must be pending, confirmed, done or cancelled', 422);
  const row = await first<any>(env, `SELECT id FROM bk_bookings WHERE id=?`, params.id);
  if (!row) return fail('booking not found', 404);
  await run(env, `UPDATE bk_bookings SET status=? WHERE id=?`, status, params.id);
  return json({ ok: true, id: params.id, status });
}

export async function invoice({ env, url }: Ctx) {
  const t = await tenant(env, str(url.searchParams.get('tenant') || '', 60));
  const month = str(url.searchParams.get('month') || '', 7) || new Date().toISOString().slice(0, 7);
  const lines = await all<any>(
    env,
    `SELECT s.name AS service, COUNT(*) AS count, SUM(b.price_cents) AS total
       FROM bk_bookings b JOIN bk_services s ON s.id = b.service_id
      WHERE b.tenant_id=? AND substr(b.slot_at,1,7)=? AND b.status IN ('confirmed','done')
      GROUP BY s.name ORDER BY total DESC`,
    t.id,
    month,
  );
  const total = lines.reduce((sum: number, l: any) => sum + (l.total || 0), 0);
  const count = lines.reduce((sum: number, l: any) => sum + (l.count || 0), 0);
  return json({ tenant: { slug: t.slug, name: t.name }, month, lines, total_cents: total, bookings: count, issued_at: now() });
}
