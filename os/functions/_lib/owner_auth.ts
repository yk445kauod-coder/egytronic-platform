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

export type OwnerSession = {
  tenant_id: string;
  slug: string;
  login: string;
  name: string;
  /** Random per session, echoed by every form: a page on another origin has no
   *  way to read it, so it cannot post as the owner. */
  csrf?: string;
  /** The browser honours Max-Age, a stolen cookie does not: the session expires. */
  exp?: number;
};

const SESSION_MS = 12 * 60 * 60 * 1000;

function randomHex(bytes: number): string {
  return [...crypto.getRandomValues(new Uint8Array(bytes))].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function sameString(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function makeSession(session: OwnerSession, env: Env): Promise<string> {
  const payload: OwnerSession = {
    ...session,
    csrf: session.csrf || randomHex(16),
    exp: session.exp || Date.now() + SESSION_MS,
  };
  const body = b64url(JSON.stringify(payload));
  return `${body}.${await hmac(body, env)}`;
}

/** Reissues a valid session with a token. Cookies minted before CSRF existed
 *  keep working: the first page they open is served with a replacement. */
export async function withFreshCsrf(session: OwnerSession, env: Env): Promise<{ session: OwnerSession; setCookie: string }> {
  const renewed: OwnerSession = { ...session, csrf: randomHex(16), exp: Date.now() + SESSION_MS };
  return { session: renewed, setCookie: cookie(session.slug, await makeSession(renewed, env)) };
}

export function csrfOk(session: OwnerSession, token: string): boolean {
  return Boolean(session.csrf) && sameString(token, String(session.csrf));
}

export async function readSession(request: Request, env: Env, slug: string): Promise<OwnerSession | null> {
  const raw = request.headers.get('cookie') || '';
  const name = `own_${slug.replace(/[^a-z0-9-]/gi, '')}`;
  // A browser keeps one cookie per (name, path). While the path was
  // /owner/<slug> and the push endpoints asked the same name on /, two copies
  // travelled together and this took whichever came first — usually the stale
  // one. Every candidate now gets a chance, and the last valid one wins, which
  // matches the order browsers send (most specific path first).
  const values = [...raw.matchAll(new RegExp(`(?:^|;\\s*)${name}=([^;]+)`, 'g'))].map((m) => m[1]);
  let fallback: OwnerSession | null = null;
  for (const value of values.reverse()) {
    const [body, sig] = decodeURIComponent(value).split('.');
    if (!body || !sig) continue;
    if (!sameString(await hmac(body, env), sig)) continue;
    try {
      const parsed = JSON.parse(unb64url(body)) as OwnerSession;
      if (parsed.slug !== slug) continue;
      // Sessions minted before this check carry no exp; they are refused rather
      // than trusted forever.
      if (!parsed.exp || Number(parsed.exp) < Date.now()) continue;
      fallback = parsed;
      break;
    } catch {
      continue;
    }
  }
  return fallback;
}

/** Expires the cookie shape that was scoped to /owner/<slug>. Two live copies of
 *  one name are how a page ends up showing one token while /api sends another. */
export function clearLegacyCookie(slug: string): string {
  return `own_${slug.replace(/[^a-z0-9-]/gi, '')}=; Path=/owner/${slug}; HttpOnly; SameSite=Lax; Max-Age=0; Secure`;
}

export function cookie(slug: string, value: string, maxAge = 60 * 60 * 12): string {
  // The attributes were glued to Max-Age ("43200Secure"), so the Secure flag was
  // part of the number and the cookie could travel over plain http.
  // Path is the whole origin on purpose: the push endpoints live under /api,
  // and a cookie scoped to /owner/<slug> never reached them, so every
  // subscription and test failed with "مش مسجل دخول". The name carries the
  // slug, so two shops can be signed in in the same browser.
  return `own_${slug.replace(/[^a-z0-9-]/gi, '')}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}; Secure`;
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
