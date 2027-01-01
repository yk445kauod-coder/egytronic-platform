import { complete, extractJson } from './llm';
import { run, first } from './db';
import { id, now, type Env } from './http';

export type SiteContent = {
  title: string;
  headline: string;
  sub: string;
  cta: string;
  phone?: string;
  theme?: string;
  image_prompt?: string;
  items: { name: string; price: string; note: string }[];
  steps: { title: string; text: string }[];
  faq: { q: string; a: string }[];
};

const SYSTEM = `أنت كاتب محتوى عربي لمشاريع صغيرة في مصر. تكتب بلغة بسيطة ومباشرة، بلا مبالغات ولا وعود.
أعد JSON فقط بهذا الشكل:
{"title":"اسم النشاط","headline":"جملة بيعية واحدة","sub":"سطرين شرح","cta":"نص الزرار","phone":"رقم واتساب دولي أو فراغ",
 "items":[{"name":"خدمة","price":"السعر","note":"سطر توضيحي"}],
 "steps":[{"title":"خطوة","text":"سطر"}],
 "faq":[{"q":"سؤال","a":"جواب"}],
 "theme":"واحد من: night-orange, cream-serif, navy-mint, sand-clay, mono-ink, forest, plum, sky",
 "image_prompt":"8 كلمات إنجليزي تصف صورة فوتوغرافية للمكان أو المنتج، بدون ناس وبدون نص"}
قواعد: اختر theme حسب نوع النشاط (مطعم/مخبز=cream-serif أو sand-clay، عيادة/خدمة منزلية=sky أو navy-mint، تقني/استوديو=night-orange أو mono-ink، صحة/طبيعة=forest، جمال/فخم=plum). من 4 إلى 6 خدمات، 3 خطوات، 4 أسئلة. لو البريف مش محدد الأسعار اكتب "حسب الطلب" بدل ما تخترع رقم. لا تكتب أي رقم هاتف غير موجود في البريف.`;

function esc(value: string): string {
  return String(value || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
}

export function slugify(text: string): string {
  const base = String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return `${base || 'site'}-${Math.random().toString(36).slice(2, 7)}`;
}

// The page is assembled here, not by the model: one layout that is known to
// render on a phone, in Arabic, with the brand colours. The model only supplies
// words. Anything it invents that cannot be verified is left out of the page.
export type Variant = 'prices' | 'menu' | 'booking';

function cards(c: SiteContent) {
  return (c.items || [])
    .slice(0, 6)
    .map((i) => `<article class="card"><h3>${esc(i.name)}</h3><p class="price">${esc(i.price)}</p><p class="note">${esc(i.note)}</p></article>`)
    .join('\n');
}

function menuRows(c: SiteContent) {
  return (c.items || [])
    .slice(0, 8)
    .map(
      (i) => `<li class="menu-item"><div><b>${esc(i.name)}</b><span class="note">${esc(i.note)}</span></div><span class="price">${esc(i.price)}</span></li>`,
    )
    .join('\n');
}

function stepCards(c: SiteContent) {
  return (c.steps || [])
    .slice(0, 3)
    .map((s) => `<article class="card step"><h3>${esc(s.title)}</h3><p class="note">${esc(s.text)}</p></article>`)
    .join('\n');
}

function faqList(c: SiteContent) {
  return (c.faq || [])
    .slice(0, 4)
    .map((f) => `<details><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`)
    .join('\n');
}

// Three layouts, one content contract. The model never sees the markup, so a
// layout can be changed or added without touching the prompt.
export type ThemeName =
  | 'night-orange' | 'cream-serif' | 'navy-mint' | 'sand-clay'
  | 'mono-ink' | 'forest' | 'plum' | 'sky';

type Theme = {
  bg: string; surface: string; line: string; ink: string; muted: string;
  accent: string; onAccent: string; display: string; body: string;
  radius: string; border: string; shadow: string;
};

// Palettes and type pairings borrowed from the look of real landing pages, not
// invented per run. A brief picks one; the model only names it.
export const THEMES: Record<ThemeName, Theme> = {
  'night-orange': { bg:'#0b0b0e', surface:'#14141a', line:'#26262f', ink:'#f4f4f6', muted:'#9a9aa5', accent:'#ff6a00', onAccent:'#0a0a0c', display:'Alexandria', body:'Alexandria', radius:'14px', border:'1px solid', shadow:'none' },
  'cream-serif': { bg:'#faf6ef', surface:'#fffdf8', line:'#e3d9c9', ink:'#191410', muted:'#7b6f60', accent:'#b4451f', onAccent:'#fff8f0', display:'Amiri', body:'Cairo', radius:'6px', border:'1px solid', shadow:'0 1px 2px rgba(25,20,16,.06)' },
  'navy-mint': { bg:'#0b1b2b', surface:'#12293d', line:'#1d3d55', ink:'#e8f4f8', muted:'#8fb0c2', accent:'#2ec4b6', onAccent:'#04231f', display:'Tajawal', body:'Tajawal', radius:'10px', border:'1px solid', shadow:'none' },
  'sand-clay': { bg:'#f4ede3', surface:'#fffaf2', line:'#e0d2bd', ink:'#2b2118', muted:'#7a6753', accent:'#c05621', onAccent:'#fff6ec', display:'Tajawal', body:'Cairo', radius:'20px', border:'1px solid', shadow:'0 8px 24px rgba(43,33,24,.07)' },
  'mono-ink': { bg:'#ffffff', surface:'#ffffff', line:'#111111', ink:'#111111', muted:'#5b5b5b', accent:'#111111', onAccent:'#ffffff', display:'Alexandria', body:'Cairo', radius:'0px', border:'2px solid', shadow:'none' },
  'forest': { bg:'#0d1a14', surface:'#14261d', line:'#22402f', ink:'#eaf5ee', muted:'#8fb39d', accent:'#7bd88f', onAccent:'#06200f', display:'Alexandria', body:'Cairo', radius:'12px', border:'1px solid', shadow:'none' },
  'plum': { bg:'#150f1d', surface:'#211730', line:'#3a2a4d', ink:'#f2ecf9', muted:'#a795bd', accent:'#c084fc', onAccent:'#1b0f2b', display:'Tajawal', body:'Alexandria', radius:'16px', border:'1px solid', shadow:'none' },
  'sky': { bg:'#f4f8fc', surface:'#ffffff', line:'#d7e3f0', ink:'#0b2545', muted:'#5c7591', accent:'#1d7fd6', onAccent:'#ffffff', display:'Cairo', body:'Cairo', radius:'12px', border:'1px solid', shadow:'0 6px 18px rgba(11,37,69,.08)' },
};

export const THEME_NAMES = Object.keys(THEMES) as ThemeName[];

function pickTheme(name?: string, seed = ''): ThemeName {
  if (name && THEMES[name as ThemeName]) return name as ThemeName;
  let h = 0;
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return THEME_NAMES[h % THEME_NAMES.length];
}

export function renderSite(c: SiteContent, variant: Variant = 'prices', themeName?: string): string {
  const key = pickTheme(themeName, `${c.title}|${c.headline}`);
  const t = THEMES[key];
  const phone = (c.phone || '').replace(/[^0-9]/g, '');
  const wa = phone ? `https://wa.me/${phone}?text=${encodeURIComponent('عايز أحجز / أستفسر')}` : '#contact';
  const cta = esc(c.cta || 'تواصل معنا');
  const fonts = [...new Set([t.display, t.body])].map((f) => `family=${f}:wght@400;600;800`).join('&');

  const hero =
    variant === 'menu'
      ? `<div class="hero hero--compact"><p class="kicker">${esc(c.title)}</p><h1>${esc(c.headline)}</h1><p class="sub">${esc(c.sub)}</p></div>`
      : variant === 'booking'
        ? `<div class="hero hero--big"><h1>${esc(c.headline)}</h1><p class="sub">${esc(c.sub)}</p><a class="btn btn--lg" href="${wa}">${cta}</a><p class="hint">بنرد على واتساب في نفس اليوم</p></div>`
        : `<div class="hero"><h1>${esc(c.headline)}</h1><p class="sub">${esc(c.sub)}</p><div><a class="btn" href="${wa}">${cta}</a></div></div>`;

  const services =
    variant === 'menu'
      ? `<section><h2>القائمة</h2><ul class="menu-list">${menuRows(c)}</ul></section>`
      : `<section><h2>الخدمات والأسعار</h2><div class="grid">${cards(c)}</div></section>`;

  const steps = `<section><h2>إزاي تبدأ؟</h2><div class="grid">${stepCards(c)}</div></section>`;
  const faq = `<section><h2>أسئلة شائعة</h2>${faqList(c)}</section>`;

  // Pollinations renders a still from a prompt with no key and no cost; a heavy
  // 3D scene would cost the phone more than the page is worth.
  // The model writes the scene in English; a literal Arabic title in the prompt
  // produced random fantasy art. The scene description is what actually works.
  const scene = (c.image_prompt || '').trim() || 'small business storefront interior';
  const imagePrompt = encodeURIComponent(
    `${scene}, professional photograph, natural light, shallow depth of field, no people, no text`,
  );
  const heroImage = `https://image.pollinations.ai/prompt/${imagePrompt}?width=1200&height=700&nologo=true&seed=7`;

  const body =
    variant === 'menu'
      ? `${hero}${services}${faq}${steps}`
      : variant === 'booking'
        ? `${hero}${steps}${services}${faq}`
        : `${hero}${services}${steps}${faq}`;

  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(c.title)}</title>
<meta name="description" content="${esc(c.sub)}">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?${fonts}&display=swap" rel="stylesheet">
<style>
:root{
--bg:${t.bg};--surface:${t.surface};--line:${t.line};--ink:${t.ink};--muted:${t.muted};
--accent:${t.accent};--on-accent:${t.onAccent};--radius:${t.radius};--shadow:${t.shadow};
--display:'${t.display}',system-ui,sans-serif;--body:'${t.body}',system-ui,sans-serif;
}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--ink);font-family:var(--body);line-height:1.85;padding-bottom:76px}
.wrap{width:min(1080px,92vw);margin:0 auto}
header{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:20px 0;border-bottom:1px solid var(--line);flex-wrap:wrap}
.brand{font-family:var(--display);font-weight:800;font-size:18px}
.brand i{display:inline-block;width:11px;height:11px;border-radius:50%;background:var(--accent);margin-inline-end:8px}
.btn{background:var(--accent);color:var(--on-accent);text-decoration:none;font-weight:700;padding:11px 20px;border-radius:var(--radius);display:inline-block;border:${t.border} var(--accent)}
.btn--lg{padding:15px 34px;font-size:18px}
.hero-art{height:clamp(180px,32vw,340px);border-radius:var(--radius);margin-top:18px;background-size:cover;background-position:center;border:${t.border} var(--line);box-shadow:var(--shadow)}
.hero{padding:40px 0 32px;display:grid;gap:20px}
.hero--compact{padding:44px 0 28px}
.hero--big{padding:80px 0 56px;text-align:center;justify-items:center}
.kicker{color:var(--accent);font-weight:700;margin:0;font-size:14px;letter-spacing:.02em}
.hint{color:var(--muted);font-size:13px;margin:0}
h1{font-family:var(--display);font-size:clamp(28px,5vw,50px);line-height:1.25;margin:0;font-weight:800}
.hero--big h1{font-size:clamp(30px,6vw,58px);max-width:18ch}
.sub{color:var(--muted);margin:0;max-width:60ch}
.hero--big .sub{margin-inline:auto}
section{padding:46px 0;border-top:1px solid var(--line)}
h2{font-family:var(--display);font-size:clamp(20px,3vw,28px);margin:0 0 20px}
.grid{display:grid;gap:12px;grid-template-columns:repeat(auto-fit,minmax(240px,1fr))}
.card{background:var(--surface);border:${t.border} var(--line);border-radius:var(--radius);padding:18px;box-shadow:var(--shadow)}
.card h3{margin:0 0 6px;font-size:17px}
.price{color:var(--accent);font-size:21px;font-weight:800;margin:0;white-space:nowrap}
.note{color:var(--muted);font-size:13px;margin:6px 0 0;display:block}
.menu-list{list-style:none;padding:0;margin:0}
.menu-item{display:flex;justify-content:space-between;align-items:baseline;gap:16px;padding:14px 0;border-bottom:1px dashed var(--line)}
.menu-item b{font-size:16px}
details{background:var(--surface);border:${t.border} var(--line);border-radius:var(--radius);padding:14px 16px;margin-bottom:10px;box-shadow:var(--shadow)}
summary{cursor:pointer;font-weight:600}
details p{color:var(--muted);font-size:14px;margin:8px 0 0}
footer{padding:32px 0 50px;color:var(--muted);font-size:12px}
.sticky{position:fixed;inset-inline:0;bottom:0;background:var(--bg);border-top:1px solid var(--line);padding:10px;display:flex;justify-content:center}
.sticky .btn{width:min(520px,92vw);text-align:center}
</style>
</head>
<body data-layout="${variant}" data-theme="${key}">
<div class="wrap">
<header><div class="brand"><i></i>${esc(c.title)}</div><a class="btn" href="${wa}">${cta}</a></header>
<div class="hero-art" style="background-image:url('${heroImage}')"></div>
${body}
<footer>صفحة من إنتاج Egytronic · ${esc(c.title)}</footer>
</div>
<div class="sticky"><a class="btn" href="${wa}">${cta}</a></div>
</body>
</html>`;
}

export function checkSite(html: string): { ok: boolean; problems: string[] } {
  const problems: string[] = [];
  if (!/^<!doctype html>/i.test(html.trim())) problems.push('missing doctype');
  if (!/dir="rtl"/.test(html)) problems.push('missing dir=rtl');
  if (!/lang="ar"/.test(html)) problems.push('missing lang=ar');
  if (!/name="viewport"/.test(html)) problems.push('missing viewport');
  if (html.length < 2500) problems.push(`too small (${html.length} bytes)`);
  if (!/<section/.test(html)) problems.push('no sections');
  return { ok: problems.length === 0, problems };
}

function normalise(raw: any): SiteContent | null {
  if (!raw || typeof raw !== 'object') return null;
  const items = raw.items || raw.services || raw.prices || raw.offers;
  if (!Array.isArray(items) || items.length === 0) return null;
  const clean = (v: any) => String(v ?? '').trim();
  return {
    title: clean(raw.title || raw.business || raw.name),
    headline: clean(raw.headline || raw.h1 || raw.tagline),
    sub: clean(raw.sub || raw.description),
    cta: clean(raw.cta || raw.button),
    phone: clean(raw.phone || raw.whatsapp),
    theme: clean(raw.theme),
    image_prompt: clean(raw.image_prompt),
    items: items.slice(0, 6).map((i: any) => ({
      name: clean(i.name || i.service || i.title),
      price: clean(i.price || i.cost || 'حسب الطلب'),
      note: clean(i.note || i.detail || i.description),
    })),
    steps: (Array.isArray(raw.steps) ? raw.steps : []).slice(0, 3).map((s: any) => ({
      title: clean(s.title || s.name),
      text: clean(s.text || s.detail || s.description),
    })),
    faq: (Array.isArray(raw.faq) ? raw.faq : []).slice(0, 4).map((f: any) => ({
      q: clean(f.q || f.question),
      a: clean(f.a || f.answer),
    })),
  };
}

export async function buildSite(env: Env, brief: string, opts: { slug?: string; title?: string; template?: Variant; theme?: string } = {}) {
  let parsed: SiteContent | null = null;
  let lastText = '';
  let model = '';
  for (let attempt = 0; attempt < 2 && !parsed; attempt += 1) {
    const res = await complete(env, {
      system: SYSTEM,
      messages: [
        { role: 'user', content: brief },
        ...(attempt > 0 ? [{ role: 'user' as const, content: 'أعد نفس المحتوى كـJSON صحيح فقط، بمفتاح items يحتوي 4 خدمات على الأقل.' }] : []),
      ],
      json: true,
      prefer: 'gemini',
      timeoutMs: 45000,
    });
    lastText = String(res.text || '');
    model = res.model || res.provider || '';
    parsed = normalise(extractJson(lastText));
  }
  if (!parsed) {
    throw new Error(`النموذج رجّع محتوى ناقص — مفيش خدمات. آخر رد: ${lastText.slice(0, 160)}`);
  }
  if (!parsed.headline) parsed.headline = parsed.title || 'خدماتنا وأسعارنا';
  const variant: Variant = opts.template || 'prices';
  const theme = pickTheme(opts.theme || parsed.theme, `${parsed.title}|${parsed.headline}`);
  const html = renderSite(parsed, variant, theme);
  const check = checkSite(html);
  if (!check.ok) throw new Error(`الصفحة ما عدّتش الفحص: ${check.problems.join(', ')}`);

  const slug = opts.slug || slugify(opts.title || parsed.title);
  const siteId = id('site');
  const url = `/s/${slug}`;
  await run(
    env,
    `INSERT INTO os_sites (id, slug, title, brief, html, status, url, model, template, theme, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
    siteId,
    slug,
    parsed.title || opts.title || slug,
    brief,
    html,
    'published',
    url,
    model,
    variant,
    theme,
    now(),
    now(),
  );
  return { site_id: siteId, slug, url, title: parsed.title, bytes: html.length, template: variant, theme, items: parsed.items, phone: parsed.phone, check };
}

export async function siteBySlug(env: Env, slug: string) {
  return first<{ html: string; title: string; created_at: string }>(
    env,
    `SELECT html, title, created_at FROM os_sites WHERE slug=?`,
    slug,
  );
}
