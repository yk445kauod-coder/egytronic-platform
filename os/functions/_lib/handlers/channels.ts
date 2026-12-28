// Channels are where the team actually talks: a human writes, the owning agent
// answers, and a session can report into a thread.
import { json, fail, body, id, now, str, type Env } from '../http';
import { all, first, run } from '../db';

type Ctx = { request: Request; env: Env; params: Record<string, string>; url: URL };

const SEED = [
  { slug: 'general', name: 'عام', topic: 'كل الشركة', kind: 'standing' },
  { slug: 'engineering', name: 'الهندسة', topic: 'بناء وتسليم', kind: 'standing' },
  { slug: 'design', name: 'التصميم', topic: 'هوية وواجهات', kind: 'standing' },
  { slug: 'sales', name: 'المبيعات', topic: 'عروض وعملاء', kind: 'standing' },
  { slug: 'war-room', name: 'غرفة العمليات', topic: 'مشاكل عاجلة', kind: 'standing' },
];

async function ensureSeed(env: Env) {
  const count = await first<{ n: number }>(env, 'SELECT COUNT(*) n FROM os_channels');
  if ((count?.n || 0) > 0) return;
  for (const c of SEED) {
    await run(env, 'INSERT INTO os_channels (id, slug, name, topic, kind, created_at) VALUES (?,?,?,?,?,?)',
      id('chn'), c.slug, c.name, c.topic, c.kind, now());
  }
}

export async function listChannels({ env }: Ctx) {
  await ensureSeed(env);
  const rows = await all<any>(env,
    `SELECT c.*, (SELECT COUNT(*) FROM os_channel_posts p WHERE p.channel_id=c.id) posts,
            (SELECT MAX(created_at) FROM os_channel_posts p WHERE p.channel_id=c.id) last_at
       FROM os_channels c ORDER BY c.slug`);
  return json({ channels: rows });
}

export async function channelPosts({ env, params, url }: Ctx) {
  const after = url.searchParams.get('after') || '';
  const rows = after
    ? await all<any>(env, 'SELECT * FROM os_channel_posts WHERE channel_id=? AND created_at>? ORDER BY created_at LIMIT 200', params.id, after)
    : await all<any>(env, 'SELECT * FROM os_channel_posts WHERE channel_id=? ORDER BY created_at DESC LIMIT 100', params.id);
  return json({ posts: after ? rows : rows.reverse() });
}

export async function postMessage({ request, env, params }: Ctx) {
  const b = await body<any>(request);
  const text = str(b.body, 8000);
  if (!text) return fail('body required', 422);
  await run(env, 'INSERT INTO os_channel_posts (id, channel_id, author_type, author, body, meta, created_at) VALUES (?,?,?,?,?,?,?)',
    id('post'), params.id, str(b.author_type, 20) || 'human', str(b.author, 60) || 'owner', text, JSON.stringify(b.meta || {}), now());
  // A human post can summon the owning agent: the channel's `agent` meta names it.
  const channel = await first<any>(env, 'SELECT * FROM os_channels WHERE id=?', params.id);
  const payload: any = { ok: true, channel: channel?.slug };
  if (b.ask_agent) {
    const agent = await first<any>(env, 'SELECT id, slug FROM os_agents WHERE slug=?', str(b.ask_agent, 60));
    if (agent) {
      const { createTask } = await import('./work');
      const created = await createTask(env, {
        title: `رد على #${channel?.slug}: ${text.slice(0, 80)}`,
        detail: `رسالة العميل في قناة #${channel?.slug}:\n\n${text}\n\nاكتب الرد المناسب وسلّمه.\n\n[channel:${channel?.id}]`,
        department: null,
        agent_id: agent.id,
        created_by: 'channel',
        source: 'channel',
      }, { start: true, trigger: 'channel' });
      payload.agent_reply_session = created.session_id;
      payload.agent = agent.slug;
    }
  }
  return json(payload, 201);
}
