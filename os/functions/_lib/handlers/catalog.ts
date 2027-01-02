import { json, fail, now, id, safeJson, str, int } from '../http';
import { all, first, run, audit } from '../db';
import type { Ctx } from './system';
import { createTask } from './work';
import { startSession } from './system';

export async function listTemplates({ env, url }: Ctx) {
  const category = url.searchParams.get('category');
  const licenseClass = url.searchParams.get('license_class');
  const q = url.searchParams.get('q');
  const where: string[] = [];
  const args: unknown[] = [];
  if (category && category !== 'all') { where.push('category=?'); args.push(category); }
  if (licenseClass && licenseClass !== 'all') { where.push('license_class=?'); args.push(licenseClass); }
  if (q) { where.push('(name LIKE ? OR repo LIKE ? OR use_case LIKE ?)'); args.push(`%${q}%`, `%${q}%`, `%${q}%`); }
  const rows = await all(
    env,
    `SELECT * FROM os_templates ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY stars DESC LIMIT 500`,
    ...args,
  );
  const categories = await all(env, `SELECT category, COUNT(*) AS n FROM os_templates GROUP BY category ORDER BY n DESC`);
  return json({
    templates: rows.map((r: any) => ({ ...r, customization: safeJson(r.customization, []) })),
    categories,
    total: rows.length,
  });
}

export async function listProducts({ env, url }: Ctx) {
  const q = url.searchParams.get('q');
  const rows = await all(
    env,
    `SELECT p.*, t.stars, t.url, t.license_class FROM os_products p LEFT JOIN os_templates t ON t.id=p.template_id
     ${q ? 'WHERE p.name LIKE ? OR p.use_case LIKE ?' : ''} ORDER BY p.created_at DESC LIMIT 300`,
    ...(q ? [`%${q}%`, `%${q}%`] : []),
  );
  return json({ products: rows.map((r: any) => ({ ...r, customization: safeJson(r.customization, []) })) });
}

async function upsertTemplate(env: any, t: any): Promise<string> {
  const repo = str(t.repo, 200);
  if (!repo) throw new Error('template.repo required');
  const existing = await first<any>(env, `SELECT id FROM os_templates WHERE repo=?`, repo);
  const templateId = existing?.id || id('tpl');
  const license = str(t.license || 'unknown', 60);
  const licenseClass = ['MIT', 'Apache-2.0', 'BSD-2-Clause', 'BSD-3-Clause', 'ISC', '0BSD', 'Unlicense', 'CC0-1.0'].includes(license)
    ? 'permissive'
    : license === 'unknown'
      ? 'unverified'
      : 'restricted';
  if (existing) {
    await run(
      env,
      `UPDATE os_templates SET name=?, url=?, stars=?, stack=?, license=?, license_class=?, category=?, use_case=?, description=?, department=?, customization=?, verified=?, fetched_at=? WHERE id=?`,
      str(t.name || repo, 160),
      str(t.url || `https://github.com/${repo}`, 300),
      int(t.stars, 0),
      str(t.stack || '', 200),
      license,
      licenseClass,
      str(t.category || 'misc', 60),
      str(t.use_case || '', 300),
      str(t.description || '', 1000),
      str(t.department || 'engineering', 60),
      JSON.stringify(t.customization || []),
      t.verified ? 1 : 0,
      str(t.fetched_at || now(), 40),
      templateId,
    );
  } else {
    await run(
      env,
      `INSERT INTO os_templates (id, name, repo, url, stars, stack, license, license_class, category, use_case, description, department, customization, verified, fetched_at, created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      templateId,
      str(t.name || repo, 160),
      repo,
      str(t.url || `https://github.com/${repo}`, 300),
      int(t.stars, 0),
      str(t.stack || '', 200),
      license,
      licenseClass,
      str(t.category || 'misc', 60),
      str(t.use_case || '', 300),
      str(t.description || '', 1000),
      str(t.department || 'engineering', 60),
      JSON.stringify(t.customization || []),
      t.verified ? 1 : 0,
      str(t.fetched_at || now(), 40),
      now(),
    );
  }
  return templateId;
}

// Publish a product built on a template. Only permissive licences can become a
// sellable product; anything else is recorded as reference-only.
export async function publish({ request, env }: Ctx) {
  const b = await request.json().catch(() => ({}) as any) as any;
  const items = Array.isArray(b) ? b : [b];
  const published: any[] = [];
  for (const item of items) {
    const tpl = item.template || item;
    const templateId = await upsertTemplate(env, tpl);
    const template = await first<any>(env, `SELECT * FROM os_templates WHERE id=?`, templateId);
    let productId: string | null = null;
    if (item.product || item.price_egp) {
      const product = item.product || item;
      productId = id('prd');
      await run(
        env,
        `INSERT INTO os_products (id, name, template_id, repo, stack, license, use_case, department, price_egp, status, customization, demo_url, created_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        productId,
        str(product.name || template?.name || tpl.repo, 160),
        templateId,
        str(tpl.repo, 200),
        str(tpl.stack || '', 200),
        str(template?.license || '', 60),
        str(product.use_case || template?.use_case || '', 300),
        str(product.department || template?.department || 'engineering', 60),
        int(product.price_egp, 0) || null,
        template?.license_class === 'permissive' ? 'ready' : 'reference-only',
        JSON.stringify(product.customization || template?.customization || []),
        str(product.demo_url || '', 300) || null,
        now(),
      );
    }
    await audit(env, { action: 'catalog.published', resource_type: 'template', resource_id: templateId, detail: { repo: tpl.repo, product: productId } });
    published.push({ template_id: templateId, product_id: productId, license_class: template?.license_class });
  }
  return json({ ok: true, published }, 201);
}

export async function listMemory({ env, url }: Ctx) {
  if (url.searchParams.get('export') === '1') {
    const rows = await all(env, `SELECT path, title, content, tags, author, updated_at FROM os_memory ORDER BY path`);
    return json({
      exported_at: now(),
      format: 'markdown-tree',
      files: rows.map((r: any) => ({ ...r, tags: safeJson(r.tags, []) })),
    });
  }
  const rows = await all(env, `SELECT id, path, title, tags, author, updated_at, substr(content,1,200) AS preview FROM os_memory ORDER BY updated_at DESC LIMIT 200`);
  return json({ memory: rows.map((r: any) => ({ ...r, tags: safeJson(r.tags, []) })) });
}

export async function saveMemory({ request, env }: Ctx) {
  const b = await request.json().catch(() => ({}) as any) as any;
  if (!b.path || !b.content) return fail('path and content required', 422);
  await run(
    env,
    `INSERT INTO os_memory (id, path, title, content, tags, author, updated_at) VALUES (?,?,?,?,?,?,?)
     ON CONFLICT(path) DO UPDATE SET title=excluded.title, content=excluded.content, tags=excluded.tags, updated_at=excluded.updated_at`,
    id('mem'),
    str(b.path, 200),
    str(b.title || b.path, 200),
    str(b.content, 20000),
    JSON.stringify(b.tags || []),
    str(b.author || 'owner', 80),
    now(),
  );
  await audit(env, { action: 'memory.saved', resource_type: 'memory', resource_id: str(b.path, 200) });
  return json({ ok: true }, 201);
}

/** Turn a parsed menu into real products, so the shop and the menu agree.
 *  Names match case-sensitively on purpose: two items with the same name in a
 *  menu are the same product with a new price. */
export async function publishMenu({ request, env }: Ctx) {
  const b = (await request.json().catch(() => ({}))) as any;
  const slug = str(b.slug, 60).trim();
  if (!slug) return fail('slug required', 422);
  const tenant = await first<any>(env, `SELECT * FROM bk_tenants WHERE slug=?`, slug);
  if (!tenant) return fail('مفيش نشاط بالرابط ده', 404);

  let added = 0;
  let updated = 0;
  let skipped = 0;
  for (const it of (Array.isArray(b.items) ? b.items : []).slice(0, 200)) {
    const name = String(it?.name || '').trim().slice(0, 80);
    const price = Number.parseFloat(String(it?.price ?? '').replace(/[^\d.]/g, ''));
    if (!name || !Number.isFinite(price) || price <= 0) {
      skipped += 1;
      continue;
    }
    const cents = Math.round(price * 100);
    const existing = await first<any>(env, `SELECT id FROM sh_products WHERE tenant_id=? AND name=?`, tenant.id, name);
    if (existing) {
      await run(env, `UPDATE sh_products SET price_cents=?, active=1 WHERE id=? AND tenant_id=?`, cents, existing.id, tenant.id);
      updated += 1;
      continue;
    }
    await run(
      env,
      `INSERT INTO sh_products (id, tenant_id, name, price_cents, stock, category) VALUES (?,?,?,?,?,?)`,
      id('pr'), tenant.id, name, cents, 10, str(b.category || 'المنيو', 40),
    );
    added += 1;
  }
  await audit(env, { action: 'menu.published', resource_type: 'tenant', resource_id: tenant.id, detail: { added, updated, skipped } });
  return json({ ok: true, added, updated, skipped, shop: `/shop/${slug}` });
}

/** Turning a catalog row into work is the whole point of keeping the catalog:
 *  one press opens a task for the department that owns that kind of product,
 *  carrying the customisation steps as its brief. */
export async function useTemplate({ env, request, params }: Ctx) {
  const tpl = await first<any>(env, `SELECT * FROM os_templates WHERE id=?`, String(params.id || ''));
  if (!tpl) return fail('القالب مش موجود', 404, 'not_found');
  if (tpl.license_class !== 'permissive') return fail('ترخيص القالب مش مسموح للبيع', 422, 'license');
  const body = await request.json().catch(() => ({}) as any) as any;
  const client = String(body.client || '').trim().slice(0, 120);
  const steps: string[] = safeJson(tpl.customization, []);
  // Not every shelf has a named agent; the chief of staff takes what is left
  // rather than the work landing with nobody.
  const agent =
    (await first<any>(env, `SELECT id, name_ar FROM os_agents WHERE department=? AND status='active' ORDER BY name_ar LIMIT 1`, tpl.department)) ||
    (await first<any>(env, `SELECT id, name_ar FROM os_agents WHERE slug='chief-of-staff' LIMIT 1`));
  const created = await createTask(
    env,
    {
      title: `تخصيص ${tpl.name}${client ? ` لـ ${client}` : ''}`,
      detail: [
        `القالب: ${tpl.name} — ${tpl.url}`,
        `الترخيص: ${tpl.license} (مسموح) · ${tpl.stack || '—'} · ${tpl.stars} نجمة`,
        `الاستخدام: ${tpl.use_case || tpl.category}`,
        client ? `العميل: ${client}` : '',
        '',
        'خطوات التخصيص:',
        ...steps.map((s, i) => `${i + 1}. ${s}`),
        '',
        'التسليم: نسخة منشورة باسم العميل + هويته، ومستودع نظيف بدون ملفات القالب الزايدة.',
      ].filter(Boolean).join('\n'),
      department: tpl.department,
      agent_id: agent?.id || null,
      priority: 2,
      source: 'catalog',
    },
    { start: false },
  );
  // A dispatch that cannot leave the building must not hide the task: the work
  // is created either way and the owner sees it on the board.
  let started: any = {};
  try {
    started = await startSession(env, agent?.id || null, created.task.id, 'catalog');
  } catch (e) {
    started = { dispatch_error: e instanceof Error ? e.message : String(e) };
  }
  await audit(env, { action: 'template.use', resource_type: 'template', resource_id: tpl.id, detail: { task_id: created.task?.id, client, agent: agent?.name_ar } });
  return json({ ok: true, task: created.task, agent: agent?.name_ar || null, ...started }, 201);
}
