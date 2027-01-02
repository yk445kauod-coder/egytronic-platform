#!/usr/bin/env node
// End-to-end smoke of the tenant loop, against a deployment rather than a mock:
// a product that could not be sold, an order, a sold-out gate, a customer
// subscribing to their order, the owner moving it, and the CSRF door.
//
//   node scripts/smoke.mjs                    (the demo door on site-smoke)
//   BASE=… SMOKE_SLUG=… SMOKE_PASSWORD=… node scripts/smoke.mjs
//
// It leaves nothing live: the product it uses is switched off at the end.
const BASE = (process.env.BASE || 'https://egytronic-os.pages.dev').replace(/\/$/, '');
const SLUG = process.env.SMOKE_SLUG || 'site-smoke';
const PASSWORD = process.env.SMOKE_PASSWORD || '';
const NAME = 'SMOKE-TEST';
const KEY = process.env.OS_KEY || '';
const UA = { 'user-agent': 'egytronic-smoke', ...(KEY ? { 'x-os-key': KEY } : {}) };

let failed = 0;
const check = (label, ok, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? '✓' : '✗'} ${label}${detail ? ' — ' + detail : ''}`);
};

const get = async (path, cookie) => {
  const res = await fetch(BASE + path, { headers: { ...UA, ...(cookie ? { cookie } : {}) }, redirect: 'manual' });
  return { status: res.status, body: res.status === 303 ? '' : await res.text(), headers: res.headers };
};
const json = async (path, payload) => {
  const res = await fetch(BASE + path, {
    method: 'POST',
    headers: { ...UA, 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return { status: res.status, body: await res.json().catch(() => ({})) };
};
const post = async (path, payload, cookie, extra = {}) => {
  const res = await fetch(BASE + path, {
    method: 'POST',
    headers: { ...UA, cookie, 'content-type': 'application/json', ...extra },
    body: JSON.stringify(payload),
  });
  return { status: res.status, body: await res.json().catch(() => ({})) };
};
const form = async (path, fields, cookie) => {
  const res = await fetch(BASE + path, {
    method: 'POST',
    headers: { ...UA, cookie, 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(fields),
    redirect: 'manual',
  });
  return { status: res.status, headers: res.headers };
};

const main = async () => {
  const health = await get('/api/health');
  check('health answers', health.status === 200);

  // A notification with the browser closed is only as good as the timer behind
  // it, so the health page must name the last tick.
  const h = JSON.parse(health.body || '{}');
  const tickAt = h.schedule?.last_tick || '';
  check('a tick has happened and is dated', Boolean(tickAt) && !Number.isNaN(Date.parse(tickAt)), `${tickAt} by ${h.schedule?.by}`);
  check('the tick is fresh (under an hour)', Date.now() - Date.parse(tickAt) < 3600_000, tickAt);

  const shop = await get(`/shop/${SLUG}`);
  check('shop page answers', shop.status === 200);

  // ---- owner door ---------------------------------------------------------
  let cookie = '';
  if (PASSWORD) {
    const login = await fetch(`${BASE}/owner/${SLUG}`, {
      method: 'POST',
      headers: { ...UA, 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ action: 'login', login: process.env.SMOKE_LOGIN || 'owner', password: PASSWORD }),
      redirect: 'manual',
    });
    check('owner login', login.status === 303, `status ${login.status}`);
    cookie = (login.headers.get('set-cookie') || '').split(';')[0];
  } else {
    const demo = await get(`/owner/${SLUG}?demo=1`);
    check('demo door opens', demo.status === 303, `status ${demo.status}`);
    cookie = (demo.headers.get('set-cookie') || '').split(';')[0];
  }
  if (!cookie) return done();

  const dash = await get(`/owner/${SLUG}`, cookie);
  const token = (dash.body.match(/name="csrf" value="([0-9a-f]{32})"/) || [])[1];
  check('dashboard opens', dash.status === 200);
  check('every form carries a csrf token', Boolean(token));
  // The push buttons read the token from a server-printed variable, because a
  // session minted before the token existed renders no form to read it from.
  check('the page prints its own token', /var CSRF = "[0-9a-f]{32}"/.test(dash.body));

  // ---- notifications: the cookie must reach /api, and the page must prove
  // itself with the token every form already carries ------------------------
  const pushNoToken = await post('/api/push/test', { slug: SLUG }, cookie);
  check('push test without the page token is refused', pushNoToken.status === 403, `status ${pushNoToken.status}`);
  const pushTest = await post('/api/push/test', { slug: SLUG }, cookie, { 'x-csrf': token });
  check(
    'push test answers for a signed-in owner',
    pushTest.status === 200 && pushTest.body.ok === true && typeof pushTest.body.sent === 'number',
    `status ${pushTest.status} sent=${pushTest.body.sent}`,
  );
  check('the server has VAPID keys', pushTest.body.configured === true);
  const badSub = await post('/api/push/subscribe', { slug: SLUG, subscription: { endpoint: 'http://x', keys: {} } }, cookie, { 'x-csrf': token });
  check('a broken subscription is refused', badSub.status === 422, `status ${badSub.status}`);

  // ---- the product this run sells ----------------------------------------
  // The row that names the product carries the id in the hidden field just
  // above it; the `form="f_…"` attribute sits above that and belongs to the row
  // before, so it cannot be used to find the product.
  const pickId = (page) => {
    const at = page.indexOf(`value="${NAME}"`);
    if (at < 0) return '';
    const ids = [...page.slice(0, at).matchAll(/name="id" value="(pr_[a-z0-9]+)"/g)];
    return ids.length ? ids[ids.length - 1][1] : '';
  };
  let productId = pickId(dash.body);
  const known = Boolean(productId);
  if (!known) {
    const added = await form(`/owner/${SLUG}`, { action: 'product_add', name: NAME, price: '1', csrf: token }, cookie);
    check('test product created', added.status === 303);
    const after = await get(`/owner/${SLUG}`, cookie);
    productId = pickId(after.body);
  }
  check('test product has an id', /^pr_/.test(productId), productId || 'none');

  if (!/^pr_/.test(productId)) return done();
  const saved = await form(
    `/owner/${SLUG}`,
    { action: 'product_save', id: productId, name: NAME, price: '1', stock: '1', csrf: token },
    cookie,
  );
  check('test product stocked with one', saved.status === 303);

  // The previous run switched it off, and a product that is off is not in the
  // cart at all: the shop answers "empty" rather than "sold out".
  const on = await form(`/owner/${SLUG}`, { action: 'product_on', id: productId, csrf: token }, cookie);
  check('test product back on sale', on.status === 303, `status ${on.status}`);

  // The stock is a guess in the cart until the shop page agrees with it.
  const listed = await get(`/shop/${SLUG}`);
  check(
    'the product is on the shelf with one in stock',
    listed.body.includes(`data-id="${productId}"`) && listed.body.includes('data-max="1"'),
  );

  // ---- the order ---------------------------------------------------------
  const sold = await json(`/shop/${SLUG}`, {
    items: [{ id: productId, variant: '', qty: 1 }],
    customer: 'اختبار آلي',
    phone: '01000000000',
    address: 'شارع الاختبار ١',
    city: 'القاهرة',
  });
  check('order accepted', sold.status === 201, `status ${sold.status}`);
  const code = sold.body.code || '';
  check('code is six characters', /^OR-[A-Z0-9]{6}$/.test(code), code);

  const again = await json(`/shop/${SLUG}`, {
    items: [{ id: productId, variant: '', qty: 1 }],
    customer: 'اختبار آلي',
    phone: '01000000000',
    address: 'شارع الاختبار ١',
    city: 'القاهرة',
  });
  check('the last unit cannot be sold twice', again.status === 422 || again.status === 409, `status ${again.status}`);

  // ---- the customer follows the parcel -----------------------------------
  const keys = { p256dh: 'BCmdE_1fDP6q9f30hdlFrk7iq-7d7kqGg24rkpMWDasyy3ol54QFU1GqJsUXFKjUiyPntaTWyxO0DHdaJ2OPT64', auth: 'INBM3jwu-QZrWNM6TlUeNQ' };
  const follow = await json('/api/push/order', {
    slug: SLUG,
    code,
    subscription: { endpoint: `https://fcm.googleapis.com/fcm/send/${Date.now()}`, keys },
  });
  check('customer follows their order', follow.status === 200, `status ${follow.status}`);
  const wrong = await json('/api/push/order', {
    slug: SLUG,
    code: 'OR-ZZZZZZ',
    subscription: { endpoint: 'https://fcm.googleapis.com/fcm/send/x', keys },
  });
  check('a wrong code is refused', wrong.status === 404);

  // ---- the owner moves it -------------------------------------------------
  const noToken = await form(`/owner/${SLUG}`, { action: 'logout' }, cookie);
  check('a post without the token is refused', noToken.status === 403, `status ${noToken.status}`);

  const rows = (await get(`/owner/${SLUG}`, cookie)).body;
  const at = rows.indexOf(`?slip=${code}`);
  const near = at >= 0 ? rows.slice(Math.max(0, at - 600), at + 1200) : rows;
  const orderId = (near.match(/name="id" value="(or_[a-z0-9]+)"/) || [])[1] || '';
  if (orderId) {
    const confirm = await form(`/owner/${SLUG}`, { action: 'order', id: orderId, step: 'confirm', csrf: token }, cookie);
    check('owner confirms', confirm.status === 303, `status ${confirm.status}`);
    const twice = await form(`/owner/${SLUG}`, { action: 'order', id: orderId, step: 'confirm', csrf: token }, cookie);
    check('a stage cannot be repeated', twice.status === 409, `status ${twice.status}`);
    const cancel = await form(`/owner/${SLUG}`, { action: 'order', id: orderId, step: 'cancel', csrf: token }, cookie);
    check('owner cancels', cancel.status === 303, `status ${cancel.status}`);
  } else {
    check('order row found on the dashboard', false, 'no or_ id');
  }

  // ---- cleanup ------------------------------------------------------------
  const off = await form(`/owner/${SLUG}`, { action: 'product_off', id: productId, csrf: token }, cookie);
  check('test product switched off', off.status === 303);

  done();
};

const done = () => {
  console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
  process.exit(failed ? 1 : 0);
};

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
