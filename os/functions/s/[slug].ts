import { siteBySlug } from '../_lib/site_builder';

// Published client pages live in D1 and are served from here, so a brief can
// become a real URL on the same deploy without a second host.
export const onRequest = async (context: any): Promise<Response> => {
  const { params, env } = context;
  const slug = String(params.slug || '').replace(/[^A-Za-z0-9\u0600-\u06FF-]/g, '');
  if (!slug) return new Response('not found', { status: 404 });
  const row = await siteBySlug(env, slug);
  if (!row) return new Response('not found', { status: 404 });
  return new Response(row.html, {
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'public, max-age=60',
      'x-robots-tag': 'noindex',
    },
  });
};
