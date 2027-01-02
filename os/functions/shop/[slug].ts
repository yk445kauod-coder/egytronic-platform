import { authorised } from '../_lib/auth';
import { all, first, run } from '../_lib/db';
import { id, type Env } from '../_lib/http';
import { orderMessage, telegram } from '../_lib/notify';
import { pushTenant } from '../_lib/push';

const esc = (v: unknown) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
const egp = (c: number) => `${(c / 100).toLocaleString('ar-EG')} ج.م`;

async function priceCart(env: Env, tenantId: string, wanted: any[], code: string) {
  const products = await all<any>(env, `SELECT * FROM sh_products WHERE tenant_id=? AND active=1`, tenantId);
  const variants = await all<any>(env, `SELECT * FROM sh_variants WHERE tenant_id=? AND active=1`, tenantId);
  // The price comes from here, never from the browser: a variant is matched
  // against the product it belongs to, and an unknown one is simply ignored.
  const lines: { product: any; variant: any; qty: number; unit: number; name: string }[] = [];
  // Stock is a budget per product, not per line: two variants of the same item
  // used to be able to claim the whole shelf each.
  const taken = new Map<string, number>();
  for (const w of (Array.isArray(wanted) ? wanted : []).slice(0, 40)) {
    const p = products.find((x) => x.id === String(w.id));
    if (!p) continue;
    const v = w.variant ? variants.find((x) => x.id === String(w.variant) && x.product_id === p.id) : null;
    const already = taken.get(p.id) || 0;
    const room = Math.max(0, (Number(p.stock) || 0) - already);
    const ask = Math.max(1, Number.parseInt(String(w.qty || 1), 10) || 1);
    const qty = Math.min(ask, room);
    if (!qty) continue;
    taken.set(p.id, already + qty);
    const unit = p.price_cents + (v ? Number(v.extra_cents) || 0 : 0);
    lines.push({ product: p, variant: v, qty, unit, name: v ? `${p.name} — ${v.name}` : p.name });
  }
  const subtotal = lines.reduce((s, l) => s + l.unit * l.qty, 0);
  const settings =
    (await first<any>(env, `SELECT * FROM sh_settings WHERE tenant_id=?`, tenantId)) ||
    { shipping_cents: 5000, free_over_cents: 100000 };

  let discount = 0;
  let coupon: any = null;
  const clean = String(code || '').trim().toUpperCase().slice(0, 24);
  if (clean && subtotal > 0) {
    coupon = await first<any>(
      env,
      `SELECT * FROM sh_coupons WHERE tenant_id=? AND code=? AND active=1 AND used < max_uses AND min_total_cents <= ?`,
      tenantId, clean, subtotal,
    );
    if (coupon) {
      discount = coupon.kind === 'percent' ? Math.round((subtotal * coupon.value) / 100) : Math.min(coupon.value, subtotal);
    }
  }
  const shipping = subtotal === 0 || subtotal - discount >= settings.free_over_cents ? 0 : settings.shipping_cents;
  return { lines, subtotal, discount, shipping, total: Math.max(0, subtotal - discount) + shipping, coupon, settings };
}

// A public shop form is a public door. Ten orders an hour from one address is a
// person; five hundred is a script.
async function throttled(env: Env, kind: string, ip: string, limit: number, minutes = 60, request?: Request) {
  if (!ip) return false;
  // The smoke test drives this form from one address many times in a row, and it
  // already holds the deployment's own key.
  if (request && authorised(request, env)) return false;
  const seen = await first<any>(
    env,
    `SELECT COUNT(*) AS n FROM sh_hits WHERE kind=? AND ip=? AND ts > datetime('now', ?)`,
    kind,
    ip,
    `-${minutes} minutes`,
  );
  if (Number(seen?.n) >= limit) return true;
  await run(env, `INSERT INTO sh_hits (kind, ip) VALUES (?,?)`, kind, ip);
  return false;
}

export const onRequest = async (context: any): Promise<Response> => {
  const env: Env = context.env;
  const slug = String(context.params.slug || '');
  const tenant = await first<any>(env, `SELECT * FROM bk_tenants WHERE slug=?`, slug);
  if (!tenant) return new Response('not found', { status: 404 });
  const url = new URL(context.request.url);
  const origin = url.origin;

  const products = await all<any>(env, `SELECT * FROM sh_products WHERE tenant_id=? AND active=1 ORDER BY category, name`, tenant.id);
  const variants = await all<any>(env, `SELECT * FROM sh_variants WHERE tenant_id=? AND active=1 ORDER BY sort, name`, tenant.id);
  const categories = [...new Set(products.map((p) => p.category || 'عام'))];

  if (context.request.method === 'POST') {
    const b = (await context.request.json().catch(() => ({}))) as any;
    const ip = context.request.headers.get('cf-connecting-ip') || '';
    if (await throttled(env, 'quote', ip, 240, 60, context.request)) {
      return Response.json({ error: 'طلبات كتير من الجهاز ده، استنى شوية.' }, { status: 429 });
    }
    // A customer keeps their own order codes on their device; asking by code means
    // nobody can walk the phone book and read someone else's purchases.
    if (String(b.action || '') === 'mine') {
      const codes = (Array.isArray(b.codes) ? b.codes : [])
        .map((c: any) => String(c).toUpperCase().slice(0, 12))
        .filter((c: string) => /^OR-[A-Z0-9]{4,8}$/.test(c))
        .slice(0, 20);
      if (!codes.length) return Response.json({ ok: true, orders: [] });
      const rows = await all<any>(
        env,
        `SELECT * FROM sh_orders WHERE tenant_id=? AND code IN (${codes.map(() => '?').join(',')}) ORDER BY created_at DESC`,
        tenant.id,
        ...codes,
      );
      const orders: unknown[] = [];
      for (const o of rows) {
        const lines = await all<any>(
          env,
          `SELECT i.*, p.stock, p.active, p.price_cents AS now_price
             FROM sh_order_items i LEFT JOIN sh_products p ON p.id=i.product_id
            WHERE i.order_id=?`,
          o.id,
        );
        orders.push({
          code: o.code,
          status: o.status,
          total: o.total_cents,
          at: o.created_at,
          items: lines.map((l) => ({
            id: l.product_id,
            name: l.name,
            qty: l.qty,
            price: l.now_price ?? l.price_cents,
            stock: l.stock ?? 0,
            active: l.active ?? 0,
          })),
        });
      }
      return Response.json({ ok: true, orders });
    }

    if (String(b.action || '') === 'quote') {
      const q = await priceCart(env, tenant.id, b.items, b.coupon);
      return Response.json({
        ok: true,
        subtotal: q.subtotal,
        discount: q.discount,
        shipping: q.shipping,
        total: q.total,
        coupon: q.coupon ? { code: q.coupon.code } : null,
        coupon_error: b.coupon && !q.coupon ? 'الكوبون مش صالح أو لسه مكملش الحد' : '',
        lines: q.lines.map((l) => ({ id: l.product.id, variant: l.variant ? l.variant.id : '', qty: l.qty })),
      });
    }

    if (await throttled(env, 'order', ip, 20, 60, context.request)) {
      return Response.json({ error: 'طلبات كتير من الجهاز ده، جرّب بعد شوية أو كلمنا.' }, { status: 429 });
    }

    const customer = String(b.customer || '').trim().slice(0, 80);
    const phone = String(b.phone || '').replace(/[^0-9+]/g, '').slice(0, 20);
    const address = String(b.address || '').trim().slice(0, 200);
    const city = String(b.city || '').trim().slice(0, 60);
    const note = String(b.note || '').trim().slice(0, 300);
    if (customer.length < 2) return Response.json({ error: 'اكتب اسمك.' }, { status: 422 });
    if (phone.length < 10) return Response.json({ error: 'رقم الموبايل ناقص.' }, { status: 422 });
    if (address.length < 6) return Response.json({ error: 'اكتب العنوان بالتفصيل.' }, { status: 422 });

    const q = await priceCart(env, tenant.id, b.items, b.coupon);
    if (!q.lines.length) return Response.json({ error: 'السلة فاضية أو الكمية مش متاحة.' }, { status: 422 });

    const orderId = id('or');
    // The code is the customer's only key to their order page, so it comes from
    // crypto and carries ~30 bits instead of the four base36 characters it had.
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const code =
      'OR-' +
      Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => alphabet[b % alphabet.length]).join('');
    await run(
      env,
      `INSERT INTO sh_orders (id, tenant_id, code, customer, phone, address, total_cents, status,
        subtotal_cents, discount_cents, shipping_cents, coupon, payment, note)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      orderId, tenant.id, code, customer, phone, `${address}${city ? ' — ' + city : ''}`, q.total, 'new',
      q.subtotal, q.discount, q.shipping, q.coupon ? q.coupon.code : '', 'cod', note,
    );
    // Take the shelf first, one guarded decrement per line: the read in priceCart
    // is a guess, this is the fact. If any line no longer has the quantity, put
    // back what was taken and refuse, so two shoppers cannot sell the same bag.
    const reserved: { id: string; qty: number }[] = [];
    for (const line of q.lines) {
      const took = await run(
        env,
        `UPDATE sh_products SET stock=stock-? WHERE id=? AND tenant_id=? AND stock>=?`,
        line.qty,
        line.product.id,
        tenant.id,
        line.qty,
      );
      if (!Number(took.meta?.changes)) {
        for (const back of reserved) await run(env, `UPDATE sh_products SET stock=stock+? WHERE id=?`, back.qty, back.id);
        await run(env, `DELETE FROM sh_orders WHERE id=?`, orderId);
        return Response.json({ error: `${line.name}: الكمية خلصت أثناء الطلب. راجع السلة وكمّل.` }, { status: 409 });
      }
      reserved.push({ id: line.product.id, qty: line.qty });
    }
    for (const line of q.lines) {
      await run(env, `INSERT INTO sh_order_items (id, order_id, product_id, name, price_cents, qty, variant) VALUES (?,?,?,?,?,?,?)`,
        id('oi'), orderId, line.product.id, line.name, line.unit, line.qty, line.variant ? line.variant.name : '');
    }
    if (q.coupon) await run(env, `UPDATE sh_coupons SET used=used+1 WHERE id=?`, q.coupon.id);

    // The order is saved before this line runs, so a messenger that is down or
    // not configured costs the owner a notification, never a sale.
    const told = await telegram(
      env,
      String(q.settings?.telegram_chat || ''),
      orderMessage({ code, customer, phone, address: `${address}${city ? ' — ' + city : ''}`, total_cents: q.total, note }, q.lines.map((l) => ({ name: l.name, qty: l.qty, unit: l.unit })), tenant.name),
      // the shop's own bot, so a shop works before Cloudflare is touched
      String((q.settings as any)?.telegram_token || ''),
    );
    const pushed = await pushTenant(env, tenant.id, {
      title: `أوردر جديد ${code}`,
      body: `${customer} · ${egp(q.total)}`,
      url: `/owner/${slug}`,
      tag: `order-${code}`,
    });

    return Response.json(
      { ok: true, code, total: q.total, items: q.lines.length, notified: told.ok, pushed: pushed.sent },
      { status: 201 },
    );
  }

  const head = (title: string, desc: string, canonical: string, extra = '') => `<!doctype html><html lang="ar" dir="rtl"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${esc(canonical)}">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${esc(canonical)}"><meta property="og:type" content="website">
${extra}
<link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;800&display=swap" rel="stylesheet">
<style>
*{box-sizing:border-box}
body{margin:0;background:#fbfaf7;color:#12110f;font-family:Cairo,sans-serif;line-height:1.75}
header.top{position:sticky;top:0;z-index:20;background:#fffffff2;backdrop-filter:blur(8px);border-bottom:1px solid #e7e2d8}
.wrap{width:min(1120px,94vw);margin:0 auto}
header.top .topbar{display:flex;gap:12px;align-items:center;justify-content:space-between;padding:12px 0;flex-wrap:wrap}
.brand{font-weight:800;font-size:18px;text-decoration:none;color:inherit}
nav.cats{display:flex;gap:6px;overflow:auto;padding:0 0 10px}
nav.cats a{padding:6px 12px;border:1px solid #e2ddd3;border-radius:999px;text-decoration:none;font-size:13px;white-space:nowrap;color:inherit}
nav.cats a.on{background:#12110f;color:#fff;border-color:#12110f}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(205px,1fr));gap:16px;margin:18px 0 40px}
.card{background:#fff;border:1px solid #e7e2d8;border-radius:14px;overflow:hidden;display:flex;flex-direction:column}
.thumb{aspect-ratio:1;background:linear-gradient(135deg,#f2efe8,#e9e4d9);display:grid;place-items:center;font-size:34px;font-weight:800;color:#b9b2a4;text-decoration:none}
.thumb img{width:100%;height:100%;object-fit:cover}
.body{padding:12px;display:flex;flex-direction:column;gap:4px;flex:1}
.body a{text-decoration:none;color:inherit;font-weight:700;font-size:14.5px}
.price{font-weight:800}
.was{color:#9a948a;text-decoration:line-through;font-size:12px;margin-inline-start:6px}
.stock{font-size:11.5px;color:#6b665d}.stock.out{color:#a32626}
button{font:inherit;cursor:pointer}
.btn{display:inline-block;padding:10px 16px;border-radius:10px;border:1px solid #12110f;background:#12110f;color:#fff;text-decoration:none;font-weight:700;font-size:14px}
.btn.light{background:#fff;color:#12110f}.btn:disabled{opacity:.45;cursor:not-allowed}
.product{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:26px;margin:22px 0}
@media(max-width:780px){.product{grid-template-columns:1fr}.layout{grid-template-columns:1fr!important}}
.product .thumb{aspect-ratio:1;border-radius:18px;border:1px solid #e7e2d8;background:#fff;font-size:64px}
.crumbs{font-size:13px;color:#6b665d;margin-top:14px}.crumbs a{text-decoration:none;color:inherit}
h1{font-size:clamp(22px,4vw,32px);margin:6px 0 8px;line-height:1.3}
.desc{color:#3f3b35}
table.sum{width:100%;border-collapse:collapse;background:#fff;border:1px solid #e7e2d8;border-radius:12px;overflow:hidden}
table.sum td{padding:9px 12px;border-bottom:1px solid #f0ece3;font-size:14px}
table.sum tr:last-child td{border:0;font-weight:800}
aside.cart{background:#fff;border:1px solid #e7e2d8;border-radius:14px;padding:14px;position:sticky;top:76px}
.cartline{display:flex;justify-content:space-between;gap:8px;font-size:13.5px;padding:6px 0;border-bottom:1px dashed #ece7dc}
form.check{display:grid;gap:9px;margin-top:10px}
input,textarea{font:inherit;padding:10px 12px;border:1px solid #dcd6ca;border-radius:10px;background:#fff;width:100%}
.row2{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.track{display:flex;gap:10px;flex-wrap:wrap;margin-top:12px}
.step{flex:1;min-width:110px;background:#fff;border:1px solid #e7e2d8;border-radius:12px;padding:10px;font-size:13px;text-align:center}
.step.on{border-color:#12110f;background:#12110f;color:#fff}
footer{border-top:1px solid #e7e2d8;padding:22px 0 60px;color:#6b665d;font-size:13px}
.toast{position:fixed;bottom:18px;left:50%;transform:translateX(-50%);background:#12110f;color:#fff;padding:10px 18px;border-radius:999px;font-size:13px;opacity:0;pointer-events:none;transition:opacity .2s}
.toast.on{opacity:1}
</style></head><body>`;

  const nav = `<header class="top"><div class="wrap">
    <div class="topbar">
      <a class="brand" href="/shop/${esc(slug)}">${esc(tenant.name)}</a>
      <form method="get" style="display:flex;gap:6px;flex:1;max-width:340px">
        <input name="q" value="${esc(url.searchParams.get('q') || '')}" placeholder="ابحث عن منتج">
        <button class="btn light" type="submit">بحث</button>
      </form>
      <a class="btn light" href="/shop/${esc(slug)}#mine" id="mine">طلباتي</a>
    </div>
    <nav class="cats">
      <a class="${url.searchParams.get('cat') ? '' : 'on'}" href="/shop/${esc(slug)}">الكل</a>
      ${categories.map((c) => `<a class="${url.searchParams.get('cat') === c ? 'on' : ''}" href="/shop/${esc(slug)}?cat=${encodeURIComponent(c)}">${esc(c)}</a>`).join('')}
    </nav>
  </div></header>`;

  const footer = () => `<footer><div class="wrap">${esc(tenant.name)} · الأسعار بالجنيه المصري · الدفع عند الاستلام · الاسترجاع ١٤ يوم</div></footer></body></html>`;

  const orderCode = String(url.searchParams.get('order') || '').toUpperCase();
  if (orderCode) {
    const order = await first<any>(env, `SELECT * FROM sh_orders WHERE tenant_id=? AND code=?`, tenant.id, orderCode);
    if (!order) {
      return new Response(head('طلب مش موجود', '', `${origin}/shop/${slug}`) + nav + `<div class="wrap"><h1>مفيش طلب بالكود ده</h1><a class="btn" href="/shop/${slug}">رجوع للمتجر</a></div>${footer()}`, {
        status: 404,
        headers: { 'content-type': 'text/html; charset=utf-8' },
      });
    }
    const items = await all<any>(env, `SELECT * FROM sh_order_items WHERE order_id=?`, order.id);
    const steps = ['new', 'confirmed', 'shipped', 'delivered'];
    const labels: Record<string, string> = { new: 'اتسجل', confirmed: 'اتأكد', shipped: 'اتشحن', delivered: 'اتسلّم', cancelled: 'اتلغى' };
    const at = steps.indexOf(order.status);
    const cancelled = order.status === 'cancelled';
    // The customer keeps this link. It has to say the same thing the owner sees,
    // so the steps and the payment line both read from the same two columns.
    const paid = order.paid_at ? `<span class="tag done">مدفوع</span>` : `<span class="tag">الدفع عند الاستلام</span>`;
    const wa = String(tenant.phone || '').replace(/[^0-9]/g, '');
    const waText = encodeURIComponent(`استفسار عن طلب ${order.code} — ${egp(order.total_cents)}`);
    return new Response(
      head(`طلب ${order.code} — ${tenant.name}`, 'متابعة حالة الطلب', `${origin}/shop/${slug}?order=${order.code}`) + nav +
        `<div class="wrap"><h1>طلب ${esc(order.code)}</h1>
        <p class="desc">الحالة: <b>${esc(labels[order.status] || order.status)}</b> ${paid}</p>
        ${cancelled
          ? `<p class="desc">الطلب ده اتلغى. لو ده مش متوقع، كلمنا${wa ? ` على <a href="https://wa.me/${wa}?text=${waText}">واتساب</a>` : ''}.</p>`
          : `<div class="track">${steps.map((s, i) => `<div class="step ${at >= i ? 'on' : ''}">${labels[s]}</div>`).join('')}</div>`}
        <table class="sum" style="margin-top:16px">
          ${items.map((i) => `<tr><td>${esc(i.name)} × ${i.qty}</td><td>${egp(i.price_cents * i.qty)}</td></tr>`).join('')}
          <tr><td>التوصيل</td><td>${egp(order.shipping_cents)}</td></tr>
          ${order.discount_cents ? `<tr><td>خصم ${esc(order.coupon)}</td><td>-${egp(order.discount_cents)}</td></tr>` : ''}
          <tr><td>الإجمالي</td><td>${egp(order.total_cents)}</td></tr>
        </table>
        <p class="desc" style="margin-top:12px"><button class="btn light" type="button" id="follow">فعّل إشعارات الطلب</button> <span class="desc" id="pushmsg"></span></p>
        <script>
        (function(){
          var SLUG=${JSON.stringify(slug)}, CODE=${JSON.stringify(order.code)}, VAPID=${JSON.stringify(String((env as any).VAPID_PUBLIC || ''))};
          var btn=document.getElementById('follow'), msg=document.getElementById('pushmsg');
          function key(s){var p=(s+'='.repeat((4-s.length%4)%4)).replace(/-/g,'+').replace(/_/g,'/');var b=atob(p),o=new Uint8Array(b.length);for(var i=0;i<b.length;i++)o[i]=b.charCodeAt(i);return o}
          if(!btn)return;
          if(!('serviceWorker' in navigator)||!('PushManager' in window)||!VAPID){btn.hidden=true;return}
          btn.onclick=async function(){
            try{
              var reg=await navigator.serviceWorker.register('/sw.js');
              if(await Notification.requestPermission()!=='granted'){msg.textContent='الإذن مرفوض — فعّله من إعدادات المتصفح';return}
              var sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key(VAPID)});
              var r=await fetch('/api/push/order',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({slug:SLUG,code:CODE,subscription:sub.toJSON()})});
              msg.textContent=r.ok?'هيوصلك إشعار لما الطلب يتشحن ✓':'مش قادرين نسجل الجهاز';
            }catch(e){msg.textContent='خطأ: '+e.message}
          };
        })();
        </script>
        <p class="desc">${esc(order.address || '')}</p>
        ${wa && !cancelled ? `<p style="margin-top:14px"><a class="btn" href="https://wa.me/${wa}?text=${waText}">اسأل على واتساب</a></p>` : ''}
        <p class="desc" style="margin-top:10px"><a href="/shop/${esc(slug)}">رجوع للمتجر</a></p></div>${footer()}`,
      { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } },
    );
  }

  const productId = url.searchParams.get('p') || '';
  if (productId) {
    const p = products.find((x) => x.id === productId);
    if (!p) return new Response('not found', { status: 404 });
    const canonical = `${origin}/shop/${slug}?p=${p.id}`;
    const jsonld = JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'Product',
      name: p.name,
      description: p.description || `${p.name} من ${tenant.name}`,
      sku: p.sku || p.id,
      brand: { '@type': 'Brand', name: tenant.name },
      offers: {
        '@type': 'Offer',
        price: (p.price_cents / 100).toFixed(2),
        priceCurrency: 'EGP',
        availability: p.stock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
        url: canonical,
      },
    });
    return new Response(
      head(`${p.name} — ${tenant.name}`, (p.description || p.name).slice(0, 155), canonical, `<script type="application/ld+json">${jsonld}</script>`) + nav +
        `<div class="wrap"><div class="crumbs"><a href="/shop/${slug}">المتجر</a> / ${esc(p.category)}</div>
        <div class="product">
          <div class="thumb">${p.image_url ? `<img src="${esc(p.image_url)}" alt="${esc(p.name)}">` : esc([...p.name][0] || '★')}</div>
          <div>
            <h1>${esc(p.name)}</h1>
            <p class="price" style="font-size:24px">${egp(p.price_cents)}${p.compare_cents > p.price_cents ? `<span class="was">${egp(p.compare_cents)}</span>` : ''}</p>
            <p class="stock ${p.stock ? '' : 'out'}">${p.stock ? `متاح (${p.stock} قطعة)` : 'خلص من المخزن'}</p>
            <p class="desc">${esc(p.description || '')}</p>
            <div style="display:flex;gap:10px;align-items:center;margin-top:14px;flex-wrap:wrap">
              ${[
                `<button class="btn" data-id="${p.id}" data-variant="" data-name="${esc(p.name)}" data-price="${p.price_cents}" data-max="${p.stock}" ${p.stock ? '' : 'disabled'}>أضف للسلة — ${egp(p.price_cents)}</button>`,
                ...variants.filter((v: any) => v.product_id === p.id).map((v: any) =>
                  `<button class="btn light" data-id="${p.id}" data-variant="${esc(v.id)}" data-name="${esc(`${p.name} — ${v.name}`)}" data-price="${p.price_cents + Number(v.extra_cents || 0)}" data-max="${p.stock}" ${p.stock ? '' : 'disabled'}>${esc(v.name)} ${Number(v.extra_cents) ? `${Number(v.extra_cents) > 0 ? '+' : '−'}${egp(Math.abs(Number(v.extra_cents)))}` : ''}</button>`),
              ].join('')}
              <a class="btn light" href="/shop/${slug}#cart">السلة</a>
              <a class="btn light" href="/shop/${slug}">رجوع</a>
            </div>
            <p class="stock" style="margin-top:12px">التوصيل ٥٠ ج.م — مجاني فوق ١٠٠٠ ج.م · الدفع عند الاستلام</p>
          </div>
        </div></div>${footer()}`,
      { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=60' } },
    );
  }

  const q = (url.searchParams.get('q') || '').trim();
  const cat = (url.searchParams.get('cat') || '').trim();
  const shown = products.filter(
    (p) => (!cat || p.category === cat) && (!q || `${p.name} ${p.description}`.toLowerCase().includes(q.toLowerCase())),
  );
  const jsonld = JSON.stringify({
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'Store', name: tenant.name, url: `${origin}/shop/${slug}`, currenciesAccepted: 'EGP', paymentAccepted: 'الدفع عند الاستلام' },
      ...products.slice(0, 40).map((p) => ({
        '@type': 'Product',
        name: p.name,
        offers: {
          '@type': 'Offer',
          price: (p.price_cents / 100).toFixed(2),
          priceCurrency: 'EGP',
          availability: p.stock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
        },
      })),
    ],
  });

  const cards = shown
    .map(
      (p) => `<article class="card">
      <a class="thumb" href="/shop/${slug}?p=${p.id}">${p.image_url ? `<img src="${esc(p.image_url)}" alt="${esc(p.name)}" loading="lazy">` : esc([...p.name][0] || '★')}</a>
      <div class="body">
        <a href="/shop/${slug}?p=${p.id}">${esc(p.name)}</a>
        <span class="price">${(() => {
          const vs = variants.filter((v: any) => v.product_id === p.id);
          const from = vs.length ? Math.min(...vs.map((v: any) => p.price_cents + Number(v.extra_cents || 0))) : p.price_cents;
          return `${vs.length ? 'من ' : ''}${egp(Math.min(from, p.price_cents))}${p.compare_cents > p.price_cents ? `<span class="was">${egp(p.compare_cents)}</span>` : ''}`;
        })()}</span>
        <span class="stock ${p.stock ? '' : 'out'}">${p.stock ? `متاح ${p.stock}` : 'خلص'}${variants.some((v: any) => v.product_id === p.id) ? ` · ${variants.filter((v: any) => v.product_id === p.id).length} نوع` : ''}</span>
        <button class="btn light" data-id="${p.id}" data-variant="" data-name="${esc(p.name)}" data-price="${p.price_cents}" data-max="${p.stock}" ${p.stock ? '' : 'disabled'}>أضف للسلة</button>
      </div></article>`,
    )
    .join('');

  return new Response(
    head(
      `${tenant.name} — متجر أونلاين`,
      `${products.length} منتج بأسعار معلنة · توصيل لكل المحافظات · الدفع عند الاستلام.`,
      `${origin}/shop/${slug}`,
      `<script type="application/ld+json">${jsonld}</script>`,
    ) +
      nav +
      `<div class="wrap"><section id="minepanel" hidden style="margin:14px 0;padding:14px 16px;border:1px solid #e7e2d8;border-radius:12px;background:#fff"></section>
      <div style="display:grid;grid-template-columns:minmax(0,1fr) 330px;gap:20px;align-items:start" class="layout">
        <div>
          ${q ? `<p class="crumbs">نتايج البحث عن «${esc(q)}» — ${shown.length}</p>` : ''}
          <div class="grid">${cards || '<p class="desc">مفيش منتجات مطابقة.</p>'}</div>
        </div>
        <aside class="cart" id="cart">
          <h3 style="margin:0 0 8px">سلة الشراء</h3>
          <div id="lines" class="desc" style="font-size:13px">السلة فاضية</div>
          <table class="sum" style="margin-top:10px">
            <tr><td>المجموع</td><td id="sub">0</td></tr>
            <tr><td>الخصم</td><td id="dis">0</td></tr>
            <tr><td>التوصيل</td><td id="ship">—</td></tr>
            <tr><td>الإجمالي</td><td id="tot">0</td></tr>
          </table>
          <form class="check" id="co">
            <input name="coupon" placeholder="كود خصم (اختياري)" style="text-transform:uppercase">
            <input name="customer" placeholder="الاسم" required>
            <input name="phone" placeholder="الموبايل" required>
            <input name="address" placeholder="العنوان" required>
            <div class="row2"><input name="city" placeholder="المدينة"><input name="note" placeholder="ملاحظة"></div>
            <button class="btn" type="submit" id="pay">تأكيد الطلب — دفع عند الاستلام</button>
          </form>
          <p class="stock" id="msg" style="margin:8px 0 0"></p>
        </aside>
      </div></div>
      <div id="toast" class="toast"></div>
      <script>
      const SLUG=${JSON.stringify(slug)}, KEY='cart_'+SLUG;
      const money=c=>(c/100).toLocaleString('ar-EG')+' ج.م';
      const esc=t=>String(t==null?'':t).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
      let cart=JSON.parse(localStorage.getItem(KEY)||'{}');
      const save=()=>localStorage.setItem(KEY,JSON.stringify(cart));
      const toast=t=>{const el=document.getElementById('toast');el.textContent=t;el.classList.add('on');setTimeout(()=>el.classList.remove('on'),1600)};
      const items=()=>Object.values(cart).map(i=>({id:i.id,variant:i.variant||'',qty:i.qty}));
      const k=i=>i.id+'|'+(i.variant||'');
      async function quote(){
        if(!items().length){
          document.getElementById('lines').textContent='السلة فاضية';
          document.getElementById('sub').textContent='0';document.getElementById('dis').textContent='0';
          document.getElementById('ship').textContent='—';document.getElementById('tot').textContent='0';
          return;
        }
        const r=await fetch(location.pathname,{method:'POST',headers:{'content-type':'application/json'},
          body:JSON.stringify({action:'quote',items:items(),coupon:document.querySelector('[name=coupon]').value})});
        const d=await r.json();
        document.getElementById('lines').innerHTML=Object.values(cart).map(i=>'<div class="cartline"><span>'+esc(i.name)+' ×'+i.qty+'</span><span>'+money(i.price*i.qty)+' <button data-del="'+k(i)+'" style="border:0;background:none;color:#a32626">×</button></span></div>').join('');
        document.querySelectorAll('[data-del]').forEach(b=>b.onclick=()=>{delete cart[b.dataset.del];save();quote()});
        document.getElementById('sub').textContent=money(d.subtotal);
        document.getElementById('dis').textContent=d.discount?'-'+money(d.discount):'0';
        document.getElementById('ship').textContent=money(d.shipping);
        document.getElementById('tot').textContent=money(d.total);
        document.getElementById('msg').textContent=d.coupon_error||'';
      }
      document.querySelectorAll('button[data-price]').forEach(b=>b.onclick=()=>{
        const id=b.dataset.id,variant=b.dataset.variant||'',max=+b.dataset.max||0;
        const key=k({id,variant}),cur=cart[key]?cart[key].qty:0;
        if(cur>=max){toast('الكمية المتاحة '+max);return}
        cart[key]={id,variant,name:b.dataset.name,price:+b.dataset.price,qty:cur+1};
        save();quote();toast('اتضاف للسلة ✓');
      });
      document.querySelector('[name=coupon]').onblur=quote;
      document.getElementById('co').onsubmit=async e=>{
        e.preventDefault();const f=e.target,btn=document.getElementById('pay');
        btn.disabled=true;btn.textContent='بيتسجل…';
        const r=await fetch(location.pathname,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({
          items:items(),customer:f.customer.value,phone:f.phone.value,address:f.address.value,
          city:f.city.value,note:f.note.value,coupon:f.coupon.value})});
        const d=await r.json();
        if(!r.ok){document.getElementById('msg').textContent=d.error||'حصلت مشكلة';btn.disabled=false;btn.textContent='تأكيد الطلب — دفع عند الاستلام';return}
        localStorage.removeItem(KEY);cart={};
        remember(d.code);
        location.href='/shop/'+SLUG+'?order='+d.code;
      };

      const OK='orders_'+SLUG;
      const codes=()=>{try{return JSON.parse(localStorage.getItem(OK)||'[]')}catch{return[]}};
      const remember=c=>{const a=codes().filter(x=>x!==c);a.unshift(c);localStorage.setItem(OK,JSON.stringify(a.slice(0,20)))};
      const STATUS={new:'اتسجل',confirmed:'اتأكد',shipped:'اتشحن',delivered:'اتسلّم',cancelled:'اتلغى'};
      const panel=document.getElementById('minepanel');
      const mineBtn=document.getElementById('mine');
      const openMine=async()=>{
        const list=codes();
        panel.hidden=false;
        panel.scrollIntoView({behavior:'smooth',block:'start'});
        if(!list.length){panel.innerHTML='<b>طلباتي</b><p class="desc">لسه مفيش طلبات على الجهاز ده. أول طلب هيتسجل هنا تلقائيًا.</p>';return}
        const r=await fetch(location.pathname,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action:'mine',codes:list})});
        const d=await r.json();
        if(!d.ok||!d.orders.length){panel.innerHTML='<b>طلباتي</b><p class="desc">مفيش طلبات مطابقة.</p>';return}
        panel.innerHTML='<b>طلباتي</b>'+d.orders.map(o=>{
          const again=o.items.filter(i=>i.active&&i.stock>0);
          return '<div class="cartline" style="align-items:flex-start;flex-direction:column;gap:4px">'
            +'<span><b>'+esc(o.code)+'</b> · '+esc(STATUS[o.status]||o.status)+' · '+money(o.total)+'</span>'
            +'<span class="desc" style="font-size:12px">'+o.items.map(i=>esc(i.name)+' ×'+i.qty).join('، ')+'</span>'
            +(again.length?'<button class="btn light" type="button" data-again="'+o.code+'">اطلب تاني</button>':'')
            +'</div>';
        }).join('');
        panel.querySelectorAll('[data-again]').forEach(b=>b.onclick=()=>{
          const o=d.orders.find(x=>x.code===b.dataset.again);
          let added=0;
          o.items.forEach(i=>{
            if(!i.active||i.stock<=0)return;
            const key=i.id+'|';
            const qty=Math.min(i.qty,i.stock,(cart[key]?cart[key].qty:0)+i.qty)-((cart[key]?cart[key].qty:0));
            if(qty<=0)return;
            cart[key]={id:i.id,variant:'',name:i.name,price:i.price,qty:(cart[key]?cart[key].qty:0)+qty};
            added++;
          });
          save();quote();
          toast(added?'اتضاف للسلة من '+o.code:'الأصناف مش متاحة دلوقتي');
        });
      };
      if(panel&&mineBtn){
        mineBtn.onclick=e=>{e.preventDefault();openMine()};
        if(location.hash==='#mine')openMine();
      }
      quote();
      </script>${footer()}`,
    { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=30' } },
  );
};
