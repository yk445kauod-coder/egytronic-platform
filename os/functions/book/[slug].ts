import { all, first, run } from '../_lib/db';
import { id, now, type Env } from '../_lib/http';

const SLOTS = ['12:00', '13:00', '14:00', '15:00', '16:00', '17:00', '18:00', '19:00', '20:00'];

const esc = (v: unknown) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));

const page = (tenant: any, services: any[], taken: string[]) => `<!doctype html>
<html lang="ar" dir="rtl"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>احجز في ${esc(tenant.name)}</title>
<link href="https://fonts.googleapis.com/css2?family=Alexandria:wght@400;600;800&display=swap" rel="stylesheet">
<style>
:root{--bg:#0b0b0e;--card:#14141a;--line:#26262f;--ink:#f4f4f6;--muted:#9a9aa5;--accent:#ff6a00}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--ink);font-family:'Alexandria',system-ui,sans-serif;line-height:1.8;padding:24px 0 60px}
.wrap{width:min(560px,92vw);margin:0 auto;display:grid;gap:18px}
h1{font-size:clamp(24px,6vw,34px);margin:0}
p.sub{color:var(--muted);margin:0;font-size:14px}
.card{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:18px;display:grid;gap:14px}
label{display:grid;gap:6px;font-size:13px;color:var(--muted)}
select,input{background:#0d0d10;color:var(--ink);border:1px solid #2a2a31;border-radius:10px;padding:12px;font:inherit;width:100%}
.slots{display:grid;grid-template-columns:repeat(auto-fit,minmax(74px,1fr));gap:8px}
.slot{border:1px solid #2a2a31;background:#0d0d10;color:var(--ink);border-radius:10px;padding:10px 0;font:inherit;cursor:pointer}
.slot.on{border-color:var(--accent);color:var(--accent)}
.slot:disabled{opacity:.32;text-decoration:line-through;cursor:not-allowed}
button.go{background:var(--accent);color:#0a0a0c;border:0;border-radius:10px;padding:14px;font:inherit;font-weight:800;cursor:pointer}
button.go:disabled{opacity:.5}
.err{color:#ff8f6b;font-size:13px;margin:0}
.done{background:#0f1a12;border:1px solid #2f6b3d;border-radius:14px;padding:18px;display:grid;gap:6px}
.done b{font-size:20px;color:#7bd88f}
code{background:#0d0d10;padding:2px 8px;border-radius:6px}
</style></head>
<body><div class="wrap">
<h1>${esc(tenant.name)}</h1>
<p class="sub">اختار الخدمة والوقت، وهنأكدلك على واتساب. ساعات العمل ${esc(tenant.hours || '12:00-21:00')}.</p>
<form class="card" id="f">
  <label>الخدمة<select name="service" required>
    <option value="">اختار الخدمة</option>
    ${services.map((s) => `<option value="${esc(s.id)}">${esc(s.name)} — ${(s.price_cents / 100).toLocaleString('ar-EG')} ج.م</option>`).join('')}
  </select></label>
  <label>اليوم<input type="date" name="date" required min="${new Date().toISOString().slice(0, 10)}"></label>
  <label>الوقت</label>
  <div class="slots" id="slots">
    ${SLOTS.map((t) => `<button type="button" class="slot" data-t="${t}"${taken.includes(t) ? ' disabled' : ''}>${t}</button>`).join('')}
  </div>
  <label>الاسم<input name="name" required maxlength="80" placeholder="اسمك"></label>
  <label>الموبايل<input name="phone" required inputmode="tel" maxlength="20" placeholder="01xxxxxxxxx"></label>
  <p class="err" id="err"></p>
  <button class="go" id="go" type="submit">تأكيد الحجز</button>
</form>
<div id="ok"></div>
</div>
<script>
const f = document.getElementById('f'), err = document.getElementById('err'), ok = document.getElementById('ok');
let slot = '';
document.querySelectorAll('.slot').forEach(b => b.onclick = () => {
  document.querySelectorAll('.slot').forEach(x => x.classList.remove('on'));
  b.classList.add('on'); slot = b.dataset.t;
});
f.date.onchange = async () => {
  const r = await fetch(location.pathname + '?date=' + f.date.value + '&json=1').then(r => r.json()).catch(() => ({}));
  const taken = r.taken || [];
  document.querySelectorAll('.slot').forEach(b => { b.disabled = taken.includes(b.dataset.t); b.classList.remove('on'); });
  slot = '';
};
f.onsubmit = async (e) => {
  e.preventDefault();
  err.textContent = '';
  if (!slot) { err.textContent = 'اختار وقت الأول.'; return; }
  document.getElementById('go').disabled = true;
  const body = { service_id: f.service.value, date: f.date.value, time: slot, name: f.name.value, phone: f.phone.value };
  const res = await fetch(location.pathname, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  document.getElementById('go').disabled = false;
  if (!res.ok) { err.textContent = data.error || 'حصلت مشكلة، جرّب تاني.'; return; }
  f.style.display = 'none';
  ok.innerHTML = '<div class="done"><b>تم الحجز ✓</b><span>كود الحجز <code>' + data.code + '</code></span><span>' + data.service + ' — ' + data.slot + '</span><span>هنتواصل معاك على ' + data.phone + ' لتأكيد الموعد.</span></div>';
};
</script>
</body></html>`;

export const onRequest = async (context: any): Promise<Response> => {
  const env: Env = context.env;
  const slug = String(context.params.slug || '');
  const tenant = await first<any>(env, `SELECT * FROM bk_tenants WHERE slug=?`, slug);
  if (!tenant) return new Response('not found', { status: 404 });
  const services = await all<any>(
    env,
    `SELECT id, name, price_cents FROM bk_services WHERE tenant_id=? AND active=1 ORDER BY sort`,
    tenant.id,
  );
  const url = new URL(context.request.url);

  if (context.request.method === 'GET') {
    if (url.searchParams.get('json')) {
      const date = String(url.searchParams.get('date') || '');
      const rows = await all<any>(
        env,
        `SELECT substr(slot_at,12,5) AS t FROM bk_bookings WHERE tenant_id=? AND substr(slot_at,1,10)=? AND status IN ('pending','confirmed')`,
        tenant.id,
        date,
      );
      return Response.json({ taken: rows.map((r) => r.t) });
    }
    return new Response(page(tenant, services, []), { headers: { 'content-type': 'text/html; charset=utf-8' } });
  }

  if (context.request.method !== 'POST') return new Response('method not allowed', { status: 405 });

  const b = (await context.request.json().catch(() => ({}))) as any;
  const service = services.find((s) => s.id === b.service_id);
  const name = String(b.name || '').trim().slice(0, 80);
  const phone = String(b.phone || '').replace(/[^0-9+]/g, '').slice(0, 20);
  const date = String(b.date || '').slice(0, 10);
  const time = String(b.time || '').slice(0, 5);

  if (!service) return Response.json({ error: 'اختار خدمة من القائمة.' }, { status: 422 });
  if (name.length < 2) return Response.json({ error: 'اكتب اسمك.' }, { status: 422 });
  if (phone.length < 10) return Response.json({ error: 'رقم الموبايل ناقص.' }, { status: 422 });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !SLOTS.includes(time)) {
    return Response.json({ error: 'اليوم أو الوقت غلط.' }, { status: 422 });
  }
  const slotAt = `${date}T${time}`;
  if (new Date(`${date}T${time}:00`).getTime() < Date.now() - 3600_000) {
    return Response.json({ error: 'الوقت ده عدّى.' }, { status: 422 });
  }

  const clash = await first<any>(
    env,
    `SELECT id FROM bk_bookings WHERE tenant_id=? AND slot_at=? AND status IN ('pending','confirmed')`,
    tenant.id,
    slotAt,
  );
  if (clash) return Response.json({ error: 'الوقت ده محجوز. اختار وقت تاني.' }, { status: 409 });

  const code = 'BK-' + Math.random().toString(36).slice(2, 6).toUpperCase();
  await run(
    env,
    `INSERT INTO bk_bookings (id, tenant_id, service_id, code, name, phone, slot_at, price_cents, status, note, created_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
    id('bk'),
    tenant.id,
    service.id,
    code,
    name,
    phone,
    slotAt,
    service.price_cents,
    'pending',
    String(b.note || '').slice(0, 300),
    now(),
  );

  return Response.json({
    ok: true,
    code,
    service: service.name,
    slot: `${date} ${time}`,
    phone,
    price: service.price_cents,
  }, { status: 201 });
};
