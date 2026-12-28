// CRM for a studio that sells projects, not seats: contacts move through
// lead → qualified → proposal → won, and a deal can open a build task.
import { json, fail, body, id, now, str, int, type Env } from '../http';
import { all, first, run, audit } from '../db';
import { createTask } from './work';

type Ctx = { request: Request; env: Env; params: Record<string, string>; url: URL };

export const STAGES = ['lead', 'qualified', 'proposal', 'won', 'lost'];

export async function listContacts({ env, url }: Ctx) {
  const stage = url.searchParams.get('stage');
  const rows = stage
    ? await all<any>(env, 'SELECT * FROM os_crm_contacts WHERE stage=? ORDER BY updated_at DESC', stage)
    : await all<any>(env, 'SELECT * FROM os_crm_contacts ORDER BY updated_at DESC');
  const [counts, totals] = await Promise.all([
    all<any>(env, 'SELECT stage, COUNT(*) n, COALESCE(SUM(value),0) v FROM os_crm_contacts GROUP BY stage'),
    first<any>(env, 'SELECT COUNT(*) n, COALESCE(SUM(value),0) v FROM os_crm_contacts'),
  ]);
  return json({ contacts: rows, stages: STAGES, counts, total: totals });
}

export async function createContact({ request, env }: Ctx) {
  const b = await body<any>(request);
  if (!str(b.name, 120)) return fail('name required', 422);
  const rowId = id('crm');
  await run(
    env,
    `INSERT INTO os_crm_contacts (id, name, company, email, phone, source, stage, value, currency, notes, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
    rowId, str(b.name, 120), str(b.company, 160), str(b.email, 160), str(b.phone, 40),
    str(b.source, 60) || 'manual', str(b.stage, 20) || 'lead', Number(b.value) || 0,
    str(b.currency, 8) || 'EGP', str(b.notes, 4000), now(), now(),
  );
  await run(env, 'INSERT INTO os_crm_activities (id, contact_id, kind, body, actor, created_at) VALUES (?,?,?,?,?,?)',
    id('act'), rowId, 'created', str(b.notes, 1000) || 'أضاف العميل للـCRM', 'owner', now());
  await audit(env, { action: 'crm.contact_created', resource_type: 'contact', resource_id: rowId, detail: { name: b.name } });
  return json({ ok: true, contact: await first<any>(env, 'SELECT * FROM os_crm_contacts WHERE id=?', rowId) }, 201);
}

export async function patchContact({ request, env, params }: Ctx) {
  const b = await body<any>(request);
  const row = await first<any>(env, 'SELECT * FROM os_crm_contacts WHERE id=?', params.id);
  if (!row) return fail('contact not found', 404);
  const next = {
    name: b.name !== undefined ? str(b.name, 120) : row.name,
    company: b.company !== undefined ? str(b.company, 160) : row.company,
    email: b.email !== undefined ? str(b.email, 160) : row.email,
    phone: b.phone !== undefined ? str(b.phone, 40) : row.phone,
    stage: b.stage !== undefined ? str(b.stage, 20) : row.stage,
    value: b.value !== undefined ? Number(b.value) || 0 : row.value,
    notes: b.notes !== undefined ? str(b.notes, 4000) : row.notes,
  };
  await run(
    env,
    'UPDATE os_crm_contacts SET name=?, company=?, email=?, phone=?, stage=?, value=?, notes=?, updated_at=? WHERE id=?',
    next.name, next.company, next.email, next.phone, next.stage, next.value, next.notes, now(), params.id,
  );
  if (b.stage && b.stage !== row.stage) {
    await run(env, 'INSERT INTO os_crm_activities (id, contact_id, kind, body, actor, created_at) VALUES (?,?,?,?,?,?)',
      id('act'), params.id, 'stage', `${row.stage} → ${b.stage}`, 'owner', now());
  }
  return json({ ok: true, contact: await first<any>(env, 'SELECT * FROM os_crm_contacts WHERE id=?', params.id) });
}

export async function contactActivities({ env, params }: Ctx) {
  const rows = await all<any>(env, 'SELECT * FROM os_crm_activities WHERE contact_id=? ORDER BY created_at DESC LIMIT 100', params.id);
  return json({ activities: rows });
}

export async function addActivity({ request, env, params }: Ctx) {
  const b = await body<any>(request);
  const text = str(b.body, 4000);
  if (!text) return fail('body required', 422);
  await run(env, 'INSERT INTO os_crm_activities (id, contact_id, kind, body, actor, created_at) VALUES (?,?,?,?,?,?)',
    id('act'), params.id, str(b.kind, 30) || 'note', text, str(b.actor, 60) || 'owner', now());
  return json({ ok: true });
}

// One click from a won deal to a real build task.
export async function contactToTask({ request, env, params }: Ctx) {
  const b = await body<any>(request).catch(() => ({} as any));
  const contact = await first<any>(env, 'SELECT * FROM os_crm_contacts WHERE id=?', params.id);
  if (!contact) return fail('contact not found', 404);
  const agent = await first<any>(env, 'SELECT id FROM os_agents WHERE slug=?', str(b.agent, 60) || 'product-manager');
  const created = await createTask(
    env,
    {
      title: str(b.title, 300) || `مشروع لـ ${contact.company || contact.name}`,
      detail: str(b.detail, 8000) || contact.notes || `العميل: ${contact.name} (${contact.company || '—'})`,
      department: 'product',
      agent_id: agent?.id || null,
      created_by: 'crm',
      source: 'crm',
    },
    { start: true, trigger: 'crm' },
  );
  await run(env, 'UPDATE os_crm_contacts SET task_id=?, updated_at=? WHERE id=?', created.task.id, now(), params.id);
  await run(env, 'INSERT INTO os_crm_activities (id, contact_id, kind, body, actor, created_at) VALUES (?,?,?,?,?,?)',
    id('act'), params.id, 'task', `task ${created.task.id}`, 'owner', now());
  return json({ ok: true, ...created }, 201);
}
