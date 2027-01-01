import { bytesFromBase64, get } from '../_lib/storage';
import type { Env } from '../_lib/http';

// The public face of the bucket. A page can point an <img> here and the bytes
// come from Drive (or D1 before gasBase is wired) with a long cache.
export const onRequest = async (context: any): Promise<Response> => {
  const env: Env = context.env;
  const key = (Array.isArray(context.params.path) ? context.params.path : [context.params.path]).filter(Boolean).join('/');
  if (!key) return new Response('key required', { status: 400 });

  const hit = await get(env, key);
  if (!hit) return new Response('not found', { status: 404, headers: { 'cache-control': 'public, max-age=60' } });
  if (hit.unavailable) {
    return new Response('storage is briefly unavailable', {
      status: 503,
      headers: { 'retry-after': '30', 'cache-control': 'no-store' },
    });
  }

  // Newer uploads are a real Drive file behind a public link; point the browser
  // at it instead of copying the bytes through us on every view.
  if (hit.redirect) {
    return new Response(null, {
      status: 302,
      headers: { location: hit.redirect, 'cache-control': 'public, max-age=604800', 'x-storage': `${hit.provider}-files` },
    });
  }

  const body = typeof hit.body === 'string' ? bytesFromBase64(hit.body) : hit.body;
  return new Response(body, {
    headers: {
      'content-type': hit.contentType,
      'cache-control': 'public, max-age=604800, immutable',
      'x-storage': hit.provider,
    },
  });
};
