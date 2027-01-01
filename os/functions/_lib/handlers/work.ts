import { json, fail, now, id, safeJson, str, int, bool } from '../http';
import { all, first, run, audit } from '../db';
import { startSession } from './system';
import type { Ctx } from './system';

export type TaskInput = {
  title: string;
  detail?: string;
  department?: string | null;
  agent_id?: string | null;
  priority?: number;
  outcome_id?: string | null;
  created_by?: string;
  source?: string;
  status?: string;
};

export async function createTask(
  env: any,
  input: TaskInput,
  opts: { start?: boolean; trigger?: string } = {},
): Promise<{ task: any; session_id?: string; dispatch?: any }> {
  const taskId = id('tsk');
  const status = input.status || 'todo';
  await run(
    env,
    `INSERT INTO os_tasks (id, title, detail, status, priority, department, agent_id, outcome_id, created_by, source, position, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    taskId,
    str(input.title, 300) || 'مهمة',
    str(input.detail || '', 8000),
    status,
    int(input.priority, 2),
    input.department || null,
    input.agent_id || null,
    input.outcome_id || null,
    input.created_by || 'owner',
    input.source || 'ui',
    0,
    now(),
    now(),
  );
  const task = await first<any>(env, `SELECT * FROM os_tasks WHERE id=?`, taskId);
  await audit(env, {
    actor: input.created_by || 'owner',
    action: 'task.created',
    resource_type: 'task',
    resource_id: taskId,
    detail: { title: task?.title, agent_id: input.agent_id, source: input.source || 'ui' },
  });
  if (!opts.start) return { task };
  const started = await startSession(env, input.agent_id || null, taskId, opts.trigger || 'ui');
  const fresh = await first<any>(env, `SELECT * FROM os_tasks WHERE id=?`, taskId);
  return { task: fresh, ...started };
}

export async function listTasks({ env, url }: Ctx) {
  const status = url.searchParams.get('status');
  const department = url.searchParams.get('department');
  const agent = url.searchParams.get('agent');
  const q = url.searchParams.get('q');
  const limit = Math.min(Number(url.searchParams.get('limit') || 200), 500);
  const where: string[] = [];
  const args: unknown[] = [];
  if (status && status !== 'all') { where.push('t.status=?'); args.push(status); }
  if (department && department !== 'all') { where.push('t.department=?'); args.push(department); }
  if (agent && agent !== 'all') { where.push('t.agent_id=?'); args.push(agent); }
  if (q) { where.push('(t.title LIKE ? OR t.detail LIKE ?)'); args.push(`%${q}%`, `%${q}%`); }
  const sql = `SELECT t.*, a.name_ar AS agent_name_ar, a.name_en AS agent_name_en, a.slug AS agent_slug, o.title AS outcome_title
               FROM os_tasks t LEFT JOIN os_agents a ON a.id=t.agent_id LEFT JOIN os_outcomes o ON o.id=t.outcome_id
               ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
               ORDER BY CASE t.status WHEN 'in_progress' THEN 0 WHEN 'review' THEN 1 WHEN 'todo' THEN 2 WHEN 'blocked' THEN 3 ELSE 4 END,
                        t.priority ASC, t.created_at DESC LIMIT ?`;
  const rows = await all(env, sql, ...args, limit);
  return json({ tasks: rows });
}

export async function getTask({ env, params }: Ctx) {
  const row = await first<any>(
    env,
    `SELECT t.*, a.name_ar AS agent_name_ar, a.name_en AS agent_name_en, a.slug AS agent_slug
     FROM os_tasks t LEFT JOIN os_agents a ON a.id=t.agent_id WHERE t.id=?`,
    params.id,
  );
  if (!row) return fail('task not found', 404);
  const sessions = await all(env, `SELECT * FROM os_sessions WHERE task_id=? ORDER BY created_at DESC`, params.id);
  return json({ task: row, sessions });
}

export async function patchTask({ request, env, params }: Ctx) {
  const b = await request.json().catch(() => ({}) as any) as any;
  const row = await first<any>(env, `SELECT * FROM os_tasks WHERE id=?`, params.id);
  if (!row) return fail('task not found', 404);
  const allowed = ['title', 'detail', 'status', 'priority', 'department', 'agent_id', 'outcome_id', 'position', 'due_at'];
  const fields: string[] = [];
  const values: unknown[] = [];
  for (const key of allowed) {
    if (key in b) {
      fields.push(`${key}=?`);
      values.push(key === 'priority' || key === 'position' ? int(b[key], 2) : b[key] === null ? null : str(b[key], 8000));
    }
  }
  if (!fields.length) return fail('nothing to update', 422);
  fields.push('updated_at=?');
  values.push(now(), row.id);
  await run(env, `UPDATE os_tasks SET ${fields.join(', ')} WHERE id=?`, ...values);
  await audit(env, {
    action: 'task.updated',
    resource_type: 'task',
    resource_id: row.id,
    detail: { from: row.status, to: b.status ?? row.status, fields: Object.keys(b) },
  });
  const updated = await first<any>(env, `SELECT * FROM os_tasks WHERE id=?`, row.id);
  return json({ task: updated });
}

export async function createTaskRoute({ request, env }: Ctx) {
  const b = await request.json().catch(() => ({}) as any) as any;
  if (!b.title) return fail('title required', 422);
  let agentId = b.agent_id || null;
  if (!agentId && b.agent) {
    const a = await first<any>(env, `SELECT id FROM os_agents WHERE slug=?`, b.agent);
    agentId = a?.id || null;
  }
  const created = await createTask(
    env,
    { ...b, agent_id: agentId },
    { start: Boolean(b.start ?? true), trigger: b.trigger || 'api' },
  );
  return json({ ok: true, ...created }, 201);
}

export async function listSessions({ env, url }: Ctx) {
  const status = url.searchParams.get('status');
  const limit = Math.min(Number(url.searchParams.get('limit') || 100), 300);
  const rows = await all(
    env,
    `SELECT s.*, a.name_ar AS agent_name_ar, a.name_en AS agent_name_en, a.slug AS agent_slug, t.title AS task_title
     FROM os_sessions s LEFT JOIN os_agents a ON a.id=s.agent_id LEFT JOIN os_tasks t ON t.id=s.task_id
     ${status && status !== 'all' ? 'WHERE s.status=?' : ''}
     ORDER BY s.created_at DESC LIMIT ?`,
    ...(status && status !== 'all' ? [status, limit] : [limit]),
  );
  return json({ sessions: rows });
}

export async function getSession({ env, params }: Ctx) {
  const row = await first<any>(
    env,
    `SELECT s.*, a.name_ar AS agent_name_ar, a.name_en AS agent_name_en, t.title AS task_title
     FROM os_sessions s LEFT JOIN os_agents a ON a.id=s.agent_id LEFT JOIN os_tasks t ON t.id=s.task_id WHERE s.id=?`,
    params.id,
  );
  if (!row) return fail('session not found', 404);
  return json({ session: row });
}

export async function listOutcomes({ env }: Ctx) {
  const rows = await all(
    env,
    `SELECT o.*, a.name_ar AS owner_ar, a.name_en AS owner_en, v.name_ar AS verifier_ar, v.name_en AS verifier_en
     FROM os_outcomes o LEFT JOIN os_agents a ON a.id=o.owner_agent_id LEFT JOIN os_agents v ON v.id=o.verifier_agent_id
     ORDER BY o.updated_at DESC`,
  );
  return json({ outcomes: rows.map((r: any) => ({ ...r, success_criteria: safeJson(r.success_criteria, []) })) });
}

export async function createOutcome({ request, env }: Ctx) {
  const b = await request.json().catch(() => ({}) as any) as any;
  if (!b.title) return fail('title required', 422);
  const outcomeId = id('out');
  const owner = b.owner_agent_id || (await first<any>(env, `SELECT id FROM os_agents WHERE slug=?`, b.owner || 'product-manager'))?.id || null;
  const verifier = b.verifier_agent_id || (await first<any>(env, `SELECT id FROM os_agents WHERE slug=?`, b.verifier || 'verifier'))?.id || null;
  await run(
    env,
    `INSERT INTO os_outcomes (id, title, description, success_criteria, status, owner_agent_id, verifier_agent_id, client, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?)`,
    outcomeId,
    str(b.title, 300),
    str(b.description || '', 4000),
    JSON.stringify(b.success_criteria || []),
    str(b.status || 'active', 20),
    owner,
    verifier,
    str(b.client || '', 120) || null,
    now(),
    now(),
  );
  await audit(env, { action: 'outcome.created', resource_type: 'outcome', resource_id: outcomeId, detail: { title: b.title } });
  return json({ id: outcomeId }, 201);
}

export async function patchOutcome({ request, env, params }: Ctx) {
  const b = await request.json().catch(() => ({}) as any) as any;
  const row = await first<any>(env, `SELECT * FROM os_outcomes WHERE id=?`, params.id);
  if (!row) return fail('outcome not found', 404);
  const fields: string[] = [];
  const values: unknown[] = [];
  for (const key of ['title', 'description', 'status', 'client']) if (key in b) { fields.push(`${key}=?`); values.push(str(b[key], 4000)); }
  if ('success_criteria' in b) { fields.push('success_criteria=?'); values.push(JSON.stringify(b.success_criteria)); }
  if ('progress' in b) { fields.push('progress=?'); values.push(Math.max(0, Math.min(100, int(b.progress, row.progress)))); }
  if ('verified' in b) { fields.push('verified=?'); values.push(bool(b.verified) ? 1 : 0); }
  if (!fields.length) return fail('nothing to update', 422);
  fields.push('updated_at=?');
  values.push(now(), row.id);
  await run(env, `UPDATE os_outcomes SET ${fields.join(', ')} WHERE id=?`, ...values);
  await audit(env, {
    actor: 'owner',
    action: bool(b.verified) ? 'outcome.verified' : 'outcome.updated',
    resource_type: 'outcome',
    resource_id: row.id,
    detail: { fields: Object.keys(b) },
  });
  const updated = await first<any>(env, `SELECT * FROM os_outcomes WHERE id=?`, row.id);
  return json({ outcome: { ...updated, success_criteria: safeJson(updated!.success_criteria, []) } });
}

export async function listApprovals({ env, url }: Ctx) {
  const status = url.searchParams.get('status') || 'all';
  const rows = await all(
    env,
    `SELECT * FROM os_approvals ${status !== 'all' ? 'WHERE status=?' : ''} ORDER BY CASE status WHEN 'pending' THEN 0 ELSE 1 END, created_at DESC LIMIT 200`,
    ...(status !== 'all' ? [status] : []),
  );
  return json({ approvals: rows });
}

export async function createApproval({ request, env }: Ctx) {
  const b = await request.json().catch(() => ({}) as any) as any;
  if (!b.title) return fail('title required', 422);
  const approvalId = id('apr');
  await run(
    env,
    `INSERT INTO os_approvals (id, kind, title, summary, risk, status, requested_by, task_id, created_at)
     VALUES (?,?,?,?,?,?,?,?,?)`,
    approvalId,
    str(b.kind || 'change', 30),
    str(b.title, 300),
    str(b.summary || '', 4000),
    str(b.risk || 'low', 20),
    'pending',
    str(b.requested_by || 'agent', 80),
    b.task_id || null,
    now(),
  );
  await audit(env, { action: 'approval.requested', resource_type: 'approval', resource_id: approvalId, detail: { title: b.title, risk: b.risk } });
  return json({ id: approvalId }, 201);
}

export async function decideApproval({ request, env, params }: Ctx) {
  const b = await request.json().catch(() => ({}) as any) as any;
  const decision = str(b.decision || b.status, 20);
  if (!['approved', 'rejected'].includes(decision)) return fail('decision must be approved|rejected', 422);
  const row = await first<any>(env, `SELECT * FROM os_approvals WHERE id=?`, params.id);
  if (!row) return fail('approval not found', 404);
  if (row.status !== 'pending') return fail('approval already decided', 409);
  await run(
    env,
    `UPDATE os_approvals SET status=?, decided_by=?, decision_note=?, decided_at=? WHERE id=?`,
    decision,
    str(b.by || 'owner', 80),
    str(b.note || '', 2000),
    now(),
    row.id,
  );
  // Approval is what closes a task: the agent's work is done, the human says
  // yes, and the task stops asking. Rejection is not a dead end either — the
  // note goes back to the same agent as a new run, because retyping the
  // feedback into a new task is exactly the work this screen exists to remove.
  if (row.task_id && decision === 'approved') {
    await run(env, `UPDATE os_tasks SET status='done', updated_at=? WHERE id=?`, now(), row.task_id);
  }
  if (row.task_id && decision === 'rejected') {
    const note = str(b.note || '', 2000).trim();
    const task = await first<any>(env, `SELECT * FROM os_tasks WHERE id=?`, row.task_id);
    if (task) {
      const detail = note ? `${task.detail || ''}\n\nملاحظة المالك: ${note}`.trim().slice(0, 8000) : task.detail;
      await run(env, `UPDATE os_tasks SET detail=?, status='in_progress', updated_at=? WHERE id=?`, detail, now(), task.id);
      if (b.rerun !== false) {
        await startSession(env, task.agent_id, task.id, 'rework');
      }
    }
  }
  await audit(env, { actor: str(b.by || 'owner', 80), action: `approval.${decision}`, resource_type: 'approval', resource_id: row.id, detail: { note: b.note || null } });
  const updated = await first<any>(env, `SELECT * FROM os_approvals WHERE id=?`, row.id);
  return json({ approval: updated });
}

export async function listSwarms({ env }: Ctx) {
  const rows = await all(env, `SELECT * FROM os_swarms ORDER BY created_at DESC`);
  return json({ swarms: rows.map((r: any) => ({ ...r, agent_ids: safeJson(r.agent_ids, []), task_ids: safeJson(r.task_ids, []) })) });
}

// A swarm fans one objective out to several agents in parallel: one task and
// one session per agent, all linked back to the swarm.
export async function createSwarm({ request, env }: Ctx) {
  const b = await request.json().catch(() => ({}) as any) as any;
  if (!b.objective) return fail('objective required', 422);
  let slugs: string[] = Array.isArray(b.agents) ? b.agents : [];
  if (!slugs.length) slugs = ['product-manager', 'designer', 'engineer-fullstack', 'qa'];
  const swarmId = id('swm');
  const agentIds: string[] = [];
  const taskIds: string[] = [];
  for (const slug of slugs.slice(0, 8)) {
    const agent = await first<any>(env, `SELECT * FROM os_agents WHERE slug=?`, slug);
    if (!agent) continue;
    agentIds.push(agent.id);
    const created = await createTask(
      env,
      {
        title: `${b.name || 'Swarm'}: ${slug}`,
        detail: `${b.objective}\n\nAgent: ${agent.name_en} — ${agent.role}`,
        department: agent.department,
        agent_id: agent.id,
        priority: int(b.priority, 2),
        created_by: 'owner',
        source: `swarm:${swarmId}`,
      },
      { start: true, trigger: 'swarm' },
    );
    taskIds.push(created.task.id);
  }
  await run(
    env,
    `INSERT INTO os_swarms (id, name, objective, agent_ids, task_ids, status, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)`,
    swarmId,
    str(b.name || 'Swarm', 160),
    str(b.objective, 4000),
    JSON.stringify(agentIds),
    JSON.stringify(taskIds),
    'running',
    now(),
    now(),
  );
  await audit(env, { action: 'swarm.started', resource_type: 'swarm', resource_id: swarmId, detail: { agents: slugs, tasks: taskIds.length } });
  return json({ id: swarmId, agents: agentIds.length, tasks: taskIds }, 201);
}

export async function listTriggers({ env }: Ctx) {
  const rows = await all(
    env,
    `SELECT t.*, a.name_ar AS agent_name_ar, a.name_en AS agent_name_en, a.slug AS agent_slug
     FROM os_triggers t LEFT JOIN os_agents a ON a.id=t.agent_id ORDER BY t.slug`,
  );
  return json({ triggers: rows });
}

export async function createTrigger({ request, env }: Ctx) {
  const b = await request.json().catch(() => ({}) as any) as any;
  const slug = str(b.slug || b.name || '', 60).toLowerCase().replace(/[^a-z0-9-]+/g, '-');
  if (!slug) return fail('slug required', 422);
  const agent = b.agent_id || (await first<any>(env, `SELECT id FROM os_agents WHERE slug=?`, b.agent || 'chief-of-staff'))?.id || null;
  const triggerId = id('trg');
  await run(
    env,
    `INSERT INTO os_triggers (id, slug, name, type, cron, event_key, agent_id, prompt, session_mode, enabled, created_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
    triggerId,
    slug,
    str(b.name || slug, 160),
    str(b.type || 'cron', 20),
    str(b.cron || '', 60) || null,
    str(b.event_key || '', 120) || null,
    agent,
    str(b.prompt || '', 4000),
    str(b.session_mode || 'new', 20),
    b.enabled === false ? 0 : 1,
    now(),
  );
  await audit(env, { action: 'trigger.created', resource_type: 'trigger', resource_id: triggerId, detail: { slug, cron: b.cron } });
  return json({ id: triggerId, slug }, 201);
}

export async function patchTrigger({ request, env, params }: Ctx) {
  const b = await request.json().catch(() => ({}) as any) as any;
  const row = await first<any>(env, `SELECT * FROM os_triggers WHERE slug=? OR id=?`, params.slug, params.slug);
  if (!row) return fail('trigger not found', 404);
  if ('enabled' in b) await run(env, `UPDATE os_triggers SET enabled=? WHERE id=?`, bool(b.enabled) ? 1 : 0, row.id);
  if ('cron' in b) await run(env, `UPDATE os_triggers SET cron=? WHERE id=?`, str(b.cron, 60), row.id);
  await audit(env, { action: 'trigger.updated', resource_type: 'trigger', resource_id: row.id, detail: b });
  const updated = await first<any>(env, `SELECT * FROM os_triggers WHERE id=?`, row.id);
  return json({ trigger: updated });
}

export async function runTrigger({ env, params }: Ctx) {
  const t = await first<any>(env, `SELECT * FROM os_triggers WHERE slug=? OR id=?`, params.slug, params.slug);
  if (!t) return fail('trigger not found', 404);
  const created = await createTask(
    env,
    { title: t.name, detail: t.prompt, agent_id: t.agent_id, source: `trigger:${t.slug}`, created_by: 'owner' },
    { start: true, trigger: `manual:${t.slug}` },
  );
  await run(env, `UPDATE os_triggers SET last_fired_at=?, last_status=?, runs=runs+1 WHERE id=?`, now(), 'manual', t.id);
  return json({ ok: true, ...created });
}

/** The company definition that apply_company.py wrote — the metaverse reads it. */
export async function getCompany({ env }: Ctx) {
  let saved: any = null;
  try {
    const row = await first<any>(env, "select value from os_settings where key='company'");
    if (row?.value) saved = JSON.parse(row.value);
  } catch {
    saved = null;
  }

  const names: Record<string, string> = {
    leadership: "القيادة", product: "المنتج", engineering: "الهندسة", design: "التصميم",
    marketing: "التسويق", sales: "المبيعات", support: "الدعم", finance: "المالية",
    data: "البيانات", governance: "الحكم والمراجعة",
  };

  let slugs: string[] = Array.isArray(saved?.departments) ? saved.departments : [];
  if (!slugs.length) {
    const rows = await all<any>(env, "select distinct department as slug from os_agents where department is not null");
    slugs = (rows || []).map((r: any) => String(r.slug));
  }

  return json({
    ok: true,
    company: {
      name: saved?.company?.name || "Egytronic",
      departments: slugs.map((slug) => ({ slug, name: names[slug] || slug })),
      brand: saved?.brand || { accent: "#FF6A00", ground: "#000000" },
      policy: saved?.policy || {},
      models: saved?.models || {},
    },
  });
}
