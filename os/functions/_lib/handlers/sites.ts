import { json, fail, str, now } from '../http';
import { all, run, audit } from '../db';
import { buildSite } from '../site_builder';
import type { Ctx } from './system';

export async function build({ request, env }: Ctx) {
  const b = (await request.json().catch(() => ({}))) as any;
  const brief = str(b.brief || '', 4000).trim();
  if (!brief) return fail('brief required', 422);
  const started = Date.now();
  try {
    const template = ['prices', 'menu', 'booking'].includes(String(b.template)) ? (String(b.template) as any) : undefined;
    const theme = String(b.theme || '').trim() || undefined;
    const site = await buildSite(env, brief, { title: str(b.title || '', 120) || undefined, template, theme });
    await audit(env, {
      action: 'site.published',
      resource_type: 'site',
      resource_id: site.site_id,
      detail: { slug: site.slug, bytes: site.bytes, ms: Date.now() - started },
    });
    return json({ ok: true, ...site, ms: Date.now() - started }, 201);
  } catch (e) {
    return fail(e instanceof Error ? e.message : String(e), 502, 'build_failed');
  }
}

export async function list({ env }: Ctx) {
  const rows = await all<any>(
    env,
    `SELECT id, slug, title, url, model, template, theme, length(html) AS bytes, created_at FROM os_sites ORDER BY created_at DESC LIMIT 30`,
  );
  return json({ sites: rows });
}

export async function remove({ env, params }: Ctx) {
  await run(env, `UPDATE os_sites SET status='archived', updated_at=? WHERE id=?`, now(), params.id);
  return json({ ok: true });
}
