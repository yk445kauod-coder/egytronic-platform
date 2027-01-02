#!/usr/bin/env node
// The workspace API, not the shop: the key gate, the org it exposes, one task
// through its lifecycle, and the doors that must stay shut for a run token.
// Needs OS_KEY (the run token route is the only thing that can be checked
// without starting a real agent run).
//
//   OS_KEY=… node scripts/smoke-core.mjs
import { readFileSync } from 'node:fs';

const env = { ...process.env };
if (!env.OS_KEY) {
  try {
    for (const line of readFileSync('/workspace/.egytronic.env', 'utf8').split('\n')) {
      const m = line.match(/^\s*(?:export\s+)?OS_KEY=(.*)$/);
      if (m) env.OS_KEY = m[1].trim().replace(/^["']|["']$/g, '');
    }
  } catch { /* not every machine has the file */ }
}
const BASE = (env.BASE || 'https://egytronic-os.pages.dev').replace(/\/$/, '');
const KEY = env.OS_KEY || '';

let failed = 0;
const check = (label, ok, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? '✓' : '✗'} ${label}${detail ? ' — ' + detail : ''}`);
};

const call = async (method, path, payload, headers = {}) => {
  const res = await fetch(BASE + path, {
    method,
    headers: { 'user-agent': 'egytronic-smoke', 'content-type': 'application/json', ...headers },
    body: payload === undefined ? undefined : JSON.stringify(payload),
  });
  const text = await res.text();
  let body = {};
  try { body = JSON.parse(text); } catch { body = { raw: text.slice(0, 200) }; }
  return { status: res.status, body, text };
};
const keyed = (method, path, payload) => call(method, path, payload, KEY ? { 'x-os-key': KEY } : {});

const main = async () => {
  if (!KEY) {
    console.log('OS_KEY is not set — the gate checks need it, skipping');
    process.exit(1);
  }

  const health = await call('GET', '/api/health');
  check('health is open', health.status === 200);

  const bypass = await call('GET', '/api/agents');
  check('agents are shut without the key', bypass.status === 401, `status ${bypass.status}`);
  const wrong = await call('GET', '/api/agents', undefined, { 'x-os-key': 'wrong-key-of-the-right-length' });
  check('a wrong key is refused', wrong.status === 401, `status ${wrong.status}`);

  const agents = await keyed('GET', '/api/agents');
  const list = agents.body.agents || [];
  check('agents open with the key', agents.status === 200 && list.length >= 12, `${list.length} agents`);
  check('the key never comes back in a body', !agents.text.includes(KEY));

  const departments = new Set(list.map((a) => String(a.department)));
  for (const d of ['leadership', 'product', 'engineering', 'design', 'marketing', 'sales', 'support', 'finance', 'data']) {
    check(`department ${d} is staffed`, departments.has(d));
  }
  const withModel = list.filter((a) => String(a.model || '').length > 0).length;
  check('every agent names a model', withModel === list.length, `${withModel}/${list.length}`);

  const config = await keyed('GET', '/api/config');
  check('company-as-code renders', config.status === 200 && Boolean(config.body.json?.agents) && Boolean(config.body.yaml));
  check('company-as-code carries no key', !config.text.includes(KEY));

  // ---- one task through its life -----------------------------------------
  const title = `SMOKE ${new Date().toISOString()}`;
  const created = await keyed('POST', '/api/tasks', { title, detail: 'checked by scripts/smoke-core.mjs', department: 'engineering', start: false });
  const taskId = created.body.task?.id || created.body.id || '';
  check('task created', created.status === 201 && /^tsk_/.test(taskId), taskId || JSON.stringify(created.body).slice(0, 80));

  if (taskId) {
    const got = await keyed('GET', `/api/tasks/${taskId}`);
    check('task reads back', got.status === 200 && (got.body.task?.title === title || got.body.task?.id === taskId));

    const moved = await keyed('PATCH', `/api/tasks/${taskId}`, { status: 'cancelled' });
    check('task changes stage', moved.status === 200, `status ${moved.status}`);

    const bad = await keyed('PATCH', '/api/tasks/tsk_nope', { status: 'todo' });
    check('an unknown task is a 404', bad.status === 404);

    const audit = await keyed('GET', '/api/audit?limit=50');
    check('the change is in the audit trail', audit.status === 200 && JSON.stringify(audit.body).includes(taskId));
  }

  // ---- doors that must stay shut -----------------------------------------
  const fake = 'x'.repeat(40);
  const callback = await call('POST', '/api/callback', { ok: true }, { 'x-run-token': fake });
  check('a made-up run token opens nothing', callback.status === 401, `status ${callback.status}`);
  const tool = await call('POST', '/api/run/tool', { tool: 'sql', args: { sql: 'SELECT * FROM cl_owners' } }, { 'x-run-token': fake });
  check('a made-up run token cannot run sql', tool.status === 401, `status ${tool.status}`);
  const tick = await call('POST', '/api/cron/tick', {});
  check('the tick needs its secret', tick.status === 401, `status ${tick.status}`);
  const unknown = await keyed('GET', '/api/nope');
  check('unknown routes answer 404', unknown.status === 404 && unknown.body.code === 'not_found');
  const preview = await keyed('GET', '/api/preview/ses_nothing/index.html');
  check('preview of a missing session is 404', preview.status === 404, `status ${preview.status}`);

  console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
  process.exit(failed ? 1 : 0);
};

main().catch((e) => { console.error(e); process.exit(1); });
