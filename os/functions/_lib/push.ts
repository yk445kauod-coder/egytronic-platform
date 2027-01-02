import type { Env } from './http';

// Web Push by hand: VAPID (RFC 8292) plus aes128gcm (RFC 8291). Workers have
// WebCrypto and nothing else, and a push that silently fails is worse than no
// push at all, so every step below is spelled out and every error is returned.

const enc = new TextEncoder();

export const b64u = {
  enc(buf: ArrayBuffer | Uint8Array): string {
    const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    let s = '';
    for (const x of b) s += String.fromCharCode(x);
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  },
  dec(s: string): Uint8Array {
    const pad = s.replace(/-/g, '+').replace(/_/g, '/');
    const bin = atob(pad + '='.repeat((4 - (pad.length % 4)) % 4));
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  },
};

function concat(...parts: (Uint8Array | string)[]): Uint8Array {
  const arrs = parts.map((p) => (typeof p === 'string' ? enc.encode(p) : p));
  const out = new Uint8Array(arrs.reduce((n, a) => n + a.length, 0));
  let o = 0;
  for (const a of arrs) {
    out.set(a, o);
    o += a.length;
  }
  return out;
}

async function hmac(key: Uint8Array, data: Uint8Array): Promise<Uint8Array> {
  const k = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, data));
}

/** HKDF-Expand only: the extract step is called explicitly where RFC 8291 wants it. */
async function expand(prk: Uint8Array, info: Uint8Array, len: number): Promise<Uint8Array> {
  const out = new Uint8Array(len);
  let t = new Uint8Array(0);
  let o = 0;
  for (let i = 1; o < len; i++) {
    t = await hmac(prk, concat(t, info, new Uint8Array([i])));
    const take = Math.min(t.length, len - o);
    out.set(t.slice(0, take), o);
    o += take;
  }
  return out;
}

type Fixed = { salt?: Uint8Array; asPrivate?: CryptoKey; asPublic?: Uint8Array };

/** Exported so `scripts/push-vector.mjs` can hold it against RFC 8291 A. */
export async function encryptBody(uaPublic: Uint8Array, authSecret: Uint8Array, plaintext: Uint8Array, fixed: Fixed = {}) {
  let asPrivate: CryptoKey;
  let asPublic: Uint8Array;
  if (fixed.asPrivate && fixed.asPublic) {
    asPrivate = fixed.asPrivate;
    asPublic = fixed.asPublic;
  } else {
    const pair = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair;
    asPrivate = pair.privateKey;
    asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
  }
  const uaKey = await crypto.subtle.importKey('raw', uaPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, asPrivate, 256));

  const ikm = await expand(await hmac(authSecret, shared), concat('WebPush: info', new Uint8Array([0]), uaPublic, asPublic), 32);
  const salt = fixed.salt || crypto.getRandomValues(new Uint8Array(16));
  const prk = await hmac(salt, ikm);
  // RFC 8188: the info string ends in 0x00; the 0x01 is HKDF-Expand's own
  // counter byte. Passing 0x01 here derives a key no phone can reproduce, which
  // is a push that is accepted by FCM and dropped by the device.
  const cek = await expand(prk, enc.encode('Content-Encoding: aes128gcm\u0000'), 16);
  const nonce = await expand(prk, enc.encode('Content-Encoding: nonce\u0000'), 12);

  const aes = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const cipher = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce, tagLength: 128 }, aes, concat(plaintext, new Uint8Array([2]))),
  );

  const rs = new Uint8Array([0, 0, 16, 0]); // 4096-byte records
  return concat(salt, rs, new Uint8Array([asPublic.length]), asPublic, cipher);
}

/** Exported for `scripts/push-vector.mjs`: the JWT and its key must verify. */
export async function vapidHeader(env: Env, endpoint: string): Promise<string> {
  const pub = b64u.dec(String((env as any).VAPID_PUBLIC || ''));
  const priv = b64u.dec(String((env as any).VAPID_PRIVATE || ''));
  const header = b64u.enc(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const claims = b64u.enc(
    enc.encode(
      JSON.stringify({
        aud: new URL(endpoint).origin,
        exp: Math.floor(Date.now() / 1000) + 12 * 3600,
        sub: String((env as any).VAPID_SUBJECT || 'mailto:owner@egytronic.pages.dev'),
      }),
    ),
  );
  const input = `${header}.${claims}`;
  const key = await crypto.subtle.importKey(
    'jwk',
    { kty: 'EC', crv: 'P-256', x: b64u.enc(pub.slice(1, 33)), y: b64u.enc(pub.slice(33, 65)), d: b64u.enc(priv), ext: true },
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(input));
  return `vapid t=${input}.${b64u.enc(sig)}, k=${b64u.enc(pub)}`;
}

export type PushSub = { id?: number; endpoint: string; p256dh: string; auth: string };
export type PushResult = { ok: boolean; status: number; gone?: boolean; detail?: string };

export async function sendPush(env: Env, sub: PushSub, payload: Record<string, unknown>): Promise<PushResult> {
  if (!(env as any).VAPID_PUBLIC || !(env as any).VAPID_PRIVATE) return { ok: false, status: 0, detail: 'VAPID مش متظبط' };
  try {
    const body = await encryptBody(b64u.dec(sub.p256dh), b64u.dec(sub.auth), enc.encode(JSON.stringify(payload)));
    const res = await fetch(sub.endpoint, {
      method: 'POST',
      headers: {
        'content-encoding': 'aes128gcm',
        'content-type': 'application/octet-stream',
        ttl: '86400',
        urgency: 'high',
        authorization: await vapidHeader(env, sub.endpoint),
      },
      body,
    });
    return { ok: res.ok, status: res.status, gone: res.status === 404 || res.status === 410, detail: res.ok ? undefined : (await res.text().catch(() => '')).slice(0, 160) };
  } catch (e) {
    return { ok: false, status: 0, detail: e instanceof Error ? e.message : String(e) };
  }
}

/** One notification to every live subscription of a tenant; dead endpoints retire themselves. */
/** Phones that asked to follow one order: the code is the only credential they
 *  had, so a customer subscription is scoped to it and to its shop. */
export async function pushRef(env: Env, tenantId: string, ref: string, payload: Record<string, unknown>) {
  const { all, run } = await import('./db');
  const subs = await all<any>(
    env,
    `SELECT * FROM push_subs WHERE tenant_id=? AND ref=? AND active=1 AND kind='customer'`,
    tenantId,
    ref,
  );
  let sent = 0;
  for (const s of subs) {
    const ok = await sendPush(env, s, payload);
    await run(
      env,
      `UPDATE push_subs SET last_ok=?, failures=?, active=?, last_delivery=datetime('now'), last_note=? WHERE id=?`,
      ok.ok ? 1 : 0,
      ok.ok ? 0 : Number(s.failures || 0) + 1,
      ok.ok || !ok.gone ? 1 : 0,
      ok.detail,
      s.id,
    );
    if (ok.ok) sent++;
  }
  return { subs: subs.length, sent };
}

export async function pushTenant(env: Env, tenantId: string, payload: Record<string, unknown>) {
  const { all, run } = await import('./db');
  const subs = await all<any>(env, `SELECT * FROM push_subs WHERE tenant_id=? AND active=1 AND kind='owner'`, tenantId);
  let sent = 0;
  for (const s of subs) {
    const r = await sendPush(env, s, payload);
    if (r.ok) {
      sent++;
      // The service answers 201 for a message it will drop without a word, so the
      // status is kept: it is the only trace between "accepted" and "shown".
      await run(env, `UPDATE push_subs SET last_ok=datetime('now'), failures=0, last_note=? WHERE id=?`, `ok ${r.status}`, s.id);
    } else {
      await run(env, `UPDATE push_subs SET failures=failures+1, last_note=? ${r.gone ? ', active=0' : ''} WHERE id=?`, String(r.detail || `HTTP ${r.status}`).slice(0, 160), s.id);
    }
  }
  return { subs: subs.length, sent };
}
