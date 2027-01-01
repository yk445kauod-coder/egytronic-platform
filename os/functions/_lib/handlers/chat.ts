import { json, fail, now, id, safeJson, str, HttpError } from '../http';
import { all, first, run, audit } from '../db';
import { complete, extractJson, type LlmMessage } from '../llm';
import { createTask } from './work';
import type { Ctx } from './system';

type Route = {
  reply: string;
  intent?: string;
  agent?: string;
  title?: string;
  detail?: string;
  department?: string;
  outcome?: { title: string; criteria?: string[] } | null;
  tasks?: { title: string; agent?: string; department?: string; detail?: string }[];
  approval?: { title: string; summary?: string; risk?: string } | null;
};

const KEYWORDS: [RegExp, string][] = [
  [/تصميم|هوية|شعار|براند|design|brand|logo|ui|ux/i, 'designer'],
  [/واجهة|موقع|فرونت|react|next|frontend|landing/i, 'engineer-frontend'],
  [/باك|سيرفر|api|backend|database|قاعدة بيانات|d1|sql/i, 'engineer-backend'],
  [/تطبيق|full.?stack|نظام كامل|erp|crm|pos/i, 'engineer-fullstack'],
  [/اختبار|جودة|qa|test|bug|خطأ/i, 'qa'],
  [/نشر|deploy|devops|سيرفرات|github actions|ci/i, 'devops'],
  [/تسويق|سوشيال|محتوى|seo|marketing|content|إعلان/i, 'marketer'],
  [/عرض سعر|عميل|مبيعات|sales|lead|proposal|سعر/i, 'sales'],
  [/دعم|شكوى|support|ticket|مساعدة/i, 'support'],
  [/فاتورة|حساب|مالية|finance|invoice|ميزانية|تكلفة/i, 'finance'],
  [/تحليل|بيانات|data|analytics|تقرير|kpi/i, 'data-analyst'],
  [/توظيف|أداء|hr|موارد|فريق|توزيع/i, 'hr-ops'],
  [/منتج|ميزة|متطلبات|product|feature|roadmap|بريف/i, 'product-manager'],
  [/خطة|تنسيق|أولويات|chief|توزيع المهام/i, 'chief-of-staff'],
];

function heuristic(message: string): Route {
  let agent = 'product-manager';
  for (const [re, slug] of KEYWORDS) {
    if (re.test(message)) { agent = slug; break; }
  }
  const title = message.trim().split(/\n/)[0].slice(0, 90) || 'مهمة جديدة';
  return {
    reply: `تم استلام الطلب وتوجيهه إلى ${agent}. سأفتح جلسة تنفيذ وأعيد النتيجة للمراجعة.`,
    intent: 'task',
    agent,
    title,
    detail: message,
    tasks: [{ title, agent, detail: message }],
  };
}

type RouteInfo = { provider?: string; model?: string; parsed?: boolean; attempts?: string[]; error?: string; sample?: string };

async function routeWithLlm(env: any, message: string, history: LlmMessage[], agents: any[], skills: any[]): Promise<{ route: Route | null; info: RouteInfo }> {
  const roster = agents
    .filter((a) => a.slug !== 'my-kortix')
    .map((a) => `${a.slug}(${a.department})`)
    .join(', ');
  const skillList = skills.map((s) => s.slug).join(', ');
  const system = `أنت "My Kortix" — الموجّه (router) في Egytronic OS، شركة رقمية مصرية يديرها المالك Youssef Khamis Ibrahim وفريق من وكلاء AI.
مهمتك: فهم طلب المالك بالعربية أو الإنجليزية، ثم إمّا الإجابة، أو تحويله إلى مهام موزّعة على الوكلاء المناسبين.
الوكلاء المتاحون (slug(القسم)): ${roster}
المهارات: ${skillList}

أعد JSON فقط بهذا الشكل، بدون أي نص خارج الـ JSON:
{
  "reply": "رد مختصر بالعربية يشرح ما ستفعله",
  "intent": "task" | "question" | "status",
  "agent": "slug المسؤول الأساسي",
  "title": "عنوان المهمة",
  "detail": "تفاصيل التنفيذ والخطوات",
  "department": "القسم",
  "outcome": {"title": "النتيجة المرجوة", "criteria": ["معيار نجاح 1", "معيار 2"]} أو null,
  "tasks": [{"title": "...", "agent": "slug", "department": "...", "detail": "..."}],
  "approval": {"title": "...", "summary": "...", "risk": "low|medium|high"} أو null
}
قواعد: لا تخترع أسعاراً أو أرقاماً أو شهادات عملاء. إذا كان الطلب سؤالاً فقط اجعل tasks فارغة. استخدم 1-4 مهام كحد أقصى. كل مهمة يجب أن يكون agent فيها من القائمة.`;

  try {
    const result = await complete(env, {
      system,
      messages: [...history, { role: 'user', content: message }],
      json: true,
      timeoutMs: 30000,
    });
    const parsed = extractJson<Route>(result.text);
    if (!parsed || !parsed.reply) {
      return { route: null, info: { provider: result.provider, model: result.model, parsed: false, attempts: result.attempts, sample: result.text.slice(0, 400) } };
    }
    if (!Array.isArray(parsed.tasks)) parsed.tasks = [];
    return { route: parsed, info: { provider: result.provider, model: result.model, parsed: true, attempts: result.attempts } };
  } catch (e) {
    return { route: null, info: { error: (e instanceof Error ? e.message : String(e)).slice(0, 500) } };
  }
}

export async function chat({ request, env }: Ctx) {
  const b = await request.json().catch(() => ({}) as any) as any;
  const message = str(b.message || b.content || '', 6000).trim();
  if (!message) return fail('message required', 422);
  const conversation = str(b.conversation_id || 'main', 60);

  await run(
    env,
    `INSERT INTO os_messages (id, conversation_id, role, content, created_at) VALUES (?,?,?,?,?)`,
    id('msg'),
    conversation,
    'user',
    message,
    now(),
  );

  const [agents, skills, historyRows] = await Promise.all([
    all<any>(env, `SELECT * FROM os_agents WHERE status='active' ORDER BY department`),
    all<any>(env, `SELECT slug FROM os_skills`),
    all<any>(env, `SELECT role, content FROM os_messages WHERE conversation_id=? ORDER BY created_at DESC LIMIT 8`, conversation),
  ]);

  const history: LlmMessage[] = historyRows
    .slice(1)
    .reverse()
    .map((r) => ({ role: r.role === 'assistant' ? 'assistant' : 'user', content: r.content }));

  const routed = await routeWithLlm(env, message, history, agents, skills);
  let route = routed.route;
  let routedBy = 'llm';
  if (!route) {
    route = heuristic(message);
    routedBy = 'heuristic';
  }

  const bySlug = Object.fromEntries(agents.map((a) => [a.slug, a]));
  let outcomeId: string | null = null;
  if (route.outcome?.title) {
    outcomeId = id('out');
    const owner = bySlug[route.agent || ''] || bySlug['product-manager'];
    const verifier = bySlug['verifier'] || null;
    await run(
      env,
      `INSERT INTO os_outcomes (id, title, description, success_criteria, status, owner_agent_id, verifier_agent_id, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?)`,
      outcomeId,
      str(route.outcome.title, 300),
      message,
      JSON.stringify(route.outcome.criteria || []),
      'active',
      owner?.id || null,
      verifier?.id || null,
      now(),
      now(),
    );
  }

  const created: any[] = [];
  for (const item of (route.tasks || []).slice(0, 4)) {
    const agent = bySlug[item.agent || route.agent || ''] || bySlug['product-manager'] || null;
    const result = await createTask(
      env,
      {
        title: item.title || route.title || message.slice(0, 80),
        detail: item.detail || route.detail || message,
        department: item.department || route.department || agent?.department || null,
        agent_id: agent?.id || null,
        outcome_id: outcomeId,
        priority: 2,
        created_by: 'owner',
        source: 'chat',
      },
      { start: true, trigger: 'chat' },
    );
    created.push({
      id: result.task.id,
      title: result.task.title,
      agent: agent?.slug || null,
      agent_name: agent?.name_ar || null,
      session_id: result.session_id || null,
      dispatched: Boolean(result.dispatch?.ok),
    });
  }

  if (route.approval?.title) {
    const approvalId = id('apr');
    await run(
      env,
      `INSERT INTO os_approvals (id, kind, title, summary, risk, status, requested_by, created_at) VALUES (?,?,?,?,?,?,?,?)`,
      approvalId,
      'decision',
      str(route.approval.title, 300),
      str(route.approval.summary || '', 2000),
      str(route.approval.risk || 'low', 20),
      'pending',
      'my-kortix',
      now(),
    );
  }

  const reply = str(route.reply, 4000);
  await run(
    env,
    `INSERT INTO os_messages (id, conversation_id, role, content, agent_id, meta, created_at) VALUES (?,?,?,?,?,?,?)`,
    id('msg'),
    conversation,
    'assistant',
    reply,
    bySlug[route.agent || '']?.id || null,
    JSON.stringify({ routedBy, agent: route.agent || null, tasks: created.length, intent: route.intent || 'task' }),
    now(),
  );

  await audit(env, {
    actor: 'owner',
    action: 'chat.routed',
    resource_type: 'conversation',
    resource_id: conversation,
    detail: { routedBy, agent: route.agent, tasks: created.length },
  });

  return json({
    reply,
    routed_by: routedBy,
    router: routed.info,
    agent: route.agent || null,
    intent: route.intent || 'task',
    outcome_id: outcomeId,
    tasks: created,
  });
}

export async function messages({ env, url }: Ctx) {
  const conversation = url.searchParams.get('conversation') || 'main';
  const rows = await all(env, `SELECT * FROM os_messages WHERE conversation_id=? ORDER BY created_at ASC LIMIT 200`, conversation);
  return json({ messages: rows.map((r: any) => ({ ...r, meta: safeJson(r.meta, null) })) });
}

// Callback from the GitHub Actions agent runner. Records the run, moves the
// task forward, stores memory and raises an approval when the agent asks for one.
// Server-side completion for the Actions runner. The runner holds only a
// per-session run token, never a model key.
export async function llm({ request, env }: Ctx) {
  const b = await request.json().catch(() => ({}) as any) as any;
  const system = str(b.system || '', 8000);
  const input = Array.isArray(b.messages) ? b.messages : [];
  const messages: LlmMessage[] = input
    .slice(-10)
    .map((m: any) => ({ role: m?.role === 'assistant' ? 'assistant' : 'user', content: str(m?.content, 8000) }))
    .filter((m: LlmMessage) => m.content.trim().length > 0);
  if (!messages.length) return fail('messages required', 422);
  try {
    const res = await complete(env, { system, messages, timeoutMs: 60000 });
    return json({ text: res.text, provider: res.provider, model: res.model });
  } catch (e) {
    return fail(e instanceof Error ? e.message : 'all providers failed', 502, 'models_unavailable');
  }
}

export async function callback({ request, env, runSession }: Ctx) {
  let approvalId: string | null = null;
  const b = await request.json().catch(() => ({}) as any) as any;
  const sessionId = str(b.session_id, 80);
  if (!sessionId) return fail('session_id required', 422);
  if (runSession && runSession.id !== sessionId) return fail('run token does not match session', 403);
  const session = await first<any>(env, `SELECT * FROM os_sessions WHERE id=?`, sessionId);
  if (!session) return fail('session not found', 404);

  const status = str(b.status || 'completed', 20);
  const result = str(b.result || '', 20000);
  const log = str(b.log || '', 20000);

  await run(
    env,
    `UPDATE os_sessions SET status=?, result=?, log=?, tokens=?, ended_at=?, model=? WHERE id=?`,
    status === 'failed' ? 'failed' : 'completed',
    result,
    log,
    Number(b.tokens || 0) || 0,
    now(),
    str(b.model || session.model || '', 80) || null,
    sessionId,
  );

  if (session.task_id) {
    const nextStatus = status === 'failed' ? 'blocked' : 'review';
    await run(env, `UPDATE os_tasks SET status=?, updated_at=? WHERE id=?`, nextStatus, now(), session.task_id);
    if (b.outcome_id) await run(env, `UPDATE os_outcomes SET progress=MIN(100, progress+34), updated_at=? WHERE id=?`, now(), b.outcome_id);

    // A finished task lands in review, which means nothing unless someone is
    // asked. Ask here, once, so the delivery waits for a human instead of
    // sitting in a queue nobody opens.
    if (status !== 'failed' && !b.approval?.title) {
      const open = await first<any>(env, `SELECT id FROM os_approvals WHERE task_id=? AND status='pending'`, session.task_id);
      if (!open) {
        const task = await first<any>(env, `SELECT title FROM os_tasks WHERE id=?`, session.task_id);
        const aprId = id('apr');
        await run(
          env,
          `INSERT INTO os_approvals (id, kind, title, summary, risk, status, requested_by, task_id, created_at) VALUES (?,?,?,?,?,?,?,?,?)`,
          aprId,
          'delivery',
          str(`تسليم: ${task?.title || 'مهمة'}`, 300),
          str(result || '', 3000),
          'low',
          'pending',
          str(b.agent || session.agent_slug || 'agent', 80),
          session.task_id,
          now(),
        );
        await audit(env, { action: 'approval.requested', resource_type: 'approval', resource_id: aprId, detail: { task_id: session.task_id } });
        approvalId = aprId;
      }
    }
  }

  for (const doc of Array.isArray(b.memory) ? b.memory.slice(0, 10) : []) {
    const path = str(doc.path || `memory/${sessionId}.md`, 200);
    await run(
      env,
      `INSERT INTO os_memory (id, path, title, content, tags, author, updated_at) VALUES (?,?,?,?,?,?,?)
       ON CONFLICT(path) DO UPDATE SET content=excluded.content, title=excluded.title, tags=excluded.tags, updated_at=excluded.updated_at`,
      id('mem'),
      path,
      str(doc.title || path, 200),
      str(doc.content || '', 20000),
      JSON.stringify(doc.tags || []),
      str(b.agent || 'agent', 80),
      now(),
    );
  }

  if (b.approval?.title) {
    approvalId = id('apr');
    await run(
      env,
      `INSERT INTO os_approvals (id, kind, title, summary, risk, status, requested_by, task_id, created_at) VALUES (?,?,?,?,?,?,?,?,?)`,
      approvalId,
      'change',
      str(b.approval.title, 300),
      str(b.approval.summary || '', 4000),
      str(b.approval.risk || 'medium', 20),
      'pending',
      str(b.agent || 'agent', 80),
      session.task_id || null,
      now(),
    );
  }

  await audit(env, {
    actor: str(b.agent || 'agent', 80),
    action: `session.${status}`,
    resource_type: 'session',
    resource_id: sessionId,
    detail: { provider: b.provider || null, tokens: b.tokens || 0, approval: approvalId },
  });

  return json({ ok: true, session_id: sessionId, approval_id: approvalId });
}
