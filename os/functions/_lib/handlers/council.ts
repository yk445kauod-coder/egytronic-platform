import { json, fail, now, id, str } from '../http';
import { all, first, run, audit } from '../db';
import { complete, extractJson } from '../llm';
import { startSession, type Ctx } from './system';
import { buildSite } from '../site_builder';

const SEATS = [
  { slug: 'chief-of-staff', brief: 'نسّق بين الأقسام: من المسؤول عن ماذا، وما المخاطر.' },
  { slug: 'product-manager', brief: 'حدّد النتيجة (Outcome) ومعايير القبول.' },
  { slug: 'cto', brief: 'قل هل الخطة قابلة للتنفيذ تقنياً وما تحتاجه.' },
];

// One room, one conversation: every seat speaks in order, then the PM writes the
// plan. Nothing executes until the owner approves it.
export async function convene({ request, env }: Ctx) {
  const b = (await request.json().catch(() => ({}))) as any;
  const briefText = str(b.brief || '', 4000).trim();
  if (!briefText) return fail('brief required', 422);

  const rows = await all<any>(env, `SELECT id, slug, name_ar, name_en, role FROM os_agents WHERE status='active'`);
  const byslug = new Map<string, any>(rows.map((r) => [r.slug, { ...r, label: r.name_ar || r.name_en || r.slug }]));

  const statements: { agent: string; role: string; text: string }[] = [];
  let thread = `البريف من المالك:\n${briefText}`;

  for (const seat of SEATS) {
    const agent = byslug.get(seat.slug);
    if (!agent) continue;
    const res = await complete(env, {
      system: `أنت ${agent.label} — ${agent.role} في استوديو Egytronic. ${seat.brief}\nاكتب ٣ جمل كحد أقصى، عربي مباشر، بلا مقدمات ولا قوائم.`,
      messages: [{ role: 'user', content: thread }],
      prefer: 'gemini',
      timeoutMs: 25000,
    });
    const text = String(res.text || '').trim().slice(0, 500);
    if (!text) continue;
    statements.push({ agent: agent.label, role: agent.role || '', text });
    thread += `\n\n${agent.label}: ${text}`;
  }

  const planned = await complete(env, {
    system: `أنت مدير المنتج في Egytronic. حوّل النقاش إلى خطة تنفيذ نهائية.
أعد JSON فقط:
{"outcome":"جملة واحدة","criteria":["معيار قابل للقياس"],"tasks":[{"title":"","department":"engineering|design|marketing|support|finance","detail":"","capability":"website|app|design|content|analysis"}]}
من ٣ إلى ٥ مهام، كل مهمة تُنفَّذ في جلسة واحدة.`,
    messages: [{ role: 'user', content: thread }],
    json: true,
    prefer: 'gemini',
    timeoutMs: 45000,
  });

  const plan = (extractJson(planned.text) || {}) as any;
  const criteria: string[] = Array.isArray(plan.criteria) ? plan.criteria.map(String).slice(0, 6) : [];
  const tasks: any[] = Array.isArray(plan.tasks) ? plan.tasks.slice(0, 5) : [];
  if (!tasks.length) return fail('المجلس لم يخرج بخطة — أعد المحاولة بصياغة أوضح.', 502);

  const outcomeId = id('out');
  await run(
    env,
    `INSERT INTO os_outcomes (id, title, description, success_criteria, status, created_at, updated_at) VALUES (?,?,?,?,?,?,?)`,
    outcomeId,
    str(plan.outcome || briefText.slice(0, 120), 200),
    briefText,
    JSON.stringify(criteria),
    'awaiting_approval',
    now(),
    now(),
  );

  for (const t of tasks) {
    await run(
      env,
      `INSERT INTO os_tasks (id, title, detail, status, priority, department, created_by, source, capability, outcome_id, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
      id('tsk'),
      str(t.title || 'مهمة', 200),
      str(t.detail || '', 1000),
      'todo',
      2,
      str(t.department || 'engineering', 40),
      'council',
      'council',
      str(t.capability || 'website', 40),
      outcomeId,
      now(),
      now(),
    );
  }

  await audit(env, { action: 'council.convened', resource_type: 'outcome', resource_id: outcomeId, detail: { seats: statements.length, tasks: tasks.length } });
  return json({ ok: true, outcome_id: outcomeId, statements, plan: { outcome: plan.outcome || '', criteria, tasks } }, 201);
}

export async function approve({ env, params }: Ctx) {
  const outcomeId = params.id;
  const outcome = await first<any>(env, `SELECT * FROM os_outcomes WHERE id=?`, outcomeId);
  if (!outcome) return fail('not found', 404);
  if (outcome.status === 'approved') return fail('already approved', 409);

  const tasks = await all<any>(env, `SELECT * FROM os_tasks WHERE outcome_id=? ORDER BY created_at`, outcomeId);
  const started: any[] = [];
  for (const t of tasks) {
    const agent = await first<any>(
      env,
      `SELECT id FROM os_agents WHERE department=? ORDER BY CASE WHEN slug LIKE 'lead-%' THEN 0 ELSE 1 END LIMIT 1`,
      t.department,
    );
    await run(env, `UPDATE os_tasks SET status='queued', agent_id=?, updated_at=? WHERE id=?`, agent?.id ?? null, now(), t.id);
    const s: any = await startSession(env, agent?.id ?? null, t.id, 'council');
    const entry: any = { task: t.title, session_id: s.session_id, dispatch: s.dispatch };

    // A website task is not done when a session ends: it is done when there is a
    // URL. The page is built here, so approval produces a site, not a note.
    if (String(t.capability || '') === 'website') {
      try {
        const site = await buildSite(env, `${t.title}\n${t.detail || ''}`, { title: t.title });
        await run(env, `UPDATE os_tasks SET site_url=?, status='done', updated_at=? WHERE id=?`, site.url, now(), t.id);
        entry.site_url = site.url;
        entry.site_bytes = site.bytes;
      } catch (e) {
        entry.site_error = e instanceof Error ? e.message : String(e);
      }
    }
    started.push(entry);
  }
  await run(env, `UPDATE os_outcomes SET status='approved', updated_at=? WHERE id=?`, now(), outcomeId);
  await audit(env, { action: 'council.approved', resource_type: 'outcome', resource_id: outcomeId, detail: { sessions: started.length } });
  return json({ ok: true, outcome_id: outcomeId, started });
}

export async function listCouncil({ env }: Ctx) {
  const outcomes = await all<any>(env, `SELECT * FROM os_outcomes ORDER BY created_at DESC LIMIT 12`);
  const out = [];
  for (const o of outcomes) {
    const tasks = await all<any>(env, `SELECT id, title, status, department, capability FROM os_tasks WHERE outcome_id=? ORDER BY created_at`, o.id);
    out.push({ ...o, criteria: JSON.parse(o.success_criteria || '[]'), tasks });
  }
  return json({ outcomes: out });
}
