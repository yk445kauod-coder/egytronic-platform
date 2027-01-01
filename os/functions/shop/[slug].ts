import { all, first, run } from '../_lib/db';
import { id, type Env } from '../_lib/http';

const esc = (v: unknown) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
const egp = (c: number) => `${(c / 100).toLocaleString('ar-EG')} ج.م`;

// A deterministic sticker per product: same name always draws the same shape, so
// a catalogue looks illustrated without shipping a single image file.
function sticker(name: string, i: number): string {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) % 360;
  const palettes = [
    ['#ffd166', '#ef476f'], ['#a0e7e5', '#118ab2'], ['#ffb4a2', '#6d597a'],
    ['#cdb4db', '#3d405b'], ['#b8f2e6', '#0b6e4f'], ['#ffe066', '#d00000'],
  ];
  const [bg, ink] = palettes[(i + Math.floor(h / 60)) % palettes.length];
  const initial = esc([...name.trim()][0] || '★');
  return `<svg viewBox="0 0 100 100" class="sticker" aria-hidden="true">
    <path d="M50 6c22 0 44 12 44 38 0 26-18 50-44 50S6 70 6 44C6 18 28 6 50 6z" fill="${bg}" stroke="#171512" stroke-width="4"/>
    <circle cx="72" cy="26" r="6" fill="#fff" opacity=".7"/>
    <text x="50" y="66" text-anchor="middle" font-size="44" font-weight="800" fill="${ink}" font-family="Cairo,sans-serif">${initial}</text>
  </svg>`;
}

export const onRequest = async (context: any): Promise<Response> => {
  const env: Env = context.env;
  const slug = String(context.params.slug || '');
  const tenant = await first<any>(env, `SELECT * FROM bk_tenants WHERE slug=?`, slug);
  if (!tenant) return new Response('not found', { status: 404 });
  const products = await all<any>(env, `SELECT * FROM sh_products WHERE tenant_id=? AND active=1 ORDER BY name`, tenant.id);

  if (context.request.method === 'POST') {
    const b = (await context.request.json().catch(() => ({}))) as any;
    const customer = String(b.customer || '').trim().slice(0, 80);
    const phone = String(b.phone || '').replace(/[^0-9+]/g, '').slice(0, 20);
    const address = String(b.address || '').trim().slice(0, 200);
    const wanted = Array.isArray(b.items) ? b.items.slice(0, 40) : [];
    if (customer.length < 2) return Response.json({ error: 'اكتب اسمك.' }, { status: 422 });
    if (phone.length < 10) return Response.json({ error: 'رقم الموبايل ناقص.' }, { status: 422 });
    if (!wanted.length) return Response.json({ error: 'السلة فاضية.' }, { status: 422 });

    // Prices come from the database, never from the browser.
    const orderId = id('or');
    const code = 'OR-' + Math.random().toString(36).slice(2, 6).toUpperCase();
    let total = 0;
    const lines: any[] = [];
    for (const line of wanted) {
      const product = products.find((p) => p.id === String(line.id));
      const qty = Math.max(1, Math.min(20, Number.parseInt(String(line.qty || 1), 10) || 1));
      if (!product) continue;
      total += product.price_cents * qty;
      lines.push({ product, qty });
    }
    if (!lines.length) return Response.json({ error: 'مفيش منتجات صالحة في السلة.' }, { status: 422 });

    await run(env, `INSERT INTO sh_orders (id, tenant_id, code, customer, phone, address, total_cents, status) VALUES (?,?,?,?,?,?,?,?)`,
      orderId, tenant.id, code, customer, phone, address, total, 'new');
    for (const line of lines) {
      await run(env, `INSERT INTO sh_order_items (id, order_id, product_id, name, price_cents, qty) VALUES (?,?,?,?,?,?)`,
        id('oi'), orderId, line.product.id, line.product.name, line.product.price_cents, line.qty);
    }
    return Response.json({ ok: true, code, total, items: lines.length }, { status: 201 });
  }

  const origin = new URL(context.request.url).origin;
  const canonical = `${origin}/shop/${slug}`;
  const cheapest = products.reduce((m, p) => (m === 0 || p.price_cents < m ? p.price_cents : m), 0);
  const description = `${tenant.name} — ${products.length} منتج بأسعار معلنة، توصيل داخل القاهرة. اطلب أونلاين والدفع عند الاستلام.`;
  const wa = String(tenant.phone || '').replace(/[^0-9]/g, '');

  // SEO + AEO + GEO in one structured graph: a machine reading this page can
  // answer "what does it sell, at what price, can I return it" without scraping.
  const jsonld = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Store',
        '@id': `${canonical}#store`,
        name: tenant.name,
        url: canonical,
        telephone: wa ? `+${wa}` : undefined,
        currenciesAccepted: 'EGP',
        paymentAccepted: 'الدفع عند الاستلام',
        areaServed: 'EG',
        makesOffer: products.slice(0, 30).map((p) => ({
          '@type': 'Offer',
          itemOffered: { '@type': 'Product', name: p.name },
          price: (p.price_cents / 100).toFixed(2),
          priceCurrency: 'EGP',
          availability: 'https://schema.org/InStock',
        })),
      },
      {
        '@type': 'FAQPage',
        mainEntity: [
          { q: 'إزاي أطلب؟', a: 'اختار المنتجات من الصفحة، اكتب اسمك ورقمك، وأكد الطلب. هنكلمك لتأكيد التوصيل.' },
          { q: 'الدفع إزاي؟', a: 'الدفع عند الاستلام نقدًا.' },
          { q: 'التوصيل بياخد قد إيه؟', a: 'داخل القاهرة من يوم لعامين عمل، وباقي المحافظات ٣ أيام.' },
          { q: 'أقدر أرجّع؟', a: 'الاسترجاع خلال ١٤ يوم لو المنتج زي ما وصلك.' },
        ].map((f) => ({
          '@type': 'Question',
          name: f.q,
          acceptedAnswer: { '@type': 'Answer', text: f.a },
        })),
      },
    ],
  };

  const cards = products.map((p, i) => `<article class="p">
    ${sticker(p.name, i)}
    <h3>${esc(p.name)}</h3>
    <p class="price">${egp(p.price_cents)}</p>
    <button data-id="${esc(p.id)}" data-name="${esc(p.name)}" data-price="${p.price_cents}">أضف للسلة</button>
  </article>`).join('');

  const faq = (jsonld['@graph'][1] as any).mainEntity
    .map((f: any) => `<details><summary>${esc(f.name)}</summary><p>${esc(f.acceptedAnswer.text)}</p></details>`)
    .join('');

  const html = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(tenant.name)} — متجر أونلاين بأسعار معلنة</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${esc(canonical)}">
<meta property="og:type" content="website">
<meta property="og:title" content="${esc(tenant.name)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(canonical)}">
<meta property="og:locale" content="ar_EG">
<meta name="twitter:card" content="summary_large_image">
${cheapest ? `<meta property="product:price:amount" content="${(cheapest / 100).toFixed(2)}"><meta property="product:price:currency" content="EGP">` : ''}
<script type="application/ld+json">${JSON.stringify(jsonld)}</script>
<link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;700;900&display=swap" rel="stylesheet">
<style>
:root{--ink:#171512;--paper:#fff9ef;--pop:#ff5a36;--sun:#ffd166;--sky:#a0e7e5}
*{box-sizing:border-box}
body{margin:0;background:var(--paper);color:var(--ink);font-family:Cairo,sans-serif;line-height:1.75;padding:20px 0 96px;
  background-image:radial-gradient(#ffe9c7 1.5px,transparent 1.5px);background-size:22px 22px}
.wrap{width:min(900px,94vw);margin:0 auto}
header.hero{background:#fff;border:3px solid var(--ink);border-radius:22px;box-shadow:8px 8px 0 var(--ink);padding:18px 20px;display:flex;gap:14px;align-items:center;flex-wrap:wrap}
h1{font-size:clamp(22px,4.4vw,32px);margin:0;line-height:1.3}
.badge{background:var(--sun);border:2px solid var(--ink);border-radius:999px;padding:3px 12px;font-size:12px;font-weight:700}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:16px;margin-top:22px}
.p{background:#fff;border:3px solid var(--ink);border-radius:20px;box-shadow:6px 6px 0 var(--ink);padding:14px;display:grid;gap:6px;justify-items:center;text-align:center}
.p h3{font-size:15px;margin:4px 0 0}
.price{font-weight:900;color:var(--pop);margin:0}
.sticker{width:84px;height:84px;transform:rotate(-3deg)}
button{font:inherit;font-weight:700;padding:10px 14px;border-radius:999px;border:2px solid var(--ink);background:var(--pop);color:#fff;cursor:pointer;box-shadow:3px 3px 0 var(--ink);transition:transform .08s}
button:active{transform:translate(2px,2px);box-shadow:1px 1px 0 var(--ink)}
h2{font-size:19px;margin:30px 0 10px}
details{background:#fff;border:2px solid var(--ink);border-radius:14px;padding:10px 14px;margin-bottom:8px}
summary{font-weight:700;cursor:pointer}
.bar{position:fixed;bottom:0;left:0;right:0;background:#fff;border-top:3px solid var(--ink);padding:12px}
.bar .wrap{display:flex;gap:10px;align-items:center;justify-content:space-between;flex-wrap:wrap}
input{font:inherit;padding:10px 12px;border:2px solid var(--ink);border-radius:12px;width:100%;background:#fff}
form.checkout{display:grid;gap:8px;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));align-items:center;width:100%}
.done{background:#e8f5ec;border:3px solid var(--ink);border-radius:18px;padding:16px;margin-top:18px;box-shadow:6px 6px 0 var(--ink)}
footer{margin-top:34px;font-size:12px;color:#6d675e}
</style></head><body><div class="wrap">
<header class="hero"><div><h1>${esc(tenant.name)}</h1>
<p style="margin:4px 0 0">${products.length} منتج · الدفع عند الاستلام · توصيل القاهرة</p></div>
<span class="badge">أسعار معلنة</span></header>
<div class="grid">${cards || '<p>المتجر لسه فاضي.</p>'}</div>
<h2>أسئلة الناس بتسألها</h2>${faq}
<div id="done"></div>
<footer>${esc(tenant.name)} — أسعار بالجنيه المصري، محدثة من لوحة صاحب النشاط.</footer>
</div>
<div class="bar"><div class="wrap">
  <div id="cart">السلة فاضية</div>
  <form class="checkout" id="co">
    <input name="customer" placeholder="الاسم" required>
    <input name="phone" placeholder="الموبايل" required>
    <input name="address" placeholder="العنوان">
    <button type="submit">تأكيد الطلب</button>
  </form>
</div></div>
<script>
const cart = {};
const money = c => (c/100).toLocaleString('ar-EG') + ' ج.م';
const render = () => {
  const items = Object.values(cart);
  const total = items.reduce((s,i) => s + i.price * i.qty, 0);
  document.getElementById('cart').textContent = items.length
    ? items.map(i => i.name + ' ×' + i.qty).join(' · ') + ' — ' + money(total)
    : 'السلة فاضية';
};
document.querySelectorAll('.p button').forEach(b => b.onclick = () => {
  const id = b.dataset.id;
  cart[id] = cart[id] || { id, name: b.dataset.name, price: +b.dataset.price, qty: 0 };
  cart[id].qty += 1;
  render();
});
document.getElementById('co').onsubmit = async e => {
  e.preventDefault();
  const f = e.target;
  const res = await fetch(location.pathname, { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ items: Object.values(cart).map(i => ({ id: i.id, qty: i.qty })), customer: f.customer.value, phone: f.phone.value, address: f.address.value }) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) { alert(data.error || 'حصلت مشكلة'); return; }
  document.getElementById('done').innerHTML = '<div class="done"><b>تم استلام طلبك ✓</b><div>الكود ' + data.code + ' — ' + money(data.total) + '</div><div>هنكلمك لتأكيد التوصيل.</div></div>';
  for (const k in cart) delete cart[k];
  render();
};
render();
</script></body></html>`;
  return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=60' } });
};
