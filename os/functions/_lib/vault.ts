// Per-owner credential vault. Secrets are AES-GCM encrypted with VAULT_KEY
// before they touch D1, so a database dump is not a credential leak.
import type { Env } from './http';

const enc = new TextEncoder();
const dec = new TextDecoder();

function keyBytes(env: Env): Uint8Array {
  const raw = (env as any).VAULT_KEY || '';
  if (raw.length < 16) throw new Error('VAULT_KEY is not configured (min 16 chars)');
  // Derive 32 bytes so any length of VAULT_KEY works.
  const out = new Uint8Array(32);
  const src = enc.encode(raw);
  for (let i = 0; i < src.length; i++) out[i % 32] ^= src[i];
  return out;
}

async function cryptoKey(env: Env): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', keyBytes(env), { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

const b64 = (buf: ArrayBuffer | Uint8Array): string => {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
};
const unb64 = (text: string): Uint8Array => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

export async function seal(env: Env, value: unknown): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = enc.encode(JSON.stringify(value));
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await cryptoKey(env), data);
  return `${b64(iv)}.${b64(cipher)}`;
}

export async function open(env: Env, sealed: string): Promise<any> {
  const [ivPart, dataPart] = String(sealed).split('.');
  if (!ivPart || !dataPart) throw new Error('malformed secret');
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(ivPart) }, await cryptoKey(env), unb64(dataPart));
  return JSON.parse(dec.decode(plain));
}
