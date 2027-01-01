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

export type PutResult = { key: string; provider: 'gas' | 'd1'; url: string; size: number };
export type GetResult = { body: ArrayBuffer | string; contentType: string; provider: 'gas' | 'd1' } | null;

const MAX_D1 = 1_800_000;
const MAX_FILE = 8_000_000;

const SAFE = /[^a-z0-9._/-]+/gi;

export function storageKey(kind: string, tenant: string, name: string): string {
  const ext = (name.match(/\.(png|jpe?g|webp|gif|svg|pdf|mp4|webm|txt|md|csv)$/i) || ['.bin'])[0].toLowerCase();
  const stamp = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const base = `${kind}/${tenant}/${stamp}${ext}`;
  return base.replace(SAFE, '-').replace(/-+/g, '-');
}

function gasBase(env: Env): { url: string; token: string } | null {
  const url = String((env as any).GAS_URL || '').trim();
  if (!url) return null;
  return { url: url.replace(/\/$/, ''), token: String((env as any).GAS_TOKEN || '') };
}

export function storageMode(env: Env): 'gas' | 'd1' {
  return gasBase(env) ? 'gas' : 'd1';
}

export async function put(env: Env, key: string, bytes: ArrayBuffer, contentType: string): Promise<PutResult> {
  if (bytes.byteLength > MAX_FILE) throw new Error(`الملف أكبر من ${Math.round(MAX_FILE / 1e6)} ميجا`);

  const gas = gasBase(env);
  if (gas) {
    const res = await fetch(`${gas.url}?action=put`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${gas.token}` },
      body: JSON.stringify({
        key,
        contentType,
        dataBase64: base64FromBytes(bytes),
        folder: String((env as any).GAS_FOLDER || 'egytronic'),
      }),
    });
    if (res.ok) {
      const data = (await res.json().catch(() => ({}))) as any;
      if (data?.ok !== false) return { key, provider: 'gas', url: `/f/${key}`, size: bytes.byteLength };
    }
    // A broken Drive must not lose the upload: fall through to D1.
  }

  if (bytes.byteLength > MAX_D1) throw new Error('الملف كبير للتخزين الاحتياطي — اربط gasBase');
  const b64 = base64FromBytes(bytes);
  await run(
    env,
    `INSERT INTO os_blobs (key, content_type, size, data, provider) VALUES (?,?,?,?,'d1')
     ON CONFLICT(key) DO UPDATE SET content_type=excluded.content_type, size=excluded.size, data=excluded.data`,
    key, contentType, bytes.byteLength, b64,
  );
  return { key, provider: 'd1', url: `/f/${key}`, size: bytes.byteLength };
}

export async function get(env: Env, key: string): Promise<GetResult> {
  const gas = gasBase(env);
  if (gas) {
    const res = await fetch(`${gas.url}?action=get&key=${encodeURIComponent(key)}`, {
      headers: { authorization: `Bearer ${gas.token}` },
    });
    if (res.ok) {
      const type = res.headers.get('content-type') || '';
      if (type.includes('application/json')) {
        const data = (await res.json().catch(() => ({}))) as any;
        if (data?.dataBase64) {
          return { body: data.dataBase64, contentType: data.contentType || 'application/octet-stream', provider: 'gas' };
        }
      } else {
        return { body: await res.arrayBuffer(), contentType: type || 'application/octet-stream', provider: 'gas' };
      }
    }
  }
  const row = await first<any>(env, `SELECT content_type, data FROM os_blobs WHERE key=?`, key);
  if (!row) return null;
  return { body: row.data, contentType: row.content_type, provider: 'd1' };
}

export async function del(env: Env, key: string): Promise<void> {
  const gas = gasBase(env);
  if (gas) {
    await fetch(`${gas.url}?action=del&key=${encodeURIComponent(key)}`, {
      method: 'POST',
      headers: { authorization: `Bearer ${gas.token}` },
    }).catch(() => null);
  }
  await run(env, `DELETE FROM os_blobs WHERE key=?`, key);
}

export async function list(env: Env, prefix: string): Promise<{ key: string; size: number; at: string }[]> {
  const gas = gasBase(env);
  if (gas) {
    const res = await fetch(`${gas.url}?action=list&prefix=${encodeURIComponent(prefix)}`, {
      headers: { authorization: `Bearer ${gas.token}` },
    });
    if (res.ok) {
      const data = (await res.json().catch(() => ({}))) as any;
      if (Array.isArray(data?.files)) {
        return data.files.map((f: any) => ({ key: String(f.key), size: Number(f.size) || 0, at: String(f.at || '') }));
      }
    }
  }
  const rows = await first<any>(env, `SELECT count(*) c FROM os_blobs WHERE key LIKE ?`, `${prefix}%`);
  const all = await import('./db').then((m) => m.all<any>(env, `SELECT key, size, created_at FROM os_blobs WHERE key LIKE ? ORDER BY created_at DESC LIMIT 200`, `${prefix}%`));
  void rows;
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
