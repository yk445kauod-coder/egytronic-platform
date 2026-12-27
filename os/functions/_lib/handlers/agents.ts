import { json, fail, now, id, safeJson, str, int, bool, HttpError } from '../http';
import { all, first, run, audit, hydrate } from '../db';
import type { Ctx } from './system';

const JSON_FIELDS = ['tools', 'permissions', 'skills', 'connectors'];

export async function listAgents({ env }: Ctx) {
  const rows = await all(env, `SELECT * FROM os_agents ORDER BY department, reports_to IS NOT NULL, slug`);
  const counts = await all<any>(env, `SELECT agent_id, COUNT(*) AS n FROM os_tasks WHERE status NOT IN ('done') GROUP BY agent_id`);
  const open = Object.fromEntries(counts.map((c) => [c.agent_id, c.n]));
  return json({ agents: rows.map((r: any) => ({ ...hydrate(r, JSON_FIELDS), open_tasks: open[r.id] || 0 })) });
}

export async function getAgent({ env, params }: Ctx) {
  const row = await first<any>(env, `SELECT * FROM os_agents WHERE slug=? OR id=?`, params.slug, params.slug);
  if (!row) return fail('agent not found', 404);
  const [tasks, sessions] = await Promise.all([
    all(env, `SELECT id, title, status, priority, created_at FROM os_tasks WHERE agent_id=? ORDER BY created_at DESC LIMIT 20`, row.id),
    all(env, `SELECT id, status, trigger, created_at, result FROM os_sessions WHERE agent_id=? ORDER BY created_at DESC LIMIT 10`, row.id),
  ]);
  return json({ agent: hydrate(row, JSON_FIELDS), tasks, sessions });
}

export async function createAgent({ request, env }: Ctx) {
  const b = await request.json().catch(() => ({}) as any) as any;
  const slug = str(b.slug || b.name_en || '', 60).toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '');
  if (!slug) return fail('slug required', 422);
  if (await first(env, `SELECT id FROM os_agents WHERE slug=?`, slug)) return fail('agent slug already exists', 409);
  const agentId = id('agt');
  await run(
    env,
    `INSERT INTO os_agents (id, slug, name_ar, name_en, role, department, reports_to, avatar, provider, model, prompt, tools, permissions, skills, connectors, status, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    agentId,
    slug,
    str(b.name_ar || b.name_en || slug, 120),
    str(b.name_en || b.name_ar || slug, 120),
    str(b.role || 'Agent', 240),
    str(b.department || 'general', 60),
    str(b.reports_to || '', 60) || null,
    str(b.avatar || '', 40) || null,
    str(b.provider || 'gemini', 40),
    str(b.model || 'gemini-2.0-flash', 80),
    str(b.prompt || '', 8000),
    JSON.stringify(b.tools || []),
    JSON.stringify(b.permissions || []),
    JSON.stringify(b.skills || []),
    JSON.stringify(b.connectors || []),
    str(b.status || 'active', 20),
    now(),
    now(),
  );
  await audit(env, { action: 'agent.created', resource_type: 'agent', resource_id: agentId, detail: { slug } });
  const row = await first<any>(env, `SELECT * FROM os_agents WHERE id=?`, agentId);
  return json({ agent: hydrate(row!, JSON_FIELDS) }, 201);
}

export async function patchAgent({ request, env, params }: Ctx) {
  const b = await request.json().catch(() => ({}) as any) as any;
  const row = await first<any>(env, `SELECT * FROM os_agents WHERE slug=? OR id=?`, params.slug, params.slug);
  if (!row) return fail('agent not found', 404);
  const fields: string[] = [];
  const values: unknown[] = [];
  const plain = ['name_ar', 'name_en', 'role', 'department', 'reports_to', 'provider', 'model', 'prompt', 'status'];
  for (const key of plain) if (key in b) { fields.push(`${key}=?`); values.push(str(b[key], 8000)); }
  for (const key of JSON_FIELDS) if (key in b) { fields.push(`${key}=?`); values.push(JSON.stringify(b[key])); }
  if (!fields.length) return fail('nothing to update', 422);
  fields.push('updated_at=?');
  values.push(now(), row.id);
  await run(env, `UPDATE os_agents SET ${fields.join(', ')} WHERE id=?`, ...values);
  await audit(env, { action: 'agent.updated', resource_type: 'agent', resource_id: row.id, detail: { fields: Object.keys(b) } });
  const updated = await first<any>(env, `SELECT * FROM os_agents WHERE id=?`, row.id);
  return json({ agent: hydrate(updated!, JSON_FIELDS) });
}

export async function listSkills({ env }: Ctx) {
  const rows = await all(env, `SELECT * FROM os_skills ORDER BY category, slug`);
  return json({ skills: rows.map((r: any) => ({ ...r, files: safeJson(r.files, []) })) });
}

export async function createSkill({ request, env }: Ctx) {
  const b = await request.json().catch(() => ({}) as any) as any;
  const slug = str(b.slug || b.name_en || '', 60).toLowerCase().replace(/[^a-z0-9-]+/g, '-');
  if (!slug) return fail('slug required', 422);
  if (!b.body) return fail('body required', 422);
  const skillId = id('skl');
  await run(
    env,
    `INSERT INTO os_skills (id, slug, name_ar, name_en, description, category, body, files, source, created_at)
     VALUES (?,?,?,?,?,?,?,?,?,?)`,
    skillId,
    slug,
    str(b.name_ar || b.name_en || slug, 120),
    str(b.name_en || slug, 120),
    str(b.description || '', 500),
    str(b.category || 'general', 60),
    str(b.body, 20000),
    JSON.stringify(b.files || []),
    str(b.source || 'project', 20),
    now(),
  );
  await audit(env, { action: 'skill.created', resource_type: 'skill', resource_id: skillId, detail: { slug } });
  return json({ id: skillId, slug }, 201);
}

export async function listConnectors({ env }: Ctx) {
  const rows = await all(env, `SELECT * FROM os_connectors ORDER BY slug`);
  return json({ connectors: rows.map((r: any) => ({ ...r, config: safeJson(r.config, {}) })) });
}

export async function createConnector({ request, env }: Ctx) {
  const b = await request.json().catch(() => ({}) as any) as any;
  const slug = str(b.slug || b.name || '', 60).toLowerCase().replace(/[^a-z0-9-]+/g, '-');
  if (!slug) return fail('slug required', 422);
  const connId = id('con');
  await run(
    env,
    `INSERT INTO os_connectors (id, slug, name, provider_type, transport, url, auth_type, status, risk, config, created_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
    connId,
    slug,
    str(b.name || slug, 120),
    str(b.provider_type || 'http', 40),
    str(b.transport || 'http', 20),
    str(b.url || '', 500),
    str(b.auth_type || 'bearer', 20),
    str(b.status || 'active', 20),
    str(b.risk || 'read', 20),
    JSON.stringify(b.config || {}),
    now(),
  );
  await audit(env, { action: 'connector.created', resource_type: 'connector', resource_id: connId, detail: { slug } });
  return json({ id: connId, slug }, 201);
}
