import { first, run } from './db';
import { type Env } from './http';

// Storage that behaves like a bucket, backed by whatever is free today.
//
//   gas    → the gasBase app (Google Apps Script behind Pages). Files live in a
//            Drive folder, gasBase speaks the four verbs below to us.
//   d1     → os_blobs, base64 in D1. Capped at ~1.8 MB so a row stays under the
//            D1 limits; it exists so uploads work before gasBase is wired.
//
// Both answer the same four calls, so callers never learn which one ran.

export type PutResult = { key: string; provider: 'gas' | 'd1'; door: 's3' | 'files' | 'rows' | 'd1'; url: string; size: number };
export type GetResult = {
  body: ArrayBuffer | string;
  contentType: string;
  provider: 'gas' | 'd1';
  redirect?: string;
  unavailable?: boolean;
} | null;

const MAX_D1 = 1_800_000;
const MAX_FILE = 8_000_000;
const TABLE = 'files';
const SAFE = /[^a-z0-9._/-]+/gi;

// gasBase answers POST /api with {action, payload, key}. The service key goes in
// `key`; putting it in `token` is rejected with "needs a key or a session", which
// is what the docs' example implies and what cost us an afternoon.
function endpoints(env: Env): { api: string; project: string } | null {
  const url = String((env as any).GAS_URL || '').trim();
  if (!url) return null;
  const project = url.replace(/\/$/, '').split('/').filter(Boolean).pop() || '';
  const api = url.replace(/\/mcp\/[^/]+\/?$/, '/api');
  if (!project || api === url) return null;
  return { api, project };
}

// The day gasBase ships s3BucketCheck_ (PR #48), the documented /s3 door opens
// and we take it: raw bytes, ETag, no base64 rows. Until then every /s3 call
// answers {"ok":false,"error":"s3BucketCheck_ is not defined"} and we fall back
// to rows without the caller noticing.
const BUCKET = 'egytronic';
let bucketReady = false;

// gasBase answers a PUT on the bucket itself by creating it, and refuses object
// writes into a bucket that does not exist yet. One call per isolate is enough.
async function ensureBucket(env: Env): Promise<void> {
  if (bucketReady) return;
  const url = s3Url(env);
  if (!url) return;
  await fetch(url, {
    method: 'PUT',
    headers: { 'x-mb-key': (env as any).GAS_TOKEN || '', 'content-type': 'application/json' },
  }).catch(() => null);
  bucketReady = true;
}

function s3Url(env: Env, key?: string): string | null {
  const ep = endpoints(env);
  if (!ep) return null;
  const base = ep.api.replace(/\/api$/, '');
  return `${base}/s3/${ep.project}/${BUCKET}${key ? `/${key.split('/').map(encodeURIComponent).join('/')}` : ''}`;
}

async function s3Send(env: Env, method: string, key?: string, body?: BodyInit, contentType?: string): Promise<Response | null> {
  const url = s3Url(env, key);
  if (!url) return null;
  try {
    return await fetch(url, {
      method,
      headers: { 'x-mb-key': String((env as any).GAS_TOKEN || ''), ...(contentType ? { 'content-type': contentType } : {}) },
      body,
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    return null;
  }
}

async function gasCall(env: Env, action: string, payload: Record<string, unknown>): Promise<any> {
  const ep = endpoints(env);
  if (!ep) throw new Error('GAS_URL مش مضبوط');
  const res = await fetch(ep.api, {
    method: 'POST',
    headers: { 'content-type': 'text/plain' },
    body: JSON.stringify({ action, payload: { project: ep.project, ...payload }, key: String((env as any).GAS_TOKEN || '') }),
    signal: AbortSignal.timeout(25_000),
  });
  const body = (await res.json().catch(() => ({}))) as any;
  if (!body || body.ok === false) throw new Error(String(body?.error || `gasBase ${res.status}`));
  return body.data ?? body;
}

// POST /sql takes the service key in `key` too, and is the only reliable
// prefix search: the rows `contains` filter returns nothing even when it matches.
async function gasSql(env: Env, sql: string): Promise<any> {
  const ep = endpoints(env);
  if (!ep) throw new Error('GAS_URL مش مضبوط');
  const res = await fetch(ep.api.replace(/\/api$/, '/sql'), {
    method: 'POST',
    headers: { 'content-type': 'text/plain' },
    body: JSON.stringify({ project: ep.project, key: String((env as any).GAS_TOKEN || ''), sql }),
    signal: AbortSignal.timeout(25_000),
  });
  const body = (await res.json().catch(() => ({}))) as any;
  if (body?.ok === false) throw new Error(String(body.error));
  return body;
}

export function storageKey(kind: string, tenant: string, name: string): string {
  const ext = (name.match(/\.(png|jpe?g|webp|gif|svg|pdf|mp4|webm|txt|md|csv)$/i) || ['.bin'])[0].toLowerCase();
  const stamp = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const base = `${kind}/${tenant}/${stamp}${ext}`;
  return base.replace(SAFE, '-').replace(/-+/g, '-');
}

function hasGas(env: Env): boolean {
  return Boolean(String((env as any).GAS_URL || '').trim());
}

export function storageMode(env: Env): 'gas' | 'd1' {
  return hasGas(env) ? 'gas' : 'd1';
}

export async function put(env: Env, key: string, bytes: ArrayBuffer, contentType: string): Promise<PutResult> {
  if (bytes.byteLength > MAX_FILE) throw new Error(`الملف أكبر من ${Math.round(MAX_FILE / 1e6)} ميجا`);

  if (hasGas(env)) {
    await ensureBucket(env);
    const up = await s3Send(env, 'PUT', key, bytes, contentType);
    if (up?.ok) return { key, provider: 'gas', door: 's3', url: `/f/${key}`, size: bytes.byteLength };

    // A real Drive file plus a public link: five seconds where the row door takes
    // twenty, and the bytes stop living in the database.
    try {
      const name = key.split('/').pop() || 'file';
      const file = await gasCall(env, 'upload', { name, dataBase64: base64FromBytes(bytes), folder: BUCKET });
      if (file?.id && (file.downloadUrl || file.url)) {
        await Promise.all([
          gasCall(env, 'fileShare', { id: file.id, anyone: true }).catch(() => null),
          gasCall(env, 'rowInsert', {
            table: TABLE,
            row: { key, content_type: contentType, size: bytes.byteLength, url: file.downloadUrl || file.url, drive_id: file.id, created_at: new Date().toISOString() },
          }).catch(() => null),
        ]);
        return { key, provider: 'gas', door: 'files', url: `/f/${key}`, size: bytes.byteLength };
      }
    } catch {
      /* fall through to the row door */
    }

  }

  if (bytes.byteLength > MAX_D1) throw new Error('الملف كبير للتخزين الاحتياطي — اربط gasBase');
  await run(
    env,
    `INSERT INTO os_blobs (key, content_type, size, data, provider) VALUES (?,?,?,?,'d1')
     ON CONFLICT(key) DO UPDATE SET content_type=excluded.content_type, size=excluded.size, data=excluded.data`,
    key, contentType, bytes.byteLength, base64FromBytes(bytes),
  );
  return { key, provider: 'd1', door: 'd1', url: `/f/${key}`, size: bytes.byteLength };
}

export async function get(env: Env, key: string): Promise<GetResult> {
  if (hasGas(env)) {
    let gasError = false;
    try {
      const hit = await s3Send(env, 'GET', key);
      if (hit?.ok && !String(hit.headers.get('content-type') || '').includes('application/json')) {
        return { body: await hit.arrayBuffer(), contentType: hit.headers.get('content-type') || 'application/octet-stream', provider: 'gas' };
      }
    } catch {
      gasError = true;
    }
    try {
      const q = await gasCall(env, 'rows', { table: TABLE, where: { key }, limit: 1 });
      const row = (q.rows || [])[0];
      if (row?.url) return { body: '', contentType: row.content_type || 'application/octet-stream', provider: 'gas', redirect: String(row.url) };
      if (row?.data) return { body: row.data, contentType: row.content_type || 'application/octet-stream', provider: 'gas' };
    } catch {
      gasError = true;
    }
    // A throttle from Drive is not a missing file: say so, and never let a
    // cache keep the "404" for a week.
    if (gasError) return { body: '', contentType: 'text/plain', provider: 'gas', unavailable: true };
  }
  const row = await first<any>(env, `SELECT content_type, data FROM os_blobs WHERE key=?`, key);
  if (!row) return null;
  return { body: row.data, contentType: row.content_type, provider: 'd1' };
}

export async function del(env: Env, key: string): Promise<void> {
  if (hasGas(env)) {
    await s3Send(env, 'DELETE', `${key}`).catch(() => null);
    try {
      await gasCall(env, 'rowDelete', { table: TABLE, where: { key } });
    } catch {
      /* still clear the floor */
    }
  }
  await run(env, `DELETE FROM os_blobs WHERE key=?`, key);
}

export async function list(env: Env, prefix: string): Promise<{ key: string; size: number; at: string }[]> {
  if (hasGas(env)) {
    try {
      const safe = prefix.replace(/[^a-z0-9._/-]/gi, '');
      const q = await gasSql(env, `select key, size, created_at from ${TABLE} where key like '${safe}%' order by created_at desc limit 200`);
      return (q.rows || []).map((r: any) => ({ key: String(r.key), size: Number(r.size) || 0, at: String(r.created_at || '') }));
    } catch {
      /* fall through */
    }
  }
  const all = await import('./db').then((m) =>
    m.all<any>(env, `SELECT key, size, created_at FROM os_blobs WHERE key LIKE ? ORDER BY created_at DESC LIMIT 200`, `${prefix}%`),
  );
  return all.map((r) => ({ key: r.key, size: r.size, at: r.created_at }));
}

export function base64FromBytes(bytes: ArrayBuffer): string {
  const view = new Uint8Array(bytes);
  let out = '';
  const chunk = 0x8000;
  for (let i = 0; i < view.length; i += chunk) {
    out += String.fromCharCode(...view.subarray(i, i + chunk));
  }
  return btoa(out);
}

export function bytesFromBase64(b64: string): ArrayBuffer {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
}
