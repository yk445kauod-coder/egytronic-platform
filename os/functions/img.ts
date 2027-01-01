import type { Env } from './_lib/http';

// Images are generated through this door so the API key stays on the server. A
// page can then say <img src="/img?p=..."> and the browser never sees a token.
export const onRequest = async (context: any): Promise<Response> => {
  const env: Env = context.env;
  const url = new URL(context.request.url);
  const prompt = (url.searchParams.get('p') || '').trim().slice(0, 400);
  const width = Math.min(1600, Math.max(256, Number(url.searchParams.get('w')) || 1024));
  const height = Math.min(1600, Math.max(256, Number(url.searchParams.get('h')) || 640));
  const seed = Number(url.searchParams.get('seed')) || 0;
  if (prompt.length < 3) return new Response('prompt required', { status: 400 });

  const target = `https://gen.pollinations.ai/image/${encodeURIComponent(prompt)}?width=${width}&height=${height}${
    seed ? `&seed=${seed}` : ''
  }`;
  const key = (env as any).POLLINATIONS_API_KEY;
  const headers: Record<string, string> = { accept: 'image/*' };
  if (key) headers.authorization = `Bearer ${String(key).trim()}`;

  const res = await fetch(target, { headers, cf: { cacheTtl: 86400, cacheEverything: true } } as any);
  if (!res.ok) return new Response(`image ${res.status}`, { status: 502 });
  return new Response(res.body, {
    headers: {
      'content-type': res.headers.get('content-type') || 'image/jpeg',
      'cache-control': 'public, max-age=604800, immutable',
    },
  });
};
