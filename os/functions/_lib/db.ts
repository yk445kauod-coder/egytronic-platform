import type { Env } from './http';
import { id, now, safeJson } from './http';

export async function all<T = Record<string, unknown>>(
  env: Env,
  sql: string,
  ...params: unknown[]
): Promise<T[]> {
  const stmt = env.DB.prepare(sql);
  const bound = params.length ? stmt.bind(...params) : stmt;
  const res = await bound.all<T>();
  return (res.results || []) as T[];
}

export async function first<T = Record<string, unknown>>(
  env: Env,
  sql: string,
  ...params: unknown[]
): Promise<T | null> {
  const stmt = env.DB.prepare(sql);
  const bound = params.length ? stmt.bind(...params) : stmt;
  return (await bound.first<T>()) as T | null;
}

export async function run(env: Env, sql: string, ...params: unknown[]): Promise<D1Result> {
  const stmt = env.DB.prepare(sql);
  return params.length ? stmt.bind(...params).run() : stmt.run();
}

export async function audit(
  env: Env,
  entry: { actor?: string; action: string; resource_type?: string; resource_id?: string; detail?: unknown; ip?: string },
): Promise<void> {
  try {
    await run(
      env,
      `INSERT INTO os_audit (id, actor, action, resource_type, resource_id, detail, ip, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      id('aud'),
      entry.actor || 'system',
      entry.action,
      entry.resource_type || null,
      entry.resource_id || null,
      entry.detail ? JSON.stringify(entry.detail).slice(0, 4000) : null,
      entry.ip || null,
      now(),
    );
  } catch {
    // Audit must never break the request it records.
  }
}

export async function setting(env: Env, key: string, fallback = ''): Promise<string> {
  const row = await first<{ value: string }>(env, 'SELECT value FROM os_settings WHERE key = ?', key);
  return row?.value ?? fallback;
}

export async function putSetting(env: Env, key: string, value: string): Promise<void> {
  await run(
    env,
    `INSERT INTO os_settings (key, value, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    key,
    value,
    now(),
  );
}

export function hydrate<T extends Record<string, unknown>>(row: T, fields: string[]): T {
  const out: Record<string, unknown> = { ...row };
  for (const field of fields) {
    if (typeof out[field] === 'string') out[field] = safeJson(out[field] as string, []);
  }
  return out as T;
}

export function count(rows: { n?: number }[]): number {
  return Number(rows[0]?.n ?? 0);
}

// A run token is minted per session and handed to the GitHub Actions job. It can
// only read that session's context and post its callback, so no workspace key or
// model key ever has to live in the repository.
export async function sessionByRunToken(env: Env, runToken: string): Promise<{ id: string } | null> {
  if (!runToken || runToken.length < 20) return null;
  // The token travels in a dispatch payload and lands in workflow logs, so it
  // is not a permanent key: a week is longer than any run and short enough that
  // an old log is worthless.
  const row = await first<{ id: string }>(
    env,
    `SELECT id FROM os_sessions WHERE run_token = ? AND created_at > datetime('now','-7 days')`,
    runToken,
  );
  return row || null;
}
