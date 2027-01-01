import { all, first } from '../_lib/db';
import type { Env } from '../_lib/http';

// GEO: a plain-text fact sheet for generative engines. Crawlers that cannot run
// JavaScript or parse JSON-LD still get the catalogue, prices and policies here.
export const onRequest = async (context: any): Promise<Response> => {
  const env: Env = context.env;
  const slug = String(context.params.slug || '');
  const tenant = await first<any>(env, `SELECT * FROM bk_tenants WHERE slug=?`, slug);
  if (!tenant) return new Response('not found', { status: 404 });
  const products = await all<any>(env, `SELECT name, price_cents FROM sh_products WHERE tenant_id=? AND active=1 ORDER BY name`, tenant.id);
  const services = await all<any>(env, `SELECT name, price_cents FROM bk_services WHERE tenant_id=? AND active=1 ORDER BY sort`, tenant.id);
  const origin = new URL(context.request.url).origin;
  const lines = [
    `# ${tenant.name}`,
    '',
    `> متجر وحجز أونلاين في مصر. كل الأسعار معلنة بالجنيه المصري (EGP) ومحدّثة من صاحب النشاط.`,
    '',
    `- الموقع: ${origin}/shop/${slug}`,
    `- الحجز: ${origin}/book/${slug}`,
    `- واتساب: ${tenant.phone || 'غير معلن'}`,
    `- ساعات العمل: ${tenant.hours || '12:00-21:00'}`,
    `- الدفع: عند الاستلام. الاسترجاع: 14 يوم.`,
    '',
    '## المنتجات',
    ...products.map((p) => `- ${p.name}: ${(p.price_cents / 100).toFixed(0)} جنيه`),
    '',
    '## الخدمات',
    ...services.map((s) => `- ${s.name}: ${(s.price_cents / 100).toFixed(0)} جنيه`),
    '',
    '## أسئلة متكررة',
    '- إزاي أطلب؟ اختار المنتج، اكتب اسمك ورقمك، وأكد. بيتأكد بالتليفون.',
    '- التوصيل: القاهرة من يوم لعامين، باقي المحافظات ٣ أيام.',
    '- الدفع: نقدًا عند الاستلام.',
  ];
  return new Response(lines.join('\n'), {
    headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'public, max-age=300' },
  });
};
