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
const TABLE = 'files';
const SAFE = /[^a-z0-9._/-]+/gi;

// gasBase answers MCP over JSON-RPC on one URL: tools/call, and the payload comes
// back as JSON inside content[0].text. A row read costs a few seconds, so /f/<key>
// caches hard in front of it.
async function mcp(env: Env, tool: string, args: Record<string, unknown>): Promise<any> {
  const url = String((env as any).GAS_URL || '').trim();
  if (!url) throw new Error('GAS_URL مش مضبوط');
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      authorization: `Bearer ${String((env as any).GAS_TOKEN || '')}`,
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: tool, arguments: args } }),
    signal: AbortSignal.timeout(25_000),
  });
  if (!res.ok) throw new Error(`gasBase ${res.status}`);
  const body = (await res.json()) as any;
  if (body.error) throw new Error(String(body.error.message || 'gasBase error'));
  const text = body?.result?.content?.[0]?.text ?? '{}';
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`gasBase: ${String(text).slice(0, 120)}`);
  }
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
    try {
      await mcp(env, 'mb_upsert_rows', {
        table: TABLE,
        key: 'key',
        rows: [{ key, content_type: contentType, size: bytes.byteLength, data: base64FromBytes(bytes), created_at: new Date().toISOString() }],
      });
      return { key, provider: 'gas', url: `/f/${key}`, size: bytes.byteLength };
    } catch {
      // Drive down: keep the upload on the D1 floor rather than lose it.
    }
  }

  if (bytes.byteLength > MAX_D1) throw new Error('الملف كبير للتخزين الاحتياطي — اربط gasBase');
  await run(
    env,
    `INSERT INTO os_blobs (key, content_type, size, data, provider) VALUES (?,?,?,?,'d1')
     ON CONFLICT(key) DO UPDATE SET content_type=excluded.content_type, size=excluded.size, data=excluded.data`,
    key, contentType, bytes.byteLength, base64FromBytes(bytes),
  );
  return { key, provider: 'd1', url: `/f/${key}`, size: bytes.byteLength };
}

export async function get(env: Env, key: string): Promise<GetResult> {
  if (hasGas(env)) {
    try {
      const q = await mcp(env, 'mb_query_rows', { table: TABLE, where: { key }, limit: 1 });
      const row = (q.rows || [])[0];
      if (row?.data) return { body: row.data, contentType: row.content_type || 'application/octet-stream', provider: 'gas' };
    } catch {
      // fall through to D1
    }
  }
  const row = await first<any>(env, `SELECT content_type, data FROM os_blobs WHERE key=?`, key);
  if (!row) return null;
  return { body: row.data, contentType: row.content_type, provider: 'd1' };
}

export async function del(env: Env, key: string): Promise<void> {
  if (hasGas(env)) {
    try {
      await mcp(env, 'mb_delete_where', { table: TABLE, where: { key } });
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
      const q = await mcp(env, 'mb_sql', {
        sql: `select key, size, created_at from ${TABLE} where key like '${safe}%' order by created_at desc limit 200`,
      });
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
