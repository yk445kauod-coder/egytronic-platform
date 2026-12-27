import type { Env } from './http';

function timingSafeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const x = enc.encode(a);
  const y = enc.encode(b);
  if (x.length !== y.length) return false;
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

function presented(request: Request): string {
  const header = request.headers.get('authorization') || '';
  if (header.toLowerCase().startsWith('bearer ')) return header.slice(7).trim();
  return (request.headers.get('x-os-key') || '').trim();
}

// The OS key is a shared workspace key, not a per-user credential: every
// mutating call must present it. It is set with `wrangler pages secret put OS_KEY`
// and never lives in git.
export function authorised(request: Request, env: Env): boolean {
  const key = env.OS_KEY || '';
  if (!key) return false;
  const given = presented(request);
  return given.length > 0 && timingSafeEqual(given, key);
}

export function cronAuthorised(request: Request, env: Env): boolean {
  const secret = env.CRON_SECRET || '';
  if (!secret) return false;
  return timingSafeEqual((request.headers.get('x-cron-secret') || '').trim(), secret);
}

export function actor(request: Request): string {
  return request.headers.get('x-os-actor') || 'owner';
}
