import { json, fail, str } from '../http';
import { ingest } from '../ingest';
import { complete, extractJson } from '../llm';
import type { Ctx } from './system';

const SYSTEM = `أنت محرك استخراج قوائم. بتاخد نص أو محتوى ملف وتطلّع الأصناف وأسعارها كما هي.
أعد JSON فقط: {"title":"اسم النشاط","items":[{"name":"الصنف","price":"السعر كما هو مكتوب","note":"تفصيل قصير أو فراغ"}],"phone":"رقم أو فراغ","currency":"EGP"}
قواعد: ممنوع تخترع صنف أو سعر. لو السعر مش موجود اكتب "حسب الطلب". شيل التكرار. أقصى 40 صنف.`;

export function priceToCents(raw: string): number {
  const digits = String(raw || '').replace(/[^\d.]/g, '');
  const value = Number.parseFloat(digits);
  return Number.isFinite(value) && value > 0 ? Math.round(value * 100) : 0;
}

// One place that turns any source (link, PDF, photo, sheet, pasted text) into the
// same item list, so the builder, the booking page and the shop all agree.
export async function extract({ env, request }: Ctx) {
  const b = (await request.json().catch(() => ({}))) as any;
  const text = str(b.text || '', 24000).trim();
  const url = str(b.url || '', 500).trim();
  if (!text && !url) return fail('محتاج نص أو لينك', 422);

  let payload = text;
  let kind = 'text';
  if (url) {
    try {
      const got = await ingest(env, url);
      payload = got.text;
      kind = got.kind;
    } catch (e) {
      return fail(e instanceof Error ? e.message : String(e), 422, 'ingest_failed');
    }
  }

  let parsed: any = {};
  // A PDF or a photo was already turned into this JSON by the vision model, so
  // asking a second model to read its own output loses items. Parse it directly
  // and only fall back to a text pass when that fails.
  const direct: any = kind === 'pdf' || kind === 'image' ? extractJson(payload) : null;
  if (direct && Array.isArray(direct.items) && direct.items.length) {
    parsed = direct;
  } else {
    try {
      const raw = await complete(env, { system: SYSTEM, messages: [{ role: 'user', content: payload }], json: true, prefer: 'gemini' });
      parsed = extractJson(raw) || {};
    } catch (e) {
      return fail(e instanceof Error ? e.message : String(e), 502, 'extract_failed');
    }
  }

  const items = (Array.isArray(parsed.items) ? parsed.items : [])
    .map((i: any) => ({
      name: String(i?.name || '').trim().slice(0, 80),
      price: String(i?.price || '').trim().slice(0, 40) || 'حسب الطلب',
      note: String(i?.note || '').trim().slice(0, 120),
    }))
    .filter((i: any) => i.name)
    .map((i: any) => ({ ...i, price_cents: priceToCents(i.price) }))
    .slice(0, 40);

  if (!items.length) return fail('مفيش أصناف واضحة في المصدر ده', 422, 'empty');
  return json({
    ok: true,
    kind,
    title: String(parsed.title || '').trim().slice(0, 120),
    phone: String(parsed.phone || '').replace(/[^0-9+]/g, '').slice(0, 20),
    items,
    count: items.length,
  });
}
