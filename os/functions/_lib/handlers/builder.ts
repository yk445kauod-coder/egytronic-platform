import { first, run } from '../db';
import { complete } from '../llm';
import { fail, json, id, str } from '../http';
import type { Ctx } from './system';

// The build agent. It reads the requirements.md the human approved and writes a
// real page: its own layout, palette and motion. Nothing is imposed except a
// contract the page has to satisfy before it is allowed to publish.
const BUILD = `أنت مدير فني ومبرمج فرونت-إند في نفس الوقت.
هتاخد requirements.md وتطلع صفحة HTML كاملة، RTL، عربية، جاهزة للنشر.

قواعد صارمة:
- مستند كامل من <!doctype html> لـ </html>. كل حاجة inline: CSS في <style>، JS في <script>.
- ممنوع أي مكتبة خارجية غير Google Fonts. ممنوع React أو Three.js.
- الصور مسموحة ومن هنا بس: <img src="/img?p=<وصف بالإنجليزي>&w=1200&h=600" alt="...">. استخدم صورة واحدة كبيرة في الهيرو وصورة لكل قسم خدمات. ممنوع أي دومين تاني للصور.
- الأسعار والأسماء من الملف بالحرف. ممنوع تخترع سعر أو خدمة أو رقم.
- أقسام إلزامية: هيدر ثابت، هيرو فيه حركة، الخدمات بالأسعار، ليه إحنا، أرقام أو آراء، تواصل، فوتر.
- الهيرو لازم يبان ليه عمق: طبقات، تدرج، ظل، وحركة CSS keyframes (نبض، دوران بطيء، أشرطة متحركة). ممنوع canvas أو WebGL.
- التصميم مدفوع مش مجاني: مسافات واسعة، سلم تايبوجرافي واضح، لون قوي واحد + محايد، حدود وظلال ثابتة.
- يشتغل على 360px من غير أى horizontal scroll.
- SEO: title، description، JSON-LD LocalBusiness، lang="ar" dir="rtl".
- ممنوع أي كلام عن الذكاء الاصطناعي أو القوالب.

اخرج HTML فقط، بدون شرح، وبدون أسوار كود.`;

export async function build({ env, request }: Ctx) {
  const b = (await request.json().catch(() => ({}))) as any;
  const reqId = str(b.requirement_id || '', 60);
  if (!reqId) return fail('requirement_id مطلوب', 422);
  const req = await first<any>(env, `SELECT * FROM os_requirements WHERE id=?`, reqId);
  if (!req) return fail('الملف مش موجود', 404);

  const slug = (String(req.slug || '') || `site-${Math.random().toString(36).slice(2, 7)}`).replace(/[^A-Za-z0-9-]/g, '');

  let html = '';
  let model = 'gemini';
  try {
    const res = await complete(env, {
      system: BUILD,
      messages: [{ role: 'user', content: `requirements.md:\n\n${req.markdown}` }],
      prefer: 'gemini',
      timeoutMs: 45000,
      maxTokens: 8192,
    });
    html = res.text.trim();
    model = res.model || 'gemini';
  } catch (e) {
    return fail(e instanceof Error ? e.message : String(e), 502, 'build_failed');
  }

  // Models like to wrap the document in a fence, a greeting, or a closing note.
  // Cut to the document itself instead of rejecting a perfectly good page.
  html = html.replace(/```html?/gi, '').replace(/```/g, '').trim();
  const start = html.search(/<!doctype html|<html[\s>]/i);
  if (start > 0) html = html.slice(start);
  const end = html.toLowerCase().lastIndexOf('</html>');
  if (end !== -1) html = html.slice(0, end + 7);
  if (!/<html[\s>]/i.test(html) || end === -1 || html.length < 2000) {
    return fail(
      `الصفحة خرجت ناقصة (${html.length} حرف، بداية: ${html.slice(0, 60)}). جرّب تاني.`,
      502,
      'incomplete',
    );
  }

  const title = (req.markdown.match(/^#\s+(.+)$/m) || [])[1] || req.title || 'موقع';
  const url = `/s/${slug}`;
  await run(
    env,
    `INSERT INTO os_sites (id, slug, title, brief, html, status, url, model, template, theme, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,datetime('now'),datetime('now'))
     ON CONFLICT(slug) DO UPDATE SET title=excluded.title, brief=excluded.brief, html=excluded.html,
       url=excluded.url, model=excluded.model, template=excluded.template, updated_at=datetime('now')`,
    id('st'), slug, String(title).slice(0, 120), req.markdown, html, 'published', url, model, 'custom', 'agent',
  );

  return json({ ok: true, slug, url, title, bytes: html.length, model, requirement_id: reqId }, 201);
}
