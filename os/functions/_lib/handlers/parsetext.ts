import { parseMenuText } from '../parse_menu';
import { json, str } from '../http';
import type { Ctx } from './system';

// POST /api/parse/text  { text }
// The first stop of the extraction pipeline: if a plain text parse finds prices,
// no model is ever called. The caller decides whether to escalate.
export async function text({ request }: Ctx) {
  const b = (await request.json().catch(() => ({}))) as any;
  const input = str(b.text || '', 200_000);
  if (input.trim().length < 3) return json({ ok: false, error: 'مفيش نص', code: 'empty' }, 422);

  const { items, sections } = parseMenuText(input);
  const withPrice = items.filter((i) => i.price > 0);
  return json({
    ok: withPrice.length > 0,
    engine: 'regex',
    items: withPrice,
    sections,
    count: withPrice.length,
    escalate: withPrice.length === 0,
  });
}
