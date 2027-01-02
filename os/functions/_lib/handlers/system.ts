import type { Env } from '../http';
import { json, fail, now, id, safeJson, str, token, HttpError } from '../http';
import { all, first, run, audit } from '../db';
import { dispatchAgent } from '../github';
import { probe } from '../llm';
import { maybeDigest } from '../digest';

type Ctx = { request: Request; env: Env; params: Record<string, string>; url: URL; runSession?: { id: string } | null };

export async function health({ env }: Ctx) {
  let db = 'down';
  try {
    await first(env, 'SELECT 1 AS ok');
    db = 'up';
  } catch {
    db = 'down';
  }
  // The door screen names the company's size, so the count comes from the
  // company rather than from a number someone typed into a template.
  let counts = { agents: 0, templates: 0, products: 0 };
  if (db === 'up') {
    const row = await first<any>(
      env,
      `SELECT (SELECT COUNT(*) FROM os_agents) agents,
              (SELECT COUNT(*) FROM os_templates) templates,
              (SELECT COUNT(*) FROM os_products) products`,
    ).catch(() => null);
    if (row) counts = { agents: row.agents, templates: row.templates, products: row.products };
  }

  const tickRow = db === 'up'
    ? await first<any>(env, `SELECT value FROM os_settings WHERE key='last_tick'`).catch(() => null)
    : null;
  const [tickAt, tickSource] = String(tickRow?.value || '').split('|');

  return json({
    ok: db === 'up',
    service: 'egytronic-os',
    db,
    schedule: tickAt ? { last_tick: tickAt, by: tickSource || 'unknown' } : null,
    counts,
    time: now(),
    models: (env.MODEL_CHAIN || '').split(',').filter(Boolean),
    repo: env.GITHUB_REPO || null,
    dispatch: Boolean(env.GITHUB_TOKEN),
  });
}

export async function state({ env }: Ctx) {
  const [counts, byStatus, byDept, recentAudit, liveSessions, pendingApprovals, outcomes, catalog] = await Promise.all([
    first<any>(
      env,
      `SELECT
        (SELECT COUNT(*) FROM os_agents WHERE status='active') AS agents,
        (SELECT COUNT(*) FROM os_tasks WHERE status NOT IN ('done')) AS tasks_open,
        (SELECT COUNT(*) FROM os_tasks WHERE status='done') AS tasks_done,
        (SELECT COUNT(*) FROM os_sessions WHERE status IN ('queued','running')) AS sessions_live,
        (SELECT COUNT(*) FROM os_sessions) AS sessions_total,
        (SELECT COUNT(*) FROM os_approvals WHERE status='pending') AS approvals_pending,
        (SELECT COUNT(*) FROM os_products) AS products,
        (SELECT COUNT(*) FROM os_templates) AS templates,
        (SELECT COUNT(*) FROM os_outcomes WHERE status IN ('active','verifying')) AS outcomes_active`,
    ),
    all(env, `SELECT status, COUNT(*) AS n FROM os_tasks GROUP BY status`),
    all(env, `SELECT department, COUNT(*) AS n FROM os_tasks GROUP BY department ORDER BY n DESC`),
    all(env, `SELECT id, actor, action, resource_type, resource_id, created_at FROM os_audit ORDER BY created_at DESC LIMIT 12`),
    all(env, `SELECT s.id, s.status, s.trigger, s.model, s.created_at, s.started_at, a.name_ar, a.name_en, a.slug, t.title AS task
              FROM os_sessions s LEFT JOIN os_agents a ON a.id=s.agent_id LEFT JOIN os_tasks t ON t.id=s.task_id
              ORDER BY s.created_at DESC LIMIT 8`),
    all(env, `SELECT id, title, risk, kind, created_at FROM os_approvals WHERE status='pending' ORDER BY created_at DESC LIMIT 6`),
    all(env, `SELECT id, title, status, progress, verified FROM os_outcomes ORDER BY updated_at DESC LIMIT 5`),
    first<any>(env, `SELECT (SELECT COUNT(*) FROM os_templates WHERE license_class='permissive') AS permissive, (SELECT COUNT(*) FROM os_templates WHERE license_class<>'permissive') AS restricted`),
  ]);

  return json({
    counts: counts || {},
    tasks_by_status: byStatus,
    departments: byDept,
    recent_audit: recentAudit,
    sessions: liveSessions,
    approvals: pendingApprovals,
    outcomes,
    catalog,
    model_chain: (env.MODEL_CHAIN || '').split(',').filter(Boolean),
    repo: env.GITHUB_REPO || null,
    generated_at: now(),
  });
}

export async function models({ env, url }: Ctx) {
  const rows = await all(env, `SELECT id, name, env, models, priority, enabled FROM os_providers ORDER BY priority ASC`);
  const providers = rows.map((r: any) => ({ ...r, models: safeJson(r.models, []) }));
  if (url.searchParams.get('probe') === '1') {
    return json({ providers, probes: await probe(env) });
  }
  return json({ providers });
}

const CRON_FIELD = (spec: string, value: number): boolean =>
  spec.split(',').some((part) => {
    const [range, stepRaw] = part.split('/');
    const step = stepRaw ? Number(stepRaw) : 1;
    if (range === '*') return value % step === 0;
    const [a, b] = range.split('-').map(Number);
    if (Number.isNaN(a)) return false;
    if (b === undefined) return value === a;
    return value >= a && value <= b && (value - a) % step === 0;
  });

export function cronMatches(expr: string, d: Date): boolean {
  const parts = expr.trim().split(/\s+/);
  if (parts.length !== 5) return false;
  const [m, h, dom, mon, dow] = parts;
  return (
    CRON_FIELD(m, d.getUTCMinutes()) &&
    CRON_FIELD(h, d.getUTCHours()) &&
    CRON_FIELD(dom, d.getUTCDate()) &&
    CRON_FIELD(mon, d.getUTCMonth() + 1) &&
    CRON_FIELD(dow, d.getUTCDay())
  );
}

async function startSession(env: Env, agentId: string | null, taskId: string | null, trigger: string) {
  const agent = agentId ? await first<any>(env, `SELECT * FROM os_agents WHERE id=?`, agentId) : null;
  const sessionId = id('ses');
  const runToken = token();
  await run(
    env,
    `INSERT INTO os_sessions (id, agent_id, task_id, status, trigger, model, run_token, kind, created_at) VALUES (?,?,?,?,?,?,?,?,?)`,
    sessionId,
    agentId,
    taskId,
    'queued',
    trigger,
    agent ? `${agent.provider}/${agent.model}` : null,
    runToken,
    agent?.slug === 'webby' ? 'builder' : 'task',
    now(),
  );
  if (taskId) await run(env, `UPDATE os_tasks SET session_id=?, status='in_progress', updated_at=? WHERE id=?`, sessionId, now(), taskId);
  const task = taskId ? await first<any>(env, `SELECT * FROM os_tasks WHERE id=?`, taskId) : null;

  // The whole run context travels in the dispatch payload, so the Actions job
  // needs no workspace key and no model key.
  let skills: { slug: string; body: string }[] = [];
  if (agent) {
    const slugs = safeJson<string[]>(agent.skills, []).slice(0, 6);
    if (slugs.length) {
      const rows = await all<any>(env, `SELECT slug, body FROM os_skills WHERE slug IN (${slugs.map(() => '?').join(',')})`, ...slugs);
      skills = rows.map((r) => ({ slug: r.slug, body: String(r.body).slice(0, 2600) }));
    }
  }

  // GitHub caps client_payload at 10 top-level properties, so the task travels
  // as one nested object instead of being flattened.
  const dispatch = await dispatchAgent(env, {
    session_id: sessionId,
    run_token: runToken,
    task_id: taskId,
    agent_slug: agent?.slug || null,
    prompt: agent?.prompt || null,
    skills,
    task: {
      title: task?.title || trigger,
      detail: task?.detail || null,
      department: task?.department || agent?.department || null,
      role: agent?.role || null,
      capability: (task as any)?.capability || null,
      kind: agent?.slug === 'webby' ? 'builder' : 'task',
      // stays inside `task`: client_payload is capped at 10 top-level keys
      mcp: agent?.slug === 'webby' ? ['filesystem'] : [],
    },
  });
  await run(env, `UPDATE os_sessions SET status=?, log=? WHERE id=?`, dispatch.ok ? 'running' : 'queued', dispatch.detail || null, sessionId);
  if (dispatch.ok) await run(env, `UPDATE os_sessions SET started_at=? WHERE id=?`, now(), sessionId);
  await audit(env, {
    actor: 'cron',
    action: dispatch.ok ? 'session.dispatched' : 'session.queued',
    resource_type: 'session',
    resource_id: sessionId,
    detail: dispatch,
  });
  return { session_id: sessionId, dispatch };
}

// Cron tick: fires due cron triggers, then drains the todo queue.
export async function tick({ env, request, url }: Ctx) {
  const at = new Date();
  // ?digest=1 speaks the morning message now, so the notification can be tested
  // without waiting for 09:00 Cairo.
  const forceDigest = url?.searchParams.get('digest') === '1';
  const fired: unknown[] = [];
  const triggers = await all<any>(env, `SELECT * FROM os_triggers WHERE enabled=1 AND type='cron'`);
  for (const t of triggers) {
    if (!t.cron || !cronMatches(t.cron, at)) continue;
    if (t.last_fired_at && t.last_fired_at.slice(0, 16) === now().slice(0, 16)) continue;
    const taskId = id('tsk');
    await run(
      env,
      `INSERT INTO os_tasks (id, title, detail, status, priority, department, agent_id, created_by, source, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
      taskId,
      t.name,
      t.prompt,
      'todo',
      2,
      null,
      t.agent_id,
      `trigger:${t.slug}`,
      `trigger:${t.slug}`,
      now(),
      now(),
    );
    const started = await startSession(env, t.agent_id, taskId, `cron:${t.slug}`);
    await run(env, `UPDATE os_triggers SET last_fired_at=?, last_status=?, runs=runs+1 WHERE id=?`, now(), started.dispatch.ok ? 'dispatched' : 'queued', t.id);
    fired.push({ trigger: t.slug, ...started });
  }

  const queued = await all<any>(env, `SELECT * FROM os_tasks WHERE status='todo' AND (session_id IS NULL OR session_id='') ORDER BY priority ASC, created_at ASC LIMIT 3`);
  const drained: unknown[] = [];
  for (const task of queued) {
    const started = await startSession(env, task.agent_id, task.id, 'queue');
    drained.push({ task: task.id, ...started });
  }

  await housekeeping(env, at).catch(() => null);
  const digest = await maybeDigest(env, at, forceDigest).catch((e) => ({ error: e instanceof Error ? e.message : String(e) }));

  // Who rang the bell matters: Cloudflare's own cron is the schedule, a GitHub
  // job or a human is the fallback, and the health page names the last one.
  const source = (request?.headers.get('x-cron-source') || 'manual').slice(0, 40);
  await run(
    env,
    `INSERT OR REPLACE INTO os_settings (key, value, updated_at) VALUES ('last_tick', ?, datetime('now'))`,
    `${at.toISOString()}|${source}`,
  ).catch(() => null);

  return json({ ok: true, at: at.toISOString(), source, fired, drained, digest });
}

export async function dispatch({ request, env }: Ctx) {
  const { task_id } = await (request.json().catch(() => ({})) as any);
  if (!task_id) return fail('task_id required', 422);
  const task = await first<any>(env, `SELECT * FROM os_tasks WHERE id=?`, task_id);
  if (!task) return fail('task not found', 404);
  const started = await startSession(env, task.agent_id, task.id, 'manual');
  return json({ ok: true, ...started });
}

export async function auditList({ env, url }: Ctx) {
  const limit = Math.min(Number(url.searchParams.get('limit') || 100), 500);
  const rows = await all(
    env,
    `SELECT id, actor, action, resource_type, resource_id, detail, ip, created_at FROM os_audit ORDER BY created_at DESC LIMIT ?`,
    limit,
  );
  return json({ events: rows.map((r: any) => ({ ...r, detail: safeJson(r.detail, null) })) });
}

// Company-as-code: the whole org rendered as a kortix.yaml-shaped document.
export async function config({ env }: Ctx) {
  const [agents, skills, connectors, triggers] = await Promise.all([
    all<any>(env, `SELECT * FROM os_agents ORDER BY department, slug`),
    all<any>(env, `SELECT slug, name_en, category FROM os_skills ORDER BY category`),
    all<any>(env, `SELECT slug, name, provider_type, transport, url, risk FROM os_connectors ORDER BY slug`),
    all<any>(env, `SELECT slug, name, type, cron, event_key, enabled FROM os_triggers ORDER BY slug`),
  ]);

  const doc = {
    project: { name: 'Egytronic', owner: 'Youssef Khamis Ibrahim', brand: 'orange-on-black', locale: 'ar-EG' },
    default_agent: 'my-kortix',
    builtin_agents: { my_kortix: true },
    skills: Object.fromEntries(skills.map((s: any) => [s.slug, `skills/${s.slug}`])),
    connectors: connectors.map((c: any) => ({ slug: c.slug, name: c.name, provider: c.provider_type, transport: c.transport, url: c.url, policies: [{ match: '*', action: c.risk === 'destructive' ? 'require_approval' : 'always_run' }] })),
    triggers: triggers.map((t: any) => ({ slug: t.slug, name: t.name, type: t.type, cron: t.cron || undefined, event: t.event_key || undefined, enabled: Boolean(t.enabled) })),
    agents: Object.fromEntries(
      agents.map((a: any) => [
        a.slug,
        {
          title: a.name_en,
          description: a.role,
          department: a.department,
          reports_to: a.reports_to,
          model: `${a.provider}/${a.model}`,
          prompt_file: `agents/${a.slug}.md`,
          tools: safeJson(a.tools, []),
          skills: safeJson(a.skills, []),
          connectors: safeJson(a.connectors, []),
          kortix_permissions: safeJson(a.permissions, []),
        },
      ]),
    ),
  };

  return json({ json: doc, yaml: toYaml(doc) });
}

function scalar(value: unknown): string {
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  const s = String(value);
  return /^[A-Za-z0-9_./@+=-]+$/.test(s) ? s : JSON.stringify(s);
}

function toYaml(value: unknown, indent = 0): string {
  const pad = '  '.repeat(indent);
  if (Array.isArray(value)) {
    if (!value.length) return '[]';
    return value
      .map((v) =>
        v && typeof v === 'object' && !Array.isArray(v)
          ? `${pad}- ${toYaml(v, indent + 1).trimStart()}`
          : `${pad}- ${scalar(v)}`,
      )
      .join('\n');
  }
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>).filter(([, v]) => v !== undefined);
    if (!entries.length) return '{}';
    return entries
      .map(([k, v]) => {
        if (v && typeof v === 'object') {
          const empty = Array.isArray(v) ? v.length === 0 : Object.keys(v as object).length === 0;
          if (empty) return `${pad}${k}: ${Array.isArray(v) ? '[]' : '{}'}`;
          return `${pad}${k}:\n${toYaml(v, indent + 1)}`;
        }
        return `${pad}${k}: ${scalar(v)}`;
      })
      .join('\n');
  }
  return scalar(value);
}

export { startSession };
export type { Ctx };

/** Whether a task would actually run if you created one right now. The page
 *  asks this instead of guessing from a green task list. */
export async function loop({ env }: Ctx) {
  const last = await first<any>(
    env,
    `SELECT id, status, agent_id, task_id, created_at FROM os_sessions ORDER BY created_at DESC LIMIT 1`,
  );
  return json({
    github_repo: env.GITHUB_REPO || null,
    dispatch_ready: Boolean(env.GITHUB_REPO && env.GITHUB_TOKEN),
    last_session: last || null,
  });
}


/** Tables that only grow because they measure time: keep two days of shop
 *  traffic and one day of failed logins, once a day, not on every tick. */
async function housekeeping(env: Env, at: Date) {
  const day = at.toISOString().slice(0, 10);
  const last = await first<any>(env, `SELECT value FROM os_settings WHERE key='housekeep'`);
  if (last?.value === day) return;
  await run(env, `DELETE FROM sh_hits WHERE ts < datetime('now','-2 days')`);
  await run(env, `DELETE FROM cl_login_fails WHERE ts < datetime('now','-1 day')`);
  await run(env, `INSERT OR REPLACE INTO os_settings (key, value, updated_at) VALUES ('housekeep', ?, datetime('now'))`, day);
}

/** The morning message on demand: same builder the tick uses, no clock. */
export async function digestRun({ env }: Ctx) {
  const result = await maybeDigest(env, new Date(), true);
  return json({ ok: true, ...(result || { sent: [] }) });
}
