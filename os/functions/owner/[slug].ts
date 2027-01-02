import { all, first, run } from '../_lib/db';
import { put as storagePut } from '../_lib/storage';
import { id, type Env } from '../_lib/http';
import { checkOwner, clearLegacyCookie, cookie, csrfOk, makeSession, readSession, withFreshCsrf } from '../_lib/owner_auth';
import { pushRef } from '../_lib/push';

const esc = (v: unknown) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
const egp = (c: number) => `${Math.round((c || 0) / 100).toLocaleString('ar-EG')} ج.م`;

const shell = (title: string, body: string) => `<!doctype html>
<html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#171512">
<title>${esc(title)}</title>
<link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;800&display=swap" rel="stylesheet">
<style>
*{box-sizing:border-box}
:root{
  --ink:#171512; --paper:#f4f1ea; --card:#fff; --line:#e3ddd1; --muted:#6d675e;
  --brand:#FF6A00; --ok:#1f6b38; --warn:#a35a00; --bad:#a32626;
  --r:14px; --shadow:0 1px 2px rgba(23,21,18,.05),0 8px 24px -18px rgba(23,21,18,.35);
}
body{margin:0;background:var(--paper);color:var(--ink);font-family:Cairo,system-ui,sans-serif;
  line-height:1.6;-webkit-text-size-adjust:100%;padding-bottom:calc(24px + env(safe-area-inset-bottom))}
.wrap{width:min(1080px,100%);margin:0 auto;padding:0 clamp(12px,3vw,22px)}
a{color:inherit}
h1{font-size:clamp(18px,2.6vw,24px);margin:0;letter-spacing:-.2px}
h2{font-size:15px;margin:22px 0 10px}
h3{font-size:13px;margin:0 0 8px;color:var(--muted);font-weight:600}
.muted{color:var(--muted);font-size:13px;text-decoration:none}

/* top bar */
.top{position:sticky;top:0;z-index:20;display:flex;justify-content:space-between;align-items:center;gap:10px;
  padding:12px 0;background:color-mix(in srgb,var(--paper) 88%,transparent);backdrop-filter:blur(10px);border-bottom:1px solid var(--line)}
.top .whoami{display:flex;align-items:baseline;gap:8px;min-width:0}
.top .whoami h1{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.top .links{display:flex;gap:6px;align-items:center;flex-shrink:0}
.top .links a,.top .links button{font-size:12.5px;padding:8px 11px;border-radius:10px;border:1px solid var(--line);background:var(--card);text-decoration:none}

/* note */
.note{margin:12px 0 0;padding:10px 12px;border-radius:var(--r);background:#eaf5ee;color:var(--ok);font-size:13px;border:1px solid #cfe6d8}

/* stats */
.stats{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:8px;margin-top:14px}
@media(max-width:720px){.stats{grid-template-columns:repeat(2,minmax(0,1fr))}}
.stat{background:var(--card);border:1px solid var(--line);border-radius:var(--r);padding:11px 12px;box-shadow:var(--shadow)}
.stat span{display:block;font-size:11.5px;color:var(--muted)}
.stat b{display:block;font-size:clamp(17px,2.4vw,21px);letter-spacing:-.4px;font-variant-numeric:tabular-nums;margin-top:2px}
.stat i{font-style:normal;font-size:11px;color:var(--muted)}
.stat.accent b{color:var(--brand)}
.stat.warn b{color:var(--bad)}

/* tabs */
.tabs{position:sticky;top:57px;z-index:19;display:flex;gap:6px;overflow-x:auto;padding:12px 0 10px;margin-top:6px;
  background:var(--paper);scrollbar-width:none;-webkit-overflow-scrolling:touch}
.tabs::-webkit-scrollbar{display:none}
.tabs button{flex:0 0 auto;border:1px solid var(--line);background:var(--card);color:var(--muted);
  padding:9px 14px;border-radius:999px;font-size:13px;cursor:pointer;display:inline-flex;align-items:center;gap:6px}
.tabs button.on{background:var(--ink);color:#fff;border-color:var(--ink)}
.tabs button i{font-style:normal;background:var(--brand);color:#fff;border-radius:999px;font-size:11px;padding:0 6px;line-height:17px}
.tab{display:none;animation:fade .18s ease}
.tab.on{display:block}
@keyframes fade{from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:none}}

/* generic cards */
.item{background:var(--card);border:1px solid var(--line);border-radius:var(--r);padding:12px 13px;margin-bottom:9px;box-shadow:var(--shadow)}
.item .line{display:flex;align-items:center;gap:7px;flex-wrap:wrap}
.item .code{font-weight:800;font-size:14px;text-decoration:none;letter-spacing:.3px}
.item .amt{margin-inline-start:auto;font-size:15px;font-variant-numeric:tabular-nums}
.item .sub{font-size:12.5px;color:var(--muted);margin-top:3px}
.item .acts{display:flex;gap:6px;flex-wrap:wrap;margin-top:10px}
.empty{color:var(--muted);font-size:13.5px;background:var(--card);border:1px dashed var(--line);border-radius:var(--r);padding:22px;text-align:center}

/* buttons & inputs */
input,button{font:inherit}
input{padding:10px 11px;border:1px solid var(--line);border-radius:10px;background:#fdfcfa;min-width:0;color:var(--ink)}
input:focus,button:focus-visible{outline:2px solid var(--brand);outline-offset:1px}
input[type=file]{padding:7px;font-size:12px;max-width:100%}
button{padding:10px 14px;border-radius:10px;border:1px solid var(--ink);background:var(--ink);color:#fff;cursor:pointer;font-size:13px}
button.light{background:var(--card);color:var(--ink);border-color:var(--line)}
button.ghost{background:transparent;color:var(--muted);border-color:transparent;padding:8px 10px}
button.brand{background:var(--brand);border-color:var(--brand)}
.row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.f{display:inline-flex;gap:6px;align-items:center}
.f input{width:86px}
.field{display:grid;gap:4px;font-size:12px;color:var(--muted)}
.field input{width:100%}
.form-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:8px;align-items:end}
.form-grid .wide{grid-column:1/-1}
.tag{display:inline-block;font-size:11px;padding:2px 9px;border-radius:999px;background:#efeae0;color:var(--muted);white-space:nowrap}
.tag.pending{background:#fff2e2;color:var(--warn)}
.tag.confirmed,.tag.paid,.tag.done,.tag.delivered{background:#e8f5ec;color:var(--ok)}
.tag.shipped{background:#e8eefc;color:#1c3f8f}
.tag.cancelled,.tag.new{background:#fdecec;color:var(--bad)}
.tag.new{background:#fff;border:1px solid #f3c9c9}

/* products */
.prod .phead{display:flex;align-items:center;gap:9px}
.prod .phead img,.prod .phead .ph{width:44px;height:44px;border-radius:10px;object-fit:cover;background:#efeae0;flex:0 0 auto;
  display:grid;place-items:center;color:#b9b1a2;font-size:11px}
.prod .pname{flex:1;min-width:0;font-weight:700;font-size:15px;background:transparent;border-color:transparent;padding:6px 8px}
.prod .pname:hover{border-color:var(--line)}
.prod .pname:focus{background:#fff;border-color:var(--brand)}
.prod .pfields{display:grid;grid-template-columns:repeat(auto-fit,minmax(96px,1fr));gap:7px;margin-top:8px}
.prod .pfields label{display:grid;gap:3px;font-size:11.5px;color:var(--muted)}
.prod .pfields input{width:100%;padding:8px 9px}
.prod .pdesc{width:100%;margin-top:7px;padding:8px 9px;font-size:12.5px}
.prod .pfoot{display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-top:6px;padding-top:8px;border-top:1px dashed var(--line)}
.vchip{display:inline-flex;align-items:center;gap:3px;background:#f3efe7;border-radius:999px;padding:2px 4px 2px 9px;font-size:11.5px}
.vchip button{padding:0 6px;border:0;background:transparent;color:var(--muted);font-size:14px;line-height:1}

/* push */
.panel{background:var(--card);border:1px solid var(--line);border-radius:var(--r);padding:14px;box-shadow:var(--shadow)}
.panel .hint{font-size:12.5px;color:var(--muted);margin:8px 0 0}
.login{width:min(360px,92vw);margin:12vh auto;display:grid;gap:10px}
.err{color:var(--bad);font-size:13px}
</style></head><body><div class="wrap">${body}</div></body></html>`;

/** Every owner form carries the session's token. The handler refuses a POST
 *  without it, so another origin cannot make the owner act. */
const withCsrf = (page: string, token = '') =>
  token
    ? page.replace(/<form\b[^>]*>/g, (tag) =>
        tag.includes('method="post"') ? `${tag}<input type="hidden" name="csrf" value="${token}">` : tag,
      )
    : page;

const loginPage = (name: string, err = '', slug = '', demo = false) => shell(`دخول ${name}`, `
<div class="login"><h1>${esc(name)}</h1>
<p class="muted">لوحة صاحب النشاط — رابطك الخاص، مش جزء من نظام Egytronic.</p>
${err ? `<p class="err">${esc(err)}</p>` : ''}
${demo ? `<p style="margin:0 0 12px"><a class="btn" href="/owner/${slug}?demo=1">دخول الديمو من غير باسورد</a></p>` : ''}
<form method="post" style="display:grid;gap:9px">
<input type="hidden" name="action" value="login">
<input name="login" placeholder="اسم الدخول" autocomplete="username" required>
<input name="password" type="password" placeholder="كلمة السر" autocomplete="current-password" required>
<button>دخول</button></form></div>`);

async function dashboard(env: Env, s: any, slug: string, note = '') {
  const t = s.tenant_id;
  const today = new Date().toISOString().slice(0, 10);
  const bookings = await all<any>(env, `SELECT b.*, s.name AS service FROM bk_bookings b LEFT JOIN bk_services s ON s.id=b.service_id WHERE b.tenant_id=? ORDER BY b.slot_at DESC LIMIT 30`, t);
  const services = await all<any>(env, `SELECT * FROM bk_services WHERE tenant_id=? ORDER BY sort`, t);
  const orders = await all<any>(env, `SELECT * FROM sh_orders WHERE tenant_id=? ORDER BY created_at DESC LIMIT 20`, t);
  const newOrders = orders.filter((o: any) => o.status === 'new').length;
  const products = await all<any>(env, `SELECT * FROM sh_products WHERE tenant_id=? ORDER BY name LIMIT 30`, t);
  // Three is the point where a week of orders runs a shelf dry; anything under it
  // is worth seeing before a customer finds it sold out.
  const lowStock = products.filter((p: any) => p.active && Number(p.stock) <= 3);
  const variants = await all<any>(env, `SELECT * FROM sh_variants WHERE tenant_id=? ORDER BY sort, name`, t);
  const coupons = await all<any>(env, `SELECT * FROM sh_coupons WHERE tenant_id=? ORDER BY created_at DESC LIMIT 50`, t);
  const shopSet =
    (await first<any>(env, `SELECT * FROM sh_settings WHERE tenant_id=?`, t)) ||
    { shipping_cents: 5000, free_over_cents: 100000, city: 'القاهرة' };
  const pushState = await first<any>(
    env,
    `SELECT COUNT(*) AS n, MAX(last_ok) AS last_ok, MAX(last_note) AS last_note, MAX(acked_at) AS acked_at, MAX(failures) AS failures
     FROM push_subs WHERE tenant_id=? AND kind='owner' AND active=1`,
    t,
  );
  const money = await first<any>(env, `SELECT SUM(CASE WHEN status IN ('confirmed','done') THEN price_cents ELSE 0 END) AS earned, SUM(CASE WHEN status='pending' THEN price_cents ELSE 0 END) AS pending FROM bk_bookings WHERE tenant_id=?`, t);
  const shop = await first<any>(
    env,
    `SELECT COUNT(*) AS n,
       SUM(CASE WHEN status IN ('shipped','delivered') THEN total_cents ELSE 0 END) AS earned,
       SUM(CASE WHEN status IN ('new','confirmed') THEN total_cents ELSE 0 END) AS pending
     FROM sh_orders WHERE tenant_id=? AND status != 'cancelled'`,
    t,
  );

  const bRows = bookings.map((b: any) => `<tr>
    <td>${esc(b.slot_at.replace('T', ' '))}</td>
    <td>${esc(b.name)}<div class="muted">${esc(b.phone)}</div></td>
    <td>${esc(b.service || '—')}</td><td>${egp(b.price_cents)}</td>
    <td><span class="tag ${esc(b.status)}">${esc(b.status)}</span></td>
    <td class="row">${[
      b.status === 'pending' ? `<form method="post" class="f"><input type="hidden" name="action" value="booking"><input type="hidden" name="id" value="${esc(b.id)}"><input type="hidden" name="status" value="confirmed"><button>تأكيد</button></form>` : '',
      b.status === 'confirmed' ? `<form method="post" class="f"><input type="hidden" name="action" value="booking"><input type="hidden" name="id" value="${esc(b.id)}"><input type="hidden" name="status" value="done"><button class="light">تم</button></form>` : '',
      !['cancelled', 'done'].includes(b.status) ? `<form method="post" class="f"><input type="hidden" name="action" value="booking"><input type="hidden" name="id" value="${esc(b.id)}"><input type="hidden" name="status" value="cancelled"><button class="ghost">إلغاء</button></form>` : '',
    ].join('')}</td></tr>`).join('');

  const sRows = services.map((x: any) => `<tr><td>${esc(x.name)}</td><td>${egp(x.price_cents)}</td>
    <td><form method="post" class="f"><input type="hidden" name="action" value="price"><input type="hidden" name="service_id" value="${esc(x.id)}">
    <input name="price" inputmode="decimal" placeholder="سعر جديد"><button class="light">حفظ</button></form></td></tr>`).join('');

  // An order moves one step at a time and the customer's tracking page lights
  // the same steps, so the two can never disagree again.
  const ORDER_LABEL: Record<string, string> = {
    new: 'جديد', confirmed: 'اتأكد', shipped: 'اتشحن', delivered: 'اتسلّم', cancelled: 'اتلغى',
  };
  const ORDER_NEXT: Record<string, { step: string; label: string } | null> = {
    new: { step: 'confirm', label: 'اتأكد' },
    confirmed: { step: 'ship', label: 'اتشحن' },
    shipped: { step: 'deliver', label: 'اتسلّم' },
    delivered: null,
    cancelled: null,
  };
  const orderForm = (o: any, step: string, label: string, cls = '') =>
    `<form method="post" class="f"><input type="hidden" name="action" value="order"><input type="hidden" name="id" value="${esc(o.id)}">
     <input type="hidden" name="step" value="${esc(step)}"><button class="${cls}">${esc(label)}</button></form>`;

  const oRows = orders.map((o: any) => {
    const next = ORDER_NEXT[o.status];
    return `<tr><td><a href="/owner/${esc(slug)}?slip=${esc(o.code)}">${esc(o.code)}</a></td>
    <td>${esc(o.customer)}<div class="muted">${esc(o.phone)}</div></td><td>${egp(o.total_cents)}</td>
    <td><span class="tag ${esc(o.status)}">${esc(ORDER_LABEL[o.status] || o.status)}</span>
    ${o.paid_at ? '<span class="tag done">مدفوع</span>' : '<span class="tag">عند الاستلام</span>'}</td>
    <td class="row">${[
      next ? orderForm(o, next.step, next.label) : '',
      !o.paid_at && o.status !== 'cancelled' ? orderForm(o, 'paid', 'تم الدفع', 'light') : '',
      ['new', 'confirmed', 'shipped'].includes(o.status) ? orderForm(o, 'cancel', 'إلغاء', 'ghost') : '',
    ].join('')}</td></tr>`;
  }).join('');

  return shell(s.name, withCsrf(`
<header class="top">
  <div class="whoami"><h1>${esc(s.name)}</h1><span class="muted">لوحة النشاط</span></div>
  <div class="links">
    <a href="/book/${esc(slug)}" target="_blank" rel="noopener">الحجز ↗</a>
    <a href="/shop/${esc(slug)}" target="_blank" rel="noopener">المتجر ↗</a>
    <form method="post"><input type="hidden" name="action" value="logout"><button class="light">خروج</button></form>
  </div>
</header>

${note ? `<p class="note">${esc(note)}</p>` : ''}

<section class="stats">
  <div class="stat ${newOrders ? 'accent' : ''}"><span>طلبات جديدة</span><b>${newOrders}</b></div>
  <div class="stat"><span>مبيعات المتجر</span><b>${egp(shop?.earned || 0)}</b><i>${shop?.n || 0} طلب</i></div>
  <div class="stat"><span>محصّل حجوزات</span><b>${egp(money?.earned || 0)}</b><i>${egp(money?.pending || 0)} منتظر</i></div>
  <div class="stat"><span>حجوزات النهاردة</span><b>${bookings.filter((b: any) => b.slot_at.slice(0, 10) === today).length}</b></div>
  <div class="stat ${lowStock.length ? 'warn' : ''}"><span>مخزون قليل</span><b>${lowStock.length}</b><i>${lowStock.length ? 'راجع المنتجات' : 'تمام'}</i></div>
</section>

<nav class="tabs" role="tablist">
  <button type="button" data-tab="orders" class="on">الطلبات ${newOrders ? `<i>${newOrders}</i>` : ''}</button>
  <button type="button" data-tab="products">المنتجات <i>${products.filter((x: any) => x.active).length}</i></button>
  <button type="button" data-tab="bookings">الحجوزات</button>
  <button type="button" data-tab="codes">الكوبونات</button>
  <button type="button" data-tab="setup">الإعدادات</button>
  <button type="button" data-tab="push">الإشعارات</button>
</nav>

<main>
<section class="tab on" id="tab-orders">
  ${orders.map((o: any) => {
    const next = ORDER_NEXT[o.status];
    return `<article class="item">
      <div class="line">
        <a class="code" href="/owner/${esc(slug)}?slip=${esc(o.code)}">${esc(o.code)}</a>
        <span class="tag ${esc(o.status)}">${esc(ORDER_LABEL[o.status] || o.status)}</span>
        <span class="tag ${o.paid_at ? 'paid' : ''}">${o.paid_at ? 'مدفوع' : 'عند الاستلام'}</span>
        <b class="amt">${egp(o.total_cents)}</b>
      </div>
      <div class="sub">${esc(o.customer)} · ${esc(o.phone)}</div>
      <div class="acts">${[
        next ? orderForm(o, next.step, next.label, 'brand') : '',
        !o.paid_at && o.status !== 'cancelled' ? orderForm(o, 'paid', 'تم الدفع', 'light') : '',
        ['new', 'confirmed', 'shipped'].includes(o.status) ? orderForm(o, 'cancel', 'إلغاء', 'ghost') : '',
      ].join('')}</div>
    </article>`;
  }).join('') || '<p class="empty">مفيش طلبات لسه — أول أوردر من المتجر هيظهر هنا على طول.</p>'}
</section>

<section class="tab" id="tab-products">
  ${products.map((x: any) => `<article class="item prod">
    <form method="post">
      <input type="hidden" name="action" value="product_save"><input type="hidden" name="id" value="${esc(x.id)}">
      <div class="phead">
        ${x.image_url ? `<img src="${esc(x.image_url)}" alt="">` : '<div class="ph">بدون</div>'}
        <input class="pname" name="name" value="${esc(x.name)}" aria-label="اسم المنتج">
        <span class="tag ${x.active ? 'confirmed' : 'cancelled'}">${x.active ? 'معروض' : 'موقوف'}</span>
      </div>
      <div class="pfields">
        <label>السعر <input name="price" value="${(x.price_cents / 100).toFixed(2)}" inputmode="decimal"></label>
        <label>قبل الخصم <input name="compare" value="${x.compare_cents ? (x.compare_cents / 100).toFixed(2) : ''}" inputmode="decimal" placeholder="—"></label>
        <label>المخزون <input name="stock" value="${x.stock}" inputmode="numeric"></label>
        <label>التصنيف <input name="category" value="${esc(x.category || 'عام')}"></label>
      </div>
      <input class="pdesc" name="description" value="${esc(x.description || '')}" placeholder="وصف قصير يظهر في المتجر">
      <div class="acts"><button class="brand">حفظ</button></div>
    </form>
    <div class="pfoot">
      ${variants.filter((v: any) => v.product_id === x.id).map((v: any) => `<span class="vchip">${esc(v.name)}${Number(v.extra_cents) ? ` ${Number(v.extra_cents) > 0 ? '+' : '−'}${egp(Math.abs(Number(v.extra_cents)))}` : ''}
        <form method="post" style="display:inline"><input type="hidden" name="action" value="variant_del"><input type="hidden" name="id" value="${esc(v.id)}"><button title="حذف">×</button></form></span>`).join('')}
      <form method="post" class="f"><input type="hidden" name="action" value="variant_add"><input type="hidden" name="product_id" value="${esc(x.id)}">
        <input name="name" placeholder="مقاس/لون" style="width:96px"><input name="extra" placeholder="+ج.م" inputmode="decimal" style="width:66px">
        <button class="light">+ نوع</button></form>
      <form method="post" enctype="multipart/form-data" class="f">
        <input type="hidden" name="action" value="product_image"><input type="hidden" name="id" value="${esc(x.id)}">
        <input type="file" name="photo" accept="image/*"><button class="light">ارفع صورة</button></form>
      ${x.active
        ? `<form method="post" class="f"><input type="hidden" name="action" value="product_off"><input type="hidden" name="id" value="${esc(x.id)}"><button class="ghost">إيقاف</button></form>`
        : `<form method="post" class="f"><input type="hidden" name="action" value="product_on"><input type="hidden" name="id" value="${esc(x.id)}"><input type="hidden" name="name" value="عرض"><button class="light">تشغيل</button></form>`}
    </div>
  </article>`).join('') || '<p class="empty">مفيش منتجات — ضيف أول منتج من تحت.</p>'}
  <form method="post" class="item form-grid">
    <input type="hidden" name="action" value="product_add">
    <label class="field wide">منتج جديد <input name="name" placeholder="مثال: كيك شوكولاتة" required></label>
    <label class="field">السعر <input name="price" placeholder="0.00" inputmode="decimal"></label>
    <button class="brand">إضافة منتج</button>
  </form>
</section>

<section class="tab" id="tab-bookings">
  <h3>الحجوزات</h3>
  ${bookings.map((b: any) => `<article class="item">
    <div class="line">
      <b>${esc(b.slot_at.replace('T', ' ').slice(0, 16))}</b>
      <span class="tag ${esc(b.status)}">${esc(b.status === 'pending' ? 'منتظر' : b.status === 'done' ? 'تم' : b.status === 'cancelled' ? 'ملغي' : 'مؤكد')}</span>
      <b class="amt">${egp(b.price_cents)}</b>
    </div>
    <div class="sub">${esc(b.name)} · ${esc(b.phone)} · ${esc(b.service || '—')}</div>
    <div class="acts">${[
      b.status === 'pending' ? `<form method="post" class="f"><input type="hidden" name="action" value="booking"><input type="hidden" name="id" value="${esc(b.id)}"><input type="hidden" name="status" value="confirmed"><button class="brand">تأكيد</button></form>` : '',
      b.status === 'confirmed' ? `<form method="post" class="f"><input type="hidden" name="action" value="booking"><input type="hidden" name="id" value="${esc(b.id)}"><input type="hidden" name="status" value="done"><button class="light">تم</button></form>` : '',
      !['cancelled', 'done'].includes(b.status) ? `<form method="post" class="f"><input type="hidden" name="action" value="booking"><input type="hidden" name="id" value="${esc(b.id)}"><input type="hidden" name="status" value="cancelled"><button class="ghost">إلغاء</button></form>` : '',
    ].join('')}</div>
  </article>`).join('') || '<p class="empty">مفيش حجوزات لسه.</p>'}

  <h3>الخدمات والأسعار</h3>
  ${services.map((x: any) => `<article class="item">
    <div class="line"><b>${esc(x.name)}</b><b class="amt">${egp(x.price_cents)}</b></div>
    <form method="post" class="f" style="margin-top:8px"><input type="hidden" name="action" value="price"><input type="hidden" name="service_id" value="${esc(x.id)}">
      <input name="price" inputmode="decimal" placeholder="سعر جديد" style="width:110px"><button class="light">حفظ</button></form>
  </article>`).join('') || '<p class="empty">مفيش خدمات.</p>'}
  <form method="post" class="item form-grid">
    <input type="hidden" name="action" value="service_add">
    <label class="field wide">خدمة جديدة <input name="name" placeholder="مثال: قص شعر"></label>
    <label class="field">السعر <input name="price" inputmode="decimal" placeholder="0.00"></label>
    <button class="brand">إضافة</button>
  </form>
</section>

<section class="tab" id="tab-codes">
  ${coupons.map((c: any) => `<article class="item">
    <div class="line">
      <b class="code">${esc(c.code)}</b>
      <span class="tag ${c.active ? 'confirmed' : 'cancelled'}">${c.active ? 'شغال' : 'موقوف'}</span>
      <b class="amt">${c.kind === 'percent' ? `${Number(c.value)}%` : egp(Number(c.value))}</b>
    </div>
    <div class="sub">${Number(c.min_total_cents) ? `أقل مبلغ ${egp(Number(c.min_total_cents))} · ` : ''}استخدام ${Number(c.used || 0)}/${Number(c.max_uses || 0)}</div>
    <div class="acts"><form method="post" class="f"><input type="hidden" name="action" value="coupon_toggle"><input type="hidden" name="id" value="${esc(c.id)}">
      <button class="${c.active ? 'ghost' : 'light'}">${c.active ? 'إيقاف' : 'تشغيل'}</button></form></div>
  </article>`).join('') || '<p class="empty">مفيش كوبونات — اعمل واحد يجيب لك أوردرات.</p>'}
  <form method="post" class="item form-grid">
    <input type="hidden" name="action" value="coupon_add">
    <label class="field">الكود <input name="code" placeholder="SUMMER15" required></label>
    <label class="field">النوع <select name="kind"><option value="percent">%</option><option value="fixed">جنيه</option></select></label>
    <label class="field">القيمة <input name="value" inputmode="decimal" placeholder="15"></label>
    <label class="field">أقل مبلغ <input name="min" inputmode="decimal" placeholder="0"></label>
    <label class="field">عدد مرات <input name="max_uses" inputmode="numeric" placeholder="100"></label>
    <button class="brand">إضافة كوبون</button>
  </form>
</section>

<section class="tab" id="tab-setup">
  <h3>إعدادات المتجر</h3>
  <form method="post" class="item form-grid">
    <input type="hidden" name="action" value="shop_settings">
    <label class="field">الشحن (ج.م) <input name="shipping" value="${(shopSet.shipping_cents / 100).toFixed(2)}" inputmode="decimal"></label>
    <label class="field">مجاني فوق (ج.م) <input name="free_over" value="${(shopSet.free_over_cents / 100).toFixed(2)}" inputmode="decimal"></label>
    <label class="field">المدينة <input name="city" value="${esc(shopSet.city || '')}"></label>
    <button class="brand">حفظ</button>
  </form>
</section>

<section class="tab" id="tab-push">
  <h3>إشعارات الموبايل</h3>
  <div class="panel">
    <div class="row">
      <button type="button" class="brand" id="pushon">فعّل على الجهاز ده</button>
      <button type="button" class="light" id="pushtest">ابعت إشعار تجريبي</button>
    </div>
    <p class="hint" id="pushmsg">${(env as any).VAPID_PUBLIC ? 'بيوصل حتى لو الصفحة مقفولة — على iPhone لازم تضيف الموقع للشاشة الرئيسية الأول.' : 'مفاتيح VAPID مش متظبطة على السيرفر'}</p>
    <div class="row" style="margin-top:12px">
      <button type="button" class="light" id="pushlocal">جرّب إشعار من غير إنترنت</button>
      <span class="muted" id="pushlocalmsg">بيقول لو الموبايل نفسه بيسمح بالإشعارات</span>
    </div>
    <div class="row" style="margin-top:12px">
      <button type="button" class="light" id="pushrepair">صلّح الإشعارات من الأول</button>
      <span class="muted" id="pushrepairmsg">بيمسح التسجيل القديم ويجيب واحد جديد</span>
    </div>
    <p class="hint">
      ${pushState && pushState.n
        ? `الأجهزة المفعّلة: <b>${pushState.n}</b> · آخر إرسال: <b>${esc(String(pushState.last_ok || '—'))}</b> · وصل للجهاز: <b>${esc(String(pushState.acked_at || 'لسه'))}</b> · رد جوجل: <b>${esc(String(pushState.last_note || '—'))}</b>`
        : 'مفيش جهاز مفعّل على الحساب ده لسه.'}
    </p>
  </div>
</section>
</main>

<script>
(function(){
  var tabs = Array.prototype.slice.call(document.querySelectorAll('.tabs [data-tab]'));
  var show = function(id){
    Array.prototype.forEach.call(document.querySelectorAll('.tab'), function(t){ t.classList.toggle('on', t.id === 'tab-' + id); });
    tabs.forEach(function(b){ b.classList.toggle('on', b.getAttribute('data-tab') === id); });
    try { history.replaceState(null, '', '#' + id); } catch (e) {}
    window.scrollTo(0, 0);
  };
  tabs.forEach(function(b){ b.addEventListener('click', function(){ show(b.getAttribute('data-tab')); }); });
  var start = (location.hash || '').replace('#', '');
  if (start && document.getElementById('tab-' + start)) show(start);
})();
</script>
<script>
(function(){
  var SLUG = ${JSON.stringify(slug)};
  var VAPID = ${JSON.stringify(String((env as any).VAPID_PUBLIC || ''))};
  // The same token every form carries: the push endpoints take the cookie for
  // identity and this header for proof the request came from this page. It is
  // printed here by the server rather than read from the DOM, because a session
  // minted before the token existed renders no form to read it from.
  var CSRF = ${JSON.stringify(String(s.csrf || ''))} || (document.querySelector('input[name="csrf"]') || {}).value || '';
  var msg = function(t){ document.getElementById('pushmsg').textContent = t; };
  var key = function(s){
    var p = (s + '='.repeat((4 - s.length % 4) % 4)).replace(/-/g,'+').replace(/_/g,'/');
    var b = atob(p), o = new Uint8Array(b.length);
    for (var i = 0; i < b.length; i++) o[i] = b.charCodeAt(i);
    return o;
  };
  // Two cookies of one name (the old /owner/<slug> copy plus the new one) made
  // the page print a token the /api call never carried. One silent reload
  // settles the pair; the flag stops it looping if it is something else.
  var heal = function(){
    msg('الصفحة قديمة — بنحدثها لك');
    if (!sessionStorage.getItem('csrfHeal')) {
      sessionStorage.setItem('csrfHeal', '1');
      setTimeout(function(){ location.reload(); }, 900);
    }
  };
  var post = function(path, body){
    return fetch(path, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json', 'x-csrf': CSRF },
      body: JSON.stringify(body),
    });
  };
  document.getElementById('pushon').onclick = async function(){
    try {
      if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
        return msg('المتصفح ده مش بيدعم الإشعارات — على iPhone ضيف الموقع للشاشة الرئيسية الأول وبعدين افتحه من الأيقونة');
      }
      if (!VAPID) return msg('مفاتيح VAPID مش متظبطة على السيرفر');
      // The permission prompt has to happen inside the click, before anything is
      // awaited: Safari forgets the gesture across an await and then silently
      // refuses to ask.
      var perm = await Notification.requestPermission();
      if (perm !== 'granted') return msg('الإذن مرفوض — فعّله من إعدادات المتصفح، وبعدها اعمل تحديث');
      var reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
      // On a device that has never run this page, register() answers while the
      // worker is still installing, and subscribing there throws
      // "no active Service Worker". Wait for activation, but never forever.
      if (!reg.active) {
        reg = await Promise.race([
          navigator.serviceWorker.ready,
          new Promise(function(_, no){ setTimeout(function(){ no(new Error('السيرفيس وركر متأخر — اعمل تحديث وجرب تاني')); }, 8000); }),
        ]);
      }
      var sub = (await reg.pushManager.getSubscription()) ||
        (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key(VAPID) }));
      var r = await post('/api/push/subscribe', { slug: SLUG, subscription: sub.toJSON() });
      var d = await r.json().catch(function(){ return {}; });
      if (r.status === 403) return heal();
      if (!r.ok) return msg('مشكلة: ' + (d.error || r.status));
      sessionStorage.removeItem('csrfHeal');
      msg('اتفعّلت ✓ — دوس «ابعت إشعار تجريبي»');
    } catch (e) {
      var said = String((e && e.message) || e);
      msg(/active Service Worker|ServiceWorker/i.test(said)
        ? 'السيرفيس وركر لسه بيشتغل — استنى ثانية ودوس تاني'
        : 'مشكلة: ' + said);
    }
  };
  // No network, no server: if this one does not appear either, the phone or the
  // browser is blocking notifications and no amount of pushing will change it.
  document.getElementById('pushlocal').onclick = async function(){
    try {
      var reg = await navigator.serviceWorker.ready;
      await reg.showNotification('تجربة من الموقع', {
        body: 'لو شفت الإشعار ده، الموبايل بيسمح بالإشعارات.',
        dir: 'rtl', lang: 'ar', icon: '/favicon.ico',
      });
      document.getElementById('pushlocalmsg').textContent = 'اتعرض — يعني المشكلة في التوصيل مش في الموبايل';
    } catch (e) {
      document.getElementById('pushlocalmsg').textContent = 'الموبايل رافض يعرض إشعارات: ' + ((e && e.message) || e);
    }
  };
  // A subscription made against an older worker, or against a VAPID key that has
  // since been rotated, keeps answering 201 from the push service and dies on the
  // phone: nothing in the response says so. Rebuilding it from zero is the only
  // way to rule that out, so it is one button.
  document.getElementById('pushrepair').onclick = async function(){
    var say = function(t){ document.getElementById('pushrepairmsg').textContent = t; };
    try {
      if (!('serviceWorker' in navigator) || !('PushManager' in window)) return say('المتصفح ده مش بيدعم الإشعارات');
      if (!VAPID) return say('مفاتيح VAPID مش متظبطة على السيرفر');
      var perm = await Notification.requestPermission();
      if (perm !== 'granted') return say('الإذن مرفوض — فعّله من إعدادات المتصفح');
      for (const old of await navigator.serviceWorker.getRegistrations()) {
        try { const s0 = await old.pushManager.getSubscription(); if (s0) await s0.unsubscribe(); } catch (e) {}
        try { await old.unregister(); } catch (e) {}
      }
      say('مسحت التسجيل القديم…');
      await navigator.serviceWorker.register('/sw.js?v=' + Date.now(), { scope: '/', updateViaCache: 'none' });
      var reg = await navigator.serviceWorker.ready;
      var sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key(VAPID) });
      var r = await post('/api/push/subscribe', { slug: SLUG, subscription: sub.toJSON() });
      if (r.status === 403) return heal();
      if (!r.ok) return say('التسجيل فشل: ' + r.status);
      say('اتسجل من جديد — بيبعت تجربة…');
      var t = await post('/api/push/test', { slug: SLUG });
      var d = await t.json().catch(function(){ return {}; });
      say(t.ok
        ? 'اتبعت لـ ' + (d.sent || 0) + ' جهاز — استنى ٥ ثواني، ولو مفيش حاجة قولّي'
        : 'التجربة رجّعت ' + t.status + ' — اعمل تحديث ودوس تاني');
      if (t.ok) setTimeout(function(){ location.reload(); }, 6000);
    } catch (e) { say('فشل: ' + ((e && e.message) || e)); }
  };
  document.getElementById('pushtest').onclick = async function(){
    try {
      var r = await post('/api/push/test', { slug: SLUG });
      var d = await r.json().catch(function(){ return {}; });
      if (r.status === 403) return heal();
      if (!r.ok) return msg(d.error || ('مشكلة: ' + r.status));
      sessionStorage.removeItem('csrfHeal');
      if (d.sent) {
        msg('اتبعث لـ ' + d.sent + ' جهاز — استنى ٥ ثواني، الصفحة هتتحدث لوحدها');
        setTimeout(function(){ location.reload(); }, 6000);
        return;
      }
      msg(d.configured
        ? 'مفيش جهاز مشترك — دوس «فعّل على الجهاز ده» الأول'
        : 'مفاتيح VAPID مش متظبطة على السيرفر');
    } catch (e) { msg('خطأ: ' + e.message); }
  };
})();
</script>
`, s.csrf));
}

export const onRequest = async (context: any): Promise<Response> => {
  const env: Env = context.env;
  const slug = String(context.params.slug || '');
  const tenant = await first<any>(env, `SELECT * FROM bk_tenants WHERE slug=?`, slug);
  if (!tenant) return new Response('not found', { status: 404 });
  const html = (body: string, status = 200) =>
    new Response(body, { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });

  if (context.request.method === 'POST') {
    const form = await context.request.formData();
    const action = String(form.get('action') || '');
    if (action === 'login') {
      const ip = context.request.headers.get('cf-connecting-ip') || 'unknown';
      const recent = await first<any>(
        env,
        `SELECT COUNT(*) AS n FROM cl_login_fails WHERE tenant_slug=? AND ip=? AND ts > datetime('now','-10 minutes')`,
        slug,
        ip,
      );
      if ((recent?.n || 0) >= 10) return html(loginPage(tenant.name, 'محاولات كتير. استنى عشر دقايق.', slug, Number((tenant as any).demo) === 1), 429);

      const session = await checkOwner(env, slug, String(form.get('login') || ''), String(form.get('password') || ''));
      if (!session) {
        await run(env, `INSERT INTO cl_login_fails (id, tenant_slug, ip) VALUES (?,?,?)`, id('lf'), slug, ip);
        return html(loginPage(tenant.name, 'البيانات غلط.', slug, Number((tenant as any).demo) === 1), 401);
      }
      await run(env, `DELETE FROM cl_login_fails WHERE tenant_slug=? AND ip=?`, slug, ip);
      return new Response(null, {
        status: 303,
        headers: { location: `/owner/${slug}`, 'set-cookie': cookie(slug, await makeSession(session, env)) },
      });
    }
    const session = await readSession(context.request, env, slug);
    if (!session) return html(loginPage(tenant.name, 'الجلسة انتهت، ادخل تاني.', slug, Number((tenant as any).demo) === 1), 401);
    if (!csrfOk(session, String(form.get('csrf') || ''))) {
      return html(await dashboard(env, session, slug, 'الصفحة قديمة — أعد تحميلها وجرّب تاني'), 403);
    }
    if (action === 'logout') {
      return new Response(null, { status: 303, headers: { location: `/owner/${slug}`, 'set-cookie': cookie(slug, '', 0) } });
    }
    const t = session.tenant_id;
    const back = (m?: string) =>
      new Response(null, {
        status: 303,
        headers: { location: `/owner/${slug}${m ? `?m=${encodeURIComponent(m)}` : ''}` },
      });
    if (action === 'booking') {
      const status = String(form.get('status') || '');
      if (!['confirmed', 'done', 'cancelled'].includes(status)) return html(await dashboard(env, session, slug, 'حالة غير معروفة'), 422);
      const owned = await first<any>(env, `SELECT id FROM bk_bookings WHERE id=? AND tenant_id=?`, String(form.get('id') || ''), t);
      if (!owned) return html(await dashboard(env, session, slug, 'الحجز ده مش بتاعك'), 404);
      await run(env, `UPDATE bk_bookings SET status=? WHERE id=? AND tenant_id=?`, status, owned.id, t);
      return back();
    }
    if (action === 'price') {
      const value = Number.parseFloat(String(form.get('price') || '').replace(/[^\d.]/g, ''));
      if (!Number.isFinite(value) || value < 0) return html(await dashboard(env, session, slug, 'سعر غير صالح'), 422);
      await run(env, `UPDATE bk_services SET price_cents=? WHERE id=? AND tenant_id=?`, Math.round(value * 100), String(form.get('service_id') || ''), t);
      return back();
    }
    if (action === 'service_add') {
      const name = String(form.get('name') || '').trim().slice(0, 80);
      if (!name) return html(await dashboard(env, session, slug, 'اسم الخدمة مطلوب'), 422);
      const value = Number.parseFloat(String(form.get('price') || '').replace(/[^\d.]/g, '')) || 0;
      await run(env, `INSERT INTO bk_services (id, tenant_id, name, price_cents) VALUES (?,?,?,?)`, id('sv'), t, name, Math.round(value * 100));
      return back();
    }
    if (action === 'product_add') {
      const name = String(form.get('name') || '').trim().slice(0, 80);
      const value = Number.parseFloat(String(form.get('price') || '').replace(/[^\d.]/g, '')) || 0;
      if (!name) return html(await dashboard(env, session, slug, 'اسم المنتج مطلوب'), 422);
      await run(env, `INSERT INTO sh_products (id, tenant_id, name, price_cents, stock) VALUES (?,?,?,?,?)`, id('pr'), t, name, Math.round(value * 100), 10);
      return back();
    }
    if (action === 'product_image') {
      const file = form.get('photo');
      const pid = String(form.get('id') || '');
      if (!(file instanceof File) || file.size === 0) return back('ارفع صورة الأول');
      if (file.size > 4_000_000) return back('الصورة أكبر من ٤ ميجا');
      const ext = (file.name.match(/\.\w+$/) || ['.jpg'])[0].toLowerCase();
      const key = `img/${t}/${Date.now().toString(36)}${ext}`;
      const saved = await storagePut(env, key, await file.arrayBuffer(), file.type || 'image/jpeg');
      await run(env, `UPDATE sh_products SET image_url=? WHERE id=? AND tenant_id=?`, saved.url, pid, t);
      return back('اتحفظت الصورة');
    }

    if (action === 'product_save') {
      const owned = await first<any>(env, `SELECT * FROM sh_products WHERE id=? AND tenant_id=?`, String(form.get('id') || ''), t);
      if (!owned) return back('المنتج ده مش بتاعك');
      const num = (v: unknown) => {
        const n = Number.parseFloat(String(v || '').replace(/[^\d.]/g, ''));
        return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : null;
      };
      const name = String(form.get('name') ?? owned.name).trim().slice(0, 80) || owned.name;
      const price = num(form.get('price'));
      if (price === null) return back('السعر غير صالح');
      const compare = num(form.get('compare'));
      const stockRaw = String(form.get('stock') ?? '').replace(/[^\d]/g, '');
      const stock = stockRaw === '' ? owned.stock : Math.min(999999, Number(stockRaw));
      const category = String(form.get('category') ?? owned.category ?? 'عام').trim().slice(0, 40) || 'عام';
      const description = String(form.get('description') ?? owned.description ?? '').trim().slice(0, 400);
      await run(env, `UPDATE sh_products SET name=?, price_cents=?, compare_cents=?, stock=?, category=?, description=? WHERE id=? AND tenant_id=?`,
        name, price, compare === null ? 0 : compare, stock, category, description, owned.id, t);
      return back('اتحفظ المنتج');
    }
    if (action === 'shop_settings') {
      const cents = (v: unknown) => {
        const n = Number.parseFloat(String(v || '').replace(/[^\d.]/g, ''));
        return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : 0;
      };
      const shipping = cents(form.get('shipping'));
      const freeOver = cents(form.get('free_over'));
      const city = String(form.get('city') || '').trim().slice(0, 60) || 'القاهرة';
      const found = await first<any>(env, `SELECT tenant_id FROM sh_settings WHERE tenant_id=?`, t);
      if (found) {
        await run(
          env,
          `UPDATE sh_settings SET shipping_cents=?, free_over_cents=?, city=?, updated_at=datetime('now') WHERE tenant_id=?`,
          shipping, freeOver, city, t,
        );
      } else {
        await run(env, `INSERT INTO sh_settings (tenant_id, shipping_cents, free_over_cents, city) VALUES (?,?,?,?)`, t, shipping, freeOver, city);
      }
      return back('اتحفظت إعدادات المتجر');
    }
    if (action === 'product_off') {
      await run(env, `UPDATE sh_products SET active=0 WHERE id=? AND tenant_id=?`, String(form.get('id') || ''), t);
      return back();
    }
    if (action === 'product_on') {
      await run(env, `UPDATE sh_products SET active=1 WHERE id=? AND tenant_id=?`, String(form.get('id') || ''), t);
      return back();
    }
    if (action === 'variant_add') {
      const pid = String(form.get('product_id') || '');
      const name = String(form.get('name') || '').trim().slice(0, 40);
      if (!name) return back('اكتب اسم النوع');
      const owned = await first<any>(env, `SELECT id FROM sh_products WHERE id=? AND tenant_id=?`, pid, t);
      if (!owned) return back('المنتج ده مش بتاعك');
      const extra = Math.round((Number.parseFloat(String(form.get('extra') || '').replace(/[^\d.]/g, '')) || 0) * 100);
      const count = await first<any>(env, `SELECT COUNT(*) AS n FROM sh_variants WHERE product_id=?`, pid);
      await run(env, `INSERT INTO sh_variants (id, tenant_id, product_id, name, extra_cents, sort) VALUES (?,?,?,?,?,?)`,
        id('vr'), t, owned.id, name, Math.max(0, extra), count?.n || 0);
      return back('اتضاف النوع');
    }
    if (action === 'variant_del') {
      await run(env, `UPDATE sh_variants SET active=0 WHERE id=? AND tenant_id=?`, String(form.get('id') || ''), t);
      return back();
    }
    if (action === 'coupon_add') {
      const code = String(form.get('code') || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 24);
      if (code.length < 3) return back('الكود قصير — ٣ حروف على الأقل');
      const kind = String(form.get('kind') || 'percent') === 'fixed' ? 'fixed' : 'percent';
      const raw = Number.parseFloat(String(form.get('value') || '').replace(/[^\d.]/g, '')) || 0;
      if (raw <= 0) return back('قيمة الخصم لازم تكون أكبر من صفر');
      if (kind === 'percent' && raw > 90) return back('النسبة أكبر من ٩٠٪');
      const value = kind === 'percent' ? Math.round(raw) : Math.round(raw * 100);
      const min = Math.round((Number.parseFloat(String(form.get('min') || '').replace(/[^\d.]/g, '')) || 0) * 100);
      const maxUses = Math.max(1, Math.min(100000, Number.parseInt(String(form.get('max_uses') || '100'), 10) || 100));
      const dup = await first<any>(env, `SELECT id FROM sh_coupons WHERE tenant_id=? AND code=?`, t, code);
      if (dup) return back('الكود مستخدم بالفعل');
      await run(env, `INSERT INTO sh_coupons (id, tenant_id, code, kind, value, min_total_cents, max_uses) VALUES (?,?,?,?,?,?,?)`,
        id('cp'), t, code, kind, value, Math.max(0, min), maxUses);
      return back(`الكوبون ${code} جاهز`);
    }
    if (action === 'coupon_toggle') {
      await run(env, `UPDATE sh_coupons SET active=1-active WHERE id=? AND tenant_id=?`, String(form.get('id') || ''), t);
      return back();
    }
    if (action === 'order') {
      const step = String(form.get('step') || '');
      const owned = await first<any>(env, `SELECT * FROM sh_orders WHERE id=? AND tenant_id=?`, String(form.get('id') || ''), t);
      if (!owned) return html(await dashboard(env, session, slug, 'الطلب ده مش بتاعك'), 404);

      // Payment is a fact about the money, not a stage of the delivery: an order
      // can be paid on the doorstep at the last step, so it gets its own column
      // instead of overwriting the status the customer is tracking.
      if (step === 'paid') {
        await run(env, `UPDATE sh_orders SET paid_at=COALESCE(paid_at, datetime('now')) WHERE id=? AND tenant_id=?`, owned.id, t);
        return back();
      }

      const to = ({ confirm: 'confirmed', ship: 'shipped', deliver: 'delivered', cancel: 'cancelled' } as Record<string, string>)[step];
      const allowed: Record<string, string[]> = {
        new: ['confirmed', 'cancelled'],
        confirmed: ['shipped', 'cancelled'],
        shipped: ['delivered', 'cancelled'],
        delivered: [],
        cancelled: [],
      };
      if (!to || !(allowed[owned.status] || []).includes(to)) {
        return html(await dashboard(env, session, slug, 'الطلب مش في مرحلة تسمح بالخطوة دي'), 409);
      }
      await run(env, `UPDATE sh_orders SET status=? WHERE id=? AND tenant_id=?`, to, owned.id, t);

      const said: Record<string, string> = {
        confirmed: 'طلبك اتأكد — بنجهزه',
        shipped: 'طلبك في الطريق إليك',
        delivered: 'طلبك وصل — بالهنا والشفا',
        cancelled: 'طلبك اتلغى — لو مش متوقع كلمنا',
      };
      if (said[to]) {
        await pushRef(env, t, owned.code, {
          title: `طلب ${owned.code}`,
          body: said[to],
          url: `/shop/${slug}?order=${owned.code}`,
          tag: `order-${owned.code}`,
        }).catch(() => null);
      }
      return back();
    }
    return html(loginPage(tenant.name, 'طلب غير معروف', slug, Number((tenant as any).demo) === 1), 400);
  }

  // Shops marked demo are for showing the thing, not for selling, and their data
  // is invented: one click in, no password to type while someone watches.
  if (new URL(context.request.url).searchParams.get('demo') === '1' && Number((tenant as any).demo) === 1) {
    return new Response(null, {
      status: 303,
      headers: {
        location: `/owner/${slug}?m=${encodeURIComponent('وضع الديمو — البيانات تجريبية')}`,
        'set-cookie': cookie(slug, await makeSession({ tenant_id: tenant.id, slug, login: 'demo', name: tenant.name }, env)),
      },
    });
  }

  let session = await readSession(context.request, env, slug);
  if (!session) return html(loginPage(tenant.name, '', slug, Number((tenant as any).demo) === 1));
  // Sessions minted before CSRF existed are still valid cookies. Rather than
  // serving a dashboard whose forms have no token — every button then answers
  // "مش مسجل دخول" or "توكن الصفحة ناقص" — the session is reissued with one.
  let renewed = '';
  if (!session.csrf) {
    const fresh = await withFreshCsrf(session, env);
    session = fresh.session;
    renewed = fresh.setCookie;
  }
  const q = new URL(context.request.url).searchParams;
  const slip = q.get('slip');
  if (slip) return html(await slipPage(env, session, slug, slip));
  // back() answers with ?m=…, and until now nothing read it: every save and every
  // order click finished silently, so the owner could not tell what happened.
  const page = await dashboard(env, session, slug, String(q.get('m') || '').slice(0, 200));
  // Every dashboard load answers with the session cookie it rendered, and
  // retires the /owner/<slug> copy if one is still lying around. Without this a
  // phone can hold two cookies of the same name: the page prints one token and
  // the /api call carries the other, which reads as «توكن الصفحة غلط».
  return new Response(page, {
    headers: [
      ['content-type', 'text/html; charset=utf-8'],
      ['cache-control', 'no-store'],
      ['set-cookie', renewed || cookie(slug, await makeSession(session, env))],
      ['set-cookie', clearLegacyCookie(slug)],
    ],
  });
};

/** The paper the driver carries: one order, big enough to read at a door, and
 *  a print button that the browser turns into a clean page. */
async function slipPage(env: Env, session: any, slug: string, code: string): Promise<string> {
  const t = session.tenant_id;
  const order = await first<any>(env, `SELECT * FROM sh_orders WHERE tenant_id=? AND code=?`, t, String(code).toUpperCase());
  const tenant = await first<any>(env, `SELECT * FROM bk_tenants WHERE id=?`, t);
  if (!order) return `<p dir="rtl" style="font-family:Cairo,sans-serif">مفيش أوردر بالكود ده.</p>`;
  const items = await all<any>(env, `SELECT * FROM sh_order_items WHERE order_id=?`, order.id);
  const row = (l: any) => `<tr><td>${esc(l.name)}</td><td>${l.qty}</td><td>${egp(l.price_cents * l.qty)}</td></tr>`;
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>ورقة ${esc(order.code)}</title>
<link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;700;800&display=swap" rel="stylesheet">
<style>
body{font-family:Cairo,sans-serif;margin:0;padding:22px;color:#111;background:#fff;line-height:1.7}
.wrap{max-width:620px;margin:0 auto}
h1{font-size:22px;margin:0 0 2px}
.code{font-size:30px;font-weight:800;letter-spacing:1px}
.muted{color:#666;font-size:13px}
table{width:100%;border-collapse:collapse;margin-top:14px}
th,td{text-align:right;padding:7px 4px;border-bottom:1px solid #ddd;font-size:15px}
.total{font-size:22px;font-weight:800;margin-top:12px}
.cod{background:#111;color:#fff;padding:10px 14px;border-radius:8px;margin-top:14px;font-weight:700}
button{margin-top:18px;padding:10px 20px;border:0;border-radius:8px;background:#FF6A00;color:#fff;font:inherit;font-weight:700;cursor:pointer}
@media print{button{display:none}body{padding:0}}
</style></head><body><div class="wrap">
<h1>${esc(tenant?.name || '')}</h1>
<div class="muted">ورقة توصيل</div>
<div class="code">${esc(order.code)}</div>
<div class="muted">${esc(String(order.created_at).replace('T', ' '))}</div>
<table>
  <tr><th>الصنف</th><th>كمية</th><th>السعر</th></tr>
  ${items.map(row).join('')}
  <tr><td colspan="2">التوصيل</td><td>${egp(order.shipping_cents)}</td></tr>
  ${order.discount_cents ? `<tr><td colspan="2">خصم ${esc(order.coupon)}</td><td>-${egp(order.discount_cents)}</td></tr>` : ''}
</table>
<div class="total">الإجمالي: ${egp(order.total_cents)}</div>
<div class="cod">يتحصّل عند الاستلام: ${egp(order.total_cents)} ${order.paid_at ? '(مدفوع بالفعل)' : ''}</div>
<table style="margin-top:16px">
  <tr><td><b>${esc(order.customer)}</b><br><span class="muted">${esc(order.phone)}</span></td></tr>
  <tr><td>${esc(order.address || '')}</td></tr>
  ${order.note ? `<tr><td class="muted">ملاحظة: ${esc(order.note)}</td></tr>` : ''}
</table>
<button onclick="window.print()">اطبع</button>
<p class="muted"><a href="/owner/${esc(slug)}">رجوع للوحة</a></p>
</div></body></html>`;
}
