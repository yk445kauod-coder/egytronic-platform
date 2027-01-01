import { all, first, run } from '../_lib/db';
import { id, type Env } from '../_lib/http';

const esc = (v: unknown) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
const egp = (c: number) => `${(c / 100).toLocaleString('ar-EG')} ج.م`;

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

    // Prices come from the database, never from the browser: a client that posts
    // its own totals cannot buy a 900 pound product for one pound.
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

    await run(
      env,
      `INSERT INTO sh_orders (id, tenant_id, code, customer, phone, address, total_cents, status) VALUES (?,?,?,?,?,?,?,?)`,
      orderId, tenant.id, code, customer, phone, address, total, 'new',
    );
    for (const line of lines) {
      await run(
        env,
        `INSERT INTO sh_order_items (id, order_id, product_id, name, price_cents, qty) VALUES (?,?,?,?,?,?)`,
        id('oi'), orderId, line.product.id, line.product.name, line.product.price_cents, line.qty,
      );
    }
    return Response.json({ ok: true, code, total, items: lines.length }, { status: 201 });
  }

  const cards = products.map((p) => `<div class="p">
    <b>${esc(p.name)}</b><span>${egp(p.price_cents)}</span>
    <button data-id="${esc(p.id)}" data-name="${esc(p.name)}" data-price="${p.price_cents}">أضف</button>
  </div>`).join('');

  const html = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(tenant.name)}</title>
<link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;800&display=swap" rel="stylesheet">
<style>
*{box-sizing:border-box}body{margin:0;background:#f6f4ef;color:#171512;font-family:Cairo,sans-serif;line-height:1.7;padding:22px 0 90px}
.wrap{width:min(860px,94vw);margin:0 auto}h1{font-size:clamp(22px,4vw,30px);margin:0 0 4px}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:10px;margin-top:14px}
.p{background:#fff;border:1px solid #e2ddd3;border-radius:12px;padding:13px;display:grid;gap:6px}
.p b{font-size:15px}.p span{color:#6d675e;font-size:14px}
button{font:inherit;padding:9px 12px;border-radius:9px;border:1px solid #171512;background:#171512;color:#fff;cursor:pointer}
button.light{background:#fff;color:#171512}
.bar{position:fixed;bottom:0;left:0;right:0;background:#fff;border-top:2px solid #171512;padding:12px}
.bar .wrap{display:flex;gap:10px;align-items:center;justify-content:space-between;flex-wrap:wrap}
input{font:inherit;padding:9px 11px;border:1px solid #d8d2c7;border-radius:9px;width:100%}
form.checkout{display:grid;gap:7px;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));align-items:center;width:100%}
.done{background:#e8f5ec;border:1px solid #2f6b3d;border-radius:12px;padding:14px;margin-top:14px}
</style></head><body><div class="wrap">
<h1>${esc(tenant.name)}</h1><p style="color:#6d675e;margin:0">اطلب ووصلك. الدفع عند الاستلام.</p>
<div class="grid">${cards || '<p style="color:#6d675e">المتجر لسه فاضي.</p>'}</div>
<div id="done"></div>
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
  return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } });
};
