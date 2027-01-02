// The owner of a client business gets their own door: /owner/<slug>. It shares
// the database but nothing else with the OS, and every query below is scoped to
// the tenant inside the signed cookie, never to a value from the request.
import type { Env } from './http';
import { first } from './db';

// Workers WebCrypto caps PBKDF2 at 100000 iterations.
const ITERATIONS = 100_000;

const enc = new TextEncoder();

function toHex(buf: ArrayBuffer): string {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function b64url(input: string): string {
  return btoa(unescape(encodeURIComponent(input))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function unb64url(input: string): string {
  return decodeURIComponent(escape(atob(input.replace(/-/g, '+').replace(/_/g, '/'))));
}

async function pbkdf2(password: string, salt: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: enc.encode(salt), iterations: ITERATIONS, hash: 'SHA-256' },
    key,
    256,
  );
  return toHex(bits);
}

function secret(env: Env): string {
  return `${(env as any).OS_KEY || 'egytronic-owner'}:${(env as any).CONTACT_SALT || 'salt'}`;
}

async function hmac(value: string, env: Env): Promise<string> {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret(env)), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return toHex(await crypto.subtle.sign('HMAC', key, enc.encode(value)));
}

export type OwnerSession = { tenant_id: string; slug: string; login: string; name: string };

export async function makeSession(session: OwnerSession, env: Env): Promise<string> {
  const body = b64url(JSON.stringify(session));
  return `${body}.${await hmac(body, env)}`;
}

export async function readSession(request: Request, env: Env, slug: string): Promise<OwnerSession | null> {
  const raw = request.headers.get('cookie') || '';
  const match = raw.match(new RegExp(`(?:^|;\\s*)own_${slug.replace(/[^a-z0-9-]/gi, '')}=([^;]+)`));
  if (!match) return null;
  const [body, sig] = decodeURIComponent(match[1]).split('.');
  if (!body || !sig) return null;
  if ((await hmac(body, env)) !== sig) return null;
  try {
    const parsed = JSON.parse(unb64url(body)) as OwnerSession;
    return parsed.slug === slug ? parsed : null;
  } catch {
    return null;
  }
}

export function cookie(slug: string, value: string, maxAge = 60 * 60 * 12): string {
  // The attributes were glued to Max-Age ("43200Secure"), so the Secure flag was
  // part of the number and the cookie could travel over plain http.
  return `own_${slug.replace(/[^a-z0-9-]/gi, '')}=${encodeURIComponent(value)}; Path=/owner/${slug}; HttpOnly; SameSite=Lax; Max-Age=${maxAge}; Secure`;
}

export async function createOwner(
  env: Env,
  tenantId: string,
  slug: string,
  login: string,
  password: string,
): Promise<void> {
  const salt = toHex(crypto.getRandomValues(new Uint8Array(16)).buffer);
  const hash = await pbkdf2(password, salt);
  await (await import('./db')).run(
    env,
    `INSERT INTO cl_owners (id, tenant_id, tenant_slug, login, pass_hash, pass_salt) VALUES (?,?,?,?,?,?)`,
    `ow_${crypto.randomUUID().slice(0, 12)}`,
    tenantId,
    slug,
    login.toLowerCase(),
    hash,
    salt,
  );
}

export async function checkOwner(
  env: Env,
  slug: string,
  login: string,
  password: string,
): Promise<OwnerSession | null> {
  const row = await first<any>(
    env,
    `SELECT o.*, t.name AS tenant_name FROM cl_owners o JOIN bk_tenants t ON t.id = o.tenant_id
      WHERE o.tenant_slug=? AND o.login=?`,
    slug,
    login.toLowerCase(),
  );
  if (!row) return null;
  const hash = await pbkdf2(password, row.pass_salt);
  if (hash !== row.pass_hash) return null;
  return { tenant_id: row.tenant_id, slug: row.tenant_slug, login: row.login, name: row.tenant_name };
}
