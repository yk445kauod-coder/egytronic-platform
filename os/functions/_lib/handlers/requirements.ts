import { all, first, run } from '../db';
import { complete } from '../llm';
import { fail, json, str, id } from '../http';
import type { Ctx } from './system';

// Intake. A conversation, not a form: the customer talks, this agent asks for
// the missing pieces, and when it has enough it writes requirements.md itself.
const INTAKE = `أنت مستشار منتجات رقمي في Egytronic وبتكلم صاحب نشاط صغير في مصر.
هدفك تحوّل الكلام لملف requirements.md.
اسأل سؤال أو سؤالين بس في كل رد، قصير ومحدد. متسألش عن حاجة اتقالت.
لازم تعرف: اسم النشاط، نوعه، الخدمات أو المنتجات وأسعارها، المدينة والموبايل، الجمهور، الستايل، والهدف (حجز/بيع/عرض).
لما تكفي، اكتب سطر لوحده: <<REQUIREMENTS>>
وبعده Markdown بالشكل ده بالحرف:
# اسم النشاط
## الوصف
## الجمهور
## الخدمات والأسعار
| الخدمة | السعر |
## الأقسام المطلوبة
## الستايل
## الاتصال
ممنوع تخترع سعر أو خدمة مش موجودة. لو ناقص اكتب "غير محدد".`;

export async function chat({ env, request }: Ctx) {
  const b = (await request.json().catch(() => ({}))) as any;
  const history = Array.isArray(b.messages) ? b.messages.slice(-20) : [];
  const messages = history
    .filter((m: any) => m && (m.role === 'user' || m.role === 'assistant'))
    .map((m: any) => ({ role: m.role as 'user' | 'assistant', content: str(m.content, 6000) }));
  if (!messages.length) return fail('محتاج رسالة', 422);

  let reply = '';
  try {
    const res = await complete(env, { system: INTAKE, messages, prefer: 'gemini', timeoutMs: 30000 });
    reply = res.text;
  } catch (e) {
    return fail(e instanceof Error ? e.message : String(e), 502, 'chat_failed');
  }

  const marker = reply.indexOf('<<REQUIREMENTS>>');
  if (marker === -1) return json({ ok: true, reply, ready: false });

  const talk = reply.slice(0, marker).trim();
  const markdown = reply.slice(marker + '<<REQUIREMENTS>>'.length).trim();
  if (markdown.length < 80) return json({ ok: true, reply, ready: false });

  const title = (markdown.match(/^#\s+(.+)$/m) || [])[1] || 'مشروع جديد';
  const slug = String(b.slug || '').trim() || `req-${Math.random().toString(36).slice(2, 7)}`;
  const reqId = id('rq');
  await run(env, `INSERT INTO os_requirements (id, slug, title, markdown, messages) VALUES (?,?,?,?,?)`,
    reqId, slug, title.slice(0, 120), markdown, JSON.stringify(messages));
  return json({ ok: true, reply: talk, ready: true, requirements: { id: reqId, slug, title, markdown } });
}

export async function list({ env }: Ctx) {
  const rows = await all<any>(env, `SELECT id, slug, title, created_at FROM os_requirements ORDER BY created_at DESC LIMIT 30`);
  return json({ ok: true, requirements: rows });
}

export async function get({ env, request }: Ctx) {
  const reqId = new URL(request.url).searchParams.get('id') || '';
  const row = await first<any>(env, `SELECT * FROM os_requirements WHERE id=?`, reqId);
  if (!row) return fail('مش موجود', 404);
  return json({ ok: true, requirements: row });
}
