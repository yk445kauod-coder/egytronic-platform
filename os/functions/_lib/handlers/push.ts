import { fail, json, type Env } from '../http';
import { first, run } from '../db';
import { csrfOk, readSession } from '../owner_auth';
import { pushTenant } from '../push';

type Ctx = { request: Request; env: Env; params: Record<string, string>; url: URL };

// The cookie proves who is asking; the header proves the page that asked is
// ours. Without it a stranger's page could subscribe its own device to the
// shop and quietly receive every order notification.
async function ownerOf(request: Request, env: Env, slug: string) {
  const session = await readSession(request, env, slug);
  if (!session) return { error: fail('مش مسجل دخول', 401) };
  if (!csrfOk(session, request.headers.get('x-csrf') || '')) {
    // Two different failures: a page that never had a token (old session) needs
    // a reload, a page with the wrong one needs suspicion.
    return { error: fail(session.csrf ? 'توكن الصفحة غلط' : 'الصفحة قديمة — اعمل تحديث', 403) };
  }
  return { session };
}

// The browser talks to these, so the tenant always comes from the signed owner
// cookie and never from the body: a shop can only subscribe its own phones.
export async function subscribe({ request, env }: Ctx) {
  const b = (await request.json().catch(() => ({}))) as any;
  const slug = String(b.slug || '');
  const sub = b.subscription || {};
  const { session, error } = await ownerOf(request, env, slug);
  if (!session) return error!;

  const endpoint = String(sub.endpoint || '');
  const p256dh = String(sub.keys?.p256dh || '');
  const auth = String(sub.keys?.auth || '');
  if (!/^https:\/\//.test(endpoint) || !p256dh || !auth) return fail('الاشتراك ناقص', 422);

  await run(
    env,
    `INSERT INTO push_subs (endpoint, p256dh, auth, tenant_id, kind) VALUES (?,?,?,?,'owner')
     ON CONFLICT(endpoint) DO UPDATE SET p256dh=excluded.p256dh, auth=excluded.auth, tenant_id=excluded.tenant_id, active=1, failures=0`,
    endpoint,
    p256dh,
    auth,
    session.tenant_id,
  );
  return json({ ok: true });
}

export async function unsubscribe({ request, env }: Ctx) {
  const b = (await request.json().catch(() => ({}))) as any;
  const { session, error } = await ownerOf(request, env, String(b.slug || ''));
  if (!session) return error!;
  await run(env, `UPDATE push_subs SET active=0 WHERE tenant_id=? AND endpoint=?`, session.tenant_id, String(b.endpoint || ''));
  return json({ ok: true });
}

export async function test({ request, env }: Ctx) {
  const b = (await request.json().catch(() => ({}))) as any;
  const { session, error } = await ownerOf(request, env, String(b.slug || ''));
  if (!session) return error!;
  const result = await pushTenant(env, session.tenant_id, {
    title: 'إشعار تجريبي',
    body: 'الإشعارات شغالة على الجهاز ده ✅',
    url: `/owner/${session.slug}`,
  });
  return json({ ok: true, ...result, configured: Boolean((env as any).VAPID_PUBLIC && (env as any).VAPID_PRIVATE) });
}

/** A customer has no cookie, only the order code they were given at checkout. */
export async function order({ request, env }: Ctx) {
  const b = (await request.json().catch(() => ({}))) as any;
  const slug = String(b.slug || '');
  const code = String(b.code || '').toUpperCase().slice(0, 12);
  const sub = b.subscription || {};

  const tenant = await first<any>(env, `SELECT id, name FROM bk_tenants WHERE slug=?`, slug);
  if (!tenant) return fail('المتجر مش موجود', 404);
  const found = await first<any>(env, `SELECT id, code FROM sh_orders WHERE tenant_id=? AND code=?`, tenant.id, code);
  if (!found) return fail('مفيش طلب بالكود ده', 404);

  const endpoint = String(sub.endpoint || '');
  const p256dh = String(sub.keys?.p256dh || '');
  const auth = String(sub.keys?.auth || '');
  if (!/^https:\/\//.test(endpoint) || !p256dh || !auth) return fail('الاشتراك ناقص', 422);

  await run(
    env,
    `INSERT INTO push_subs (endpoint, p256dh, auth, tenant_id, kind, ref) VALUES (?,?,?,?,'customer',?)
     ON CONFLICT(endpoint) DO UPDATE SET p256dh=excluded.p256dh, auth=excluded.auth, tenant_id=excluded.tenant_id, kind='customer', ref=excluded.ref, active=1, failures=0`,
    endpoint,
    p256dh,
    auth,
    tenant.id,
    found.code,
  );
  return json({ ok: true });
}

/** Called by the service worker the moment a push event fires. A 201 from the
 *  push service proves nothing; this row is the only proof the message reached
 *  the phone, and `has_data` separates "arrived but unreadable" from "arrived". */
export async function ack({ request, env }: Ctx) {
  const b = await request.json().catch(() => ({}) as any) as any;
  const endpoint = String(b.endpoint || '');
  if (!endpoint.startsWith('https://')) return fail('endpoint required', 422);
  const row = await first<any>(env, `SELECT id FROM push_subs WHERE endpoint=?`, endpoint);
  if (!row) return json({ ok: false, known: false }, 200);
  await run(
    env,
    `UPDATE push_subs SET acked_at=datetime('now'), last_note=? WHERE id=?`,
    b.has_data ? 'وصل للجهاز ✓' : 'وصل بدون محتوى — الرسالة مش متقراية',
    row.id,
  );
  return json({ ok: true, known: true });
}
