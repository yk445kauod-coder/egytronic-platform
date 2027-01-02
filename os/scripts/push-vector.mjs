#!/usr/bin/env node
// Holds our envelope against RFC 8291 Appendix A: the same user-agent keys, the
// same salt and the same application-server key must produce the bytes the RFC
// prints. If this passes, a phone that supports Web Push can read what we send.
//
//   node scripts/push-vector.mjs
// esbuild ships with vite, so CI already has it under os/web/node_modules; a
// machine with a root install finds it there instead. Try both, fail loudly.
const { build } = await import('esbuild').catch(() =>
  import(new URL('../web/node_modules/esbuild/lib/main.js', import.meta.url).href),
);
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const b64 = (s) => {
  const p = s.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(p + '='.repeat((4 - (p.length % 4)) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};

// RFC 8291 Appendix A (whitespace removed).
const V = {
  plaintext: b64('V2hlbiBJIGdyb3cgdXAsIEkgd2FudCB0byBiZSBhIHdhdGVybWVsb24'),
  asPublic: b64('BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8'),
  asPrivate: b64('yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw'),
  uaPublic: b64('BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4'),
  salt: b64('DGv6ra1nlYgDCS1FRnbzlw'),
  auth: b64('BTBZMqHH6r4Tts7J_aSIgg'),
  header: b64('DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8'),
  cipher: b64('8pfeW0KbunFT06SuDKoJH9Ql87S1QUrdirN6GcG7sFz1y1sqLgVi1VhjVkHsUoEsbI_0LpXMuGvnzQ'),
};

let failed = 0;
const check = (label, ok, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? '✓' : '✗'} ${label}${detail ? ' — ' + detail : ''}`);
};

const dir = mkdtempSync(join(tmpdir(), 'push-vector-'));
const outfile = join(dir, 'push.mjs');
await build({
  entryPoints: ['functions/_lib/push.ts'],
  bundle: true,
  format: 'esm',
  platform: 'neutral',
  outfile,
  external: ['cloudflare:*'],
});
const { encryptBody } = await import(pathToFileURL(outfile).href);

const asPrivate = await crypto.subtle.importKey(
  'jwk',
  {
    kty: 'EC',
    crv: 'P-256',
    d: Buffer.from(V.asPrivate).toString('base64url'),
    x: Buffer.from(V.asPublic.slice(1, 33)).toString('base64url'),
    y: Buffer.from(V.asPublic.slice(33, 65)).toString('base64url'),
  },
  { name: 'ECDH', namedCurve: 'P-256' },
  true,
  ['deriveBits'],
);

const body = await encryptBody(V.uaPublic, V.auth, V.plaintext, { salt: V.salt, asPrivate, asPublic: V.asPublic });

const expected = new Uint8Array(V.header.length + V.cipher.length);
expected.set(V.header, 0);
expected.set(V.cipher, V.header.length);

const same = body.length === expected.length && body.every((b, i) => b === expected[i]);
check('the envelope matches the RFC 8291 vector byte for byte', same, `${body.length} vs ${expected.length} bytes`);
if (!same) {
  console.log('  got     ', Buffer.from(body).toString('base64url'));
  console.log('  expected', Buffer.from(expected).toString('base64url'));
}

// ---- VAPID (RFC 8292): the header a push service authenticates us with ----
const { vapidHeader } = await import(pathToFileURL(outfile).href);
const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
const raw = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
const jwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
const u = (b) => Buffer.from(b).toString('base64url');
const env = { VAPID_PUBLIC: u(raw), VAPID_PRIVATE: jwk.d, VAPID_SUBJECT: 'mailto:owner@egytronic.pages.dev' };
const header = await vapidHeader(env, 'https://fcm.googleapis.com/fcm/send/abc');
const m = header.match(/^vapid t=([^,]+), k=(.+)$/);
check('the VAPID header parses', Boolean(m));
if (m) {
  const [h, c, sig] = m[1].split('.');
  const verified = await crypto.subtle.verify(
    { name: 'ECDSA', hash: 'SHA-256' },
    await crypto.subtle.importKey('raw', raw, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']),
    b64(sig),
    new TextEncoder().encode(`${h}.${c}`),
  );
  check('the JWT signature verifies with the published key', verified);
  check('the key in the header is the one browsers subscribe with', m[2] === u(raw));
  const claims = JSON.parse(Buffer.from(b64(c)).toString());
  check('the claims name the push service', claims.aud === 'https://fcm.googleapis.com', claims.aud);
  check('the token expires inside a day', claims.exp - Math.floor(Date.now() / 1000) < 24 * 3600);
}

console.log(failed ? '\nvector failed' : '\nvector passed');
process.exit(failed ? 1 : 0);
