// The execution layer: a session is a real process that calls tools, writes
// files and reports every step, not a chat that describes work it never did.
import { json, fail, body, id, now, str, int, safeJson, HttpError, type Env } from '../http';
import { all, first, run, audit } from '../db';
import { startSession } from './system';

type Ctx = { request: Request; env: Env; params: Record<string, string>; url: URL; runSession?: { id: string } | null };

const MAX_FILE = 220_000;
const MAX_FILES = 80;

async function nextSeq(env: Env, sessionId: string): Promise<number> {
  const row = await first<{ n: number | null }>(env, 'SELECT MAX(seq) n FROM os_events WHERE session_id=?', sessionId);
  return (row?.n || 0) + 1;
}

export async function emit(env: Env, sessionId: string, kind: string, payload: unknown, agent?: string) {
  await run(
    env,
    'INSERT INTO os_events (id, session_id, seq, kind, agent, payload, created_at) VALUES (?,?,?,?,?,?,?)',
    id('evt'), sessionId, await nextSeq(env, sessionId), kind, agent || null, JSON.stringify(payload ?? {}).slice(0, 20000), now(),
  );
}

function mimeFor(path: string): string {
  const ext = path.split('.').pop()?.toLowerCase() || '';
  return {
    html: 'text/html; charset=utf-8', htm: 'text/html; charset=utf-8',
    css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8',
    json: 'application/json; charset=utf-8', svg: 'image/svg+xml', md: 'text/markdown; charset=utf-8',
    txt: 'text/plain; charset=utf-8', csv: 'text/csv; charset=utf-8', sql: 'text/plain; charset=utf-8',
    xml: 'application/xml; charset=utf-8', webmanifest: 'application/manifest+json',
  }[ext] || 'text/plain; charset=utf-8';
}

function safePath(value: unknown): string {
  const p = String(value || '').replace(/\\/g, '/').replace(/^\/+/, '').trim();
  if (!p || p.includes('..') || p.length > 200) throw new HttpError('invalid path', 422);
  return p;
}

async function sessionContext(env: Env, sessionId: string) {
  const s = await first<any>(
    env,
    `SELECT s.*, a.slug agent_slug, a.name_ar, a.name_en, a.role, a.department, t.title, t.detail, t.capability
       FROM os_sessions s LEFT JOIN os_agents a ON a.id=s.agent_id LEFT JOIN os_tasks t ON t.id=s.task_id
      WHERE s.id=?`,
    sessionId,
  );
  if (!s) throw new HttpError('session not found', 404);
  return s;
}

/* ── tools ─────────────────────────────────────────────────────────────── */

async function writeFile(env: Env, s: any, args: any) {
  const path = safePath(args.path);
  const content = String(args.content ?? '');
  if (content.length > MAX_FILE) throw new HttpError('file too large', 413);
  const existing = await first<{ n: number }>(env, 'SELECT COUNT(*) n FROM os_artifacts WHERE session_id=?', s.id);
  if ((existing?.n || 0) >= MAX_FILES && !(await first(env, 'SELECT id FROM os_artifacts WHERE session_id=? AND path=?', s.id, path))) {
    throw new HttpError(`file limit ${MAX_FILES} reached`, 429);
  }
  await run(env, 'DELETE FROM os_artifacts WHERE session_id=? AND path=?', s.id, path);
  await run(
    env,
    'INSERT INTO os_artifacts (id, session_id, task_id, path, content, mime, bytes, author, created_at) VALUES (?,?,?,?,?,?,?,?,?)',
    id('art'), s.id, s.task_id || null, path, content, mimeFor(path), content.length, str(args.author, 60) || s.agent_slug || 'agent', now(),
  );
  await emit(env, s.id, 'file', { path, bytes: content.length, author: str(args.author, 60) || s.agent_slug }, str(args.author, 60) || s.agent_slug);
  return { path, bytes: content.length, written: true };
}

async function readFile(env: Env, s: any, args: any) {
  const path = safePath(args.path);
  const row = await first<any>(env, 'SELECT content, bytes FROM os_artifacts WHERE session_id=? AND path=?', s.id, path);
  if (!row) return { path, exists: false, content: '' };
  return { path, exists: true, bytes: row.bytes, content: String(row.content).slice(0, 30000) };
}

async function listFiles(env: Env, s: any) {
  const rows = await all<any>(env, 'SELECT path, bytes, mime FROM os_artifacts WHERE session_id=? ORDER BY path', s.id);
  return { files: rows, count: rows.length };
}

const PRIVATE_HOST = [
  /^localhost$/i, /\.local$/i, /\.internal$/i, /\.home\.arpa$/i,
  /^127\./, /^10\./, /^192\.168\./, /^169\.254\./, /^172\.(1[6-9]|2\d|3[01])\./,
  /^\[?::1\]?$/, /^\[?f[cd][0-9a-f]{2}:/i, /^\[?fe80:/i, /^\[?::ffff:/i,
];

// 2130706433, 0x7f000001 and 017700000001 are all 127.0.0.1 to the resolver.
function privateHost(hostname: string): boolean {
  return PRIVATE_HOST.some((re) => re.test(hostname)) || /^(0x[0-9a-f]+|\d+)$/i.test(hostname);
}

async function httpGet(_env: Env, _s: any, args: any) {
  let target: URL;
  try { target = new URL(String(args.url || '')); } catch { throw new HttpError('invalid url', 422); }

  // Following redirects inside fetch means the hop is taken before it can be
  // checked, so each hop is checked first and followed by hand.
  for (let hop = 0; hop <= 3; hop++) {
    if (target.protocol !== 'https:') throw new HttpError('https only', 422);
    if (target.username || target.password) throw new HttpError('credentials in url', 422);
    if (privateHost(target.hostname)) throw new HttpError('host not allowed', 403);

    const res = await fetch(target.toString(), {
      headers: { 'user-agent': 'egytronic-agent' },
      redirect: 'manual',
      signal: AbortSignal.timeout(12000),
    });
    const location = res.headers.get('location');
    if ([301, 302, 303, 307, 308].includes(res.status) && location) {
      target = new URL(location, target);
      continue;
    }
    const text = (await res.text()).slice(0, 200_000);
    return { status: res.status, url: target.toString(), content: text };
  }
  throw new HttpError('too many redirects', 422);
}

// An agent reads pages from the open web, so its prompt can be steered by a
// stranger. It may look at the work, never at the keys: these tables hold
// password hashes, API tokens and the VAPID private key.
const OFF_LIMITS =
  /\b(app_secrets|integration_keys|os_settings|cl_owners?|cl_login_fails|push_subs|settings|member_sessions|members|oauth_clients|oauth_codes|oauth_tokens|webhooks|webhook_deliveries|sqlite_master|sqlite_schema|sqlite_temp_master)\b/i;

function assertReadOnly(sql: string) {
  if (!/^\s*(select|with|pragma|explain)\b/i.test(sql)) throw new HttpError('read-only sql only', 422);
  if (/;\s*\S/.test(sql.replace(/;\s*$/, ''))) throw new HttpError('single statement only', 422);
  if (OFF_LIMITS.test(sql)) throw new HttpError('that table is not available to agents', 403);
}

async function sqlQuery(env: Env, _s: any, args: any) {
  const q = String(args.sql || '');
  assertReadOnly(q);
  const rows = await all(env, q);
  return { rows: rows.slice(0, 200), count: rows.length };
}

async function delegate(env: Env, s: any, args: any) {
  const slug = str(args.agent, 60);
  const agent = await first<any>(env, 'SELECT id, slug, department FROM os_agents WHERE slug=?', slug);
  if (!agent) return { ok: false, error: `unknown agent ${slug}` };
  const taskId = id('tsk');
  await run(
    env,
    `INSERT INTO os_tasks (id, title, detail, status, priority, department, agent_id, created_by, source, capability, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
    taskId, str(args.title, 300) || 'مهمة فرعية', str(args.detail, 8000), 'todo', 2,
    agent.department, agent.id, s.agent_slug || 'agent', 'delegation', str(args.capability, 40) || s.capability || null, now(), now(),
  );
  const started: any = await startSession(env, agent.id, taskId, `delegated:${s.agent_slug}`);
  await emit(env, s.id, 'delegate', { to: agent.slug, task_id: taskId, session_id: started.session_id, title: str(args.title, 200) });
  return { ok: true, task_id: taskId, session_id: started.session_id, agent: agent.slug, dispatched: Boolean(started.dispatch?.ok) };
}

async function planTasks(env: Env, s: any, args: any) {
  const list = Array.isArray(args.tasks) ? args.tasks.slice(0, 12) : [];
  const created: any[] = [];
  for (const item of list) {
    const slug = str(item.agent, 60);
    const agent = await first<any>(env, 'SELECT id, department FROM os_agents WHERE slug=?', slug);
    const taskId = id('tsk');
    await run(
      env,
      `INSERT INTO os_tasks (id, title, detail, status, priority, department, agent_id, created_by, source, capability, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
      taskId, str(item.title, 300) || 'مهمة', str(item.detail, 8000), 'todo', int(item.priority, 2),
      agent?.department || null, agent?.id || null, s.agent_slug || 'planner', 'plan', str(item.capability, 40) || null, now(), now(),
    );
    created.push({ task_id: taskId, agent: slug, title: str(item.title, 120) });
  }
  await emit(env, s.id, 'plan', { tasks: created });
  return { ok: true, created };
}

const TOOLS: Record<string, (env: Env, s: any, args: any) => Promise<unknown>> = {
  write_file: writeFile,
  read_file: readFile,
  list_files: listFiles,
  http_get: httpGet,
  sql: sqlQuery,
  delegate,
  plan: planTasks,
};

export const TOOL_NAMES = Object.keys(TOOLS);

/* ── routes ────────────────────────────────────────────────────────────── */

export async function runTool({ request, env, runSession }: Ctx) {
  if (!runSession) return fail('run token required', 401);
  const b = await body<any>(request);
  const name = str(b.tool, 40);
  const fn = TOOLS[name];
  if (!fn) return fail(`unknown tool ${name}`, 404);
  const session = await sessionContext(env, runSession.id);
  const started = Date.now();
  try {
    const result = await fn(env, session, b.args || {});
    await emit(env, session.id, 'tool', { tool: name, args: brief(b.args), ok: true, ms: Date.now() - started, result: brief(result) });
    return json({ ok: true, tool: name, result });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    await emit(env, session.id, 'tool', { tool: name, args: brief(b.args), ok: false, error: message, ms: Date.now() - started });
    return json({ ok: false, tool: name, error: message }, 200);
  }
}

export async function runEvent({ request, env, runSession }: Ctx) {
  if (!runSession) return fail('run token required', 401);
  const b = await body<any>(request);
  await emit(env, runSession.id, str(b.kind, 30) || 'text', b.payload ?? { text: b.text }, str(b.agent, 60) || undefined);
  return json({ ok: true });
}

export async function runFinish({ request, env, runSession }: Ctx) {
  if (!runSession) return fail('run token required', 401);
  const b = await body<any>(request);
  const session = await sessionContext(env, runSession.id);
  const status = str(b.status, 20) || 'completed';
  await run(env, 'UPDATE os_sessions SET status=?, ended_at=? WHERE id=?', status, now(), session.id);
  if (session.task_id) {
    await run(env, 'UPDATE os_tasks SET status=?, updated_at=? WHERE id=?', status === 'completed' ? 'review' : 'blocked', now(), session.task_id);
  }
  const summary = str(b.summary, 4000);
  await emit(env, session.id, 'done', { status, summary });

  // A session started from a channel replies in that channel, so the
  // conversation closes where the human opened it.
  const marker = String(session.detail || '').match(/\[channel:(chn_[a-z0-9]+)\]/);
  if (marker && status === 'completed') {
    const channelId = marker[1];
    const body = summary || 'تم التنفيذ.';
    await run(
      env,
      'INSERT INTO os_channel_posts (id, channel_id, author_type, author, body, meta, created_at) VALUES (?,?,?,?,?,?,?)',
      id('post'), channelId, 'agent', session.agent_slug || 'agent', body.slice(0, 8000),
      JSON.stringify({ session_id: session.id, task_id: session.task_id }), now(),
    );
    await emit(env, session.id, 'posted', { channel_id: channelId });
  }

  return json({ ok: true });
}

export async function saveReview({ request, env, runSession }: Ctx) {
  if (!runSession) return fail('run token required', 401);
  const b = await body<any>(request);
  const session = await sessionContext(env, runSession.id);
  const rows = Array.isArray(b.reviews) ? b.reviews.slice(0, 6) : [];
  for (const r of rows) {
    await run(
      env,
      'INSERT INTO os_reviews (id, session_id, task_id, lens, reviewer, verdict, score, notes, created_at) VALUES (?,?,?,?,?,?,?,?,?)',
      id('rev'), session.id, session.task_id || null, str(r.lens, 40) || 'quality', str(r.reviewer, 60) || 'council',
      str(r.verdict, 20) || 'pass', int(r.score, 0), str(r.notes, 6000), now(),
    );
  }
  const verdicts = rows.map((r: any) => r.verdict);
  const passed = verdicts.length > 0 && verdicts.every((v: string) => v === 'pass');
  if (session.task_id) {
    await run(env, 'UPDATE os_tasks SET status=?, updated_at=? WHERE id=?', passed ? 'review' : 'changes', now(), session.task_id);
  }
  await emit(env, session.id, 'review', { reviews: rows, passed });
  return json({ ok: true, passed });
}

export async function sessionEvents({ env, params, url }: Ctx) {
  const after = int(url.searchParams.get('after'), 0);
  const rows = await all<any>(
    env,
    'SELECT seq, kind, agent, payload, created_at FROM os_events WHERE session_id=? AND seq>? ORDER BY seq LIMIT 400',
    params.id, after,
  );
  const session = await first<any>(env, 'SELECT status, model, kind, task_id FROM os_sessions WHERE id=?', params.id);
  const artifacts = await all<any>(env, 'SELECT path, bytes, mime FROM os_artifacts WHERE session_id=? ORDER BY path', params.id);
  const reviews = await all<any>(env, 'SELECT lens, reviewer, verdict, score, notes FROM os_reviews WHERE session_id=? ORDER BY created_at', params.id);
  return json({
    session,
    events: rows.map((r) => ({ ...r, payload: safeJson(r.payload, {}) })),
    artifacts,
    reviews,
  });
}

export async function sessionArtifact({ env, params }: Ctx) {
  const path = safePath(params.rest);
  const row = await first<any>(env, 'SELECT content, mime, bytes FROM os_artifacts WHERE session_id=? AND path=?', params.sid, path);
  if (!row) return fail('file not found', 404);
  return json({ path, mime: row.mime, bytes: row.bytes, content: row.content });
}

// Generated sites are untrusted. `sandbox` in the CSP header gives the document
// an opaque origin even when opened directly, so generated JS cannot read the
// workspace key out of localStorage.
export async function preview({ env, params }: Ctx) {
  const path = safePath(params.rest || 'index.html');
  const row = await first<any>(env, 'SELECT content, mime FROM os_artifacts WHERE session_id=? AND path=?', params.sid, path);
  if (!row) {
    const index = await first<any>(env, "SELECT content, mime FROM os_artifacts WHERE session_id=? AND path='index.html'", params.sid);
    if (!index) return new Response('not found', { status: 404 });
    return new Response(index.content, { headers: previewHeaders(index.mime) });
  }
  return new Response(row.content, { headers: previewHeaders(row.mime) });
}

function previewHeaders(mime: string) {
  return {
    'content-type': mime,
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    'content-security-policy':
      "sandbox allow-scripts; default-src 'none'; img-src data: https:; style-src 'unsafe-inline' data:; script-src 'unsafe-inline'; font-src data: https:; connect-src 'none'; form-action 'none'",
  };
}

export async function startTaskRun({ request, env, params }: Ctx) {
  const b = await body<any>(request).catch(() => ({} as any));
  const task = await first<any>(env, 'SELECT * FROM os_tasks WHERE id=?', params.id);
  if (!task) return fail('task not found', 404);
  const agentId = b.agent_id || task.agent_id;
  const started: any = await startSession(env, agentId, task.id, str(b.trigger, 40) || 'manual');
  return json({ ok: true, session_id: started.session_id, dispatch: started.dispatch });
}

// Webby: a builder task with a capability (site, store, mobile, admin...).
export async function webbyBuild({ request, env }: Ctx) {
  const b = await body<any>(request);
  const brief = str(b.brief || b.title, 6000);
  if (!brief) return fail('brief required', 422);
  const capability = str(b.capability, 40) || 'website';
  const agentId = b.agent_id || (await first<any>(env, 'SELECT id FROM os_agents WHERE slug=?', 'webby'))?.id || null;
  const taskId = id('tsk');
  await run(
    env,
    `INSERT INTO os_tasks (id, title, detail, status, priority, department, agent_id, created_by, source, capability, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
    taskId,
    str(b.title || brief.slice(0, 120), 300),
    brief,
    'todo',
    1,
    'engineering',
    agentId,
    'owner',
    'webby',
    capability,
    now(),
    now(),
  );
  const started: any = await startSession(env, agentId, taskId, 'webby');
  return json({ ok: true, task_id: taskId, session_id: started.session_id, dispatch: started.dispatch, capability }, 201);
}

function brief(value: unknown, max = 400) {
  const text = JSON.stringify(value ?? null);
  return text && text.length > max ? `${text.slice(0, max)}…` : text;
}
