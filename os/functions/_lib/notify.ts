import type { Env } from './http';

export type NotifyResult = { ok: boolean; skipped?: boolean; detail?: string };

// A shop must never lose an order because a messenger was down: every failure
// here is returned, never thrown, and the order is already in the database.
export async function telegram(env: Env, chat: string, text: string, botToken = ''): Promise<NotifyResult> {
  // The secret from the environment wins; the token the owner pasted into their
  // own settings is the fallback, so a shop works before Cloudflare is touched.
  const token = String((env as any).TELEGRAM_BOT_TOKEN || botToken || '');
  const target = String(chat || (env as any).TELEGRAM_CHAT_ID || '').trim();
  if (!token) return { ok: false, skipped: true, detail: 'محتاج توكن البوت (من BotFather) في إعدادات المتجر' };
  if (!target) return { ok: false, skipped: true, detail: 'مفيش chat id' };
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chat_id: target, text: text.slice(0, 3900), disable_web_page_preview: true }),
    });
    const data = (await res.json().catch(() => ({}))) as any;
    if (res.ok && data?.ok) return { ok: true };
    return { ok: false, detail: String(data?.description || `telegram ${res.status}`).slice(0, 200) };
  } catch (e) {
    return { ok: false, detail: e instanceof Error ? e.message : String(e) };
  }
}

const egp = (c: number) => `${(c / 100).toLocaleString('ar-EG')} ج.م`;

export function orderMessage(order: { code: string; customer: string; phone: string; address: string; total_cents: number; note?: string }, items: { name: string; qty: number; unit: number }[], shop: string): string {
  const lines = items.map((l) => `• ${l.qty} × ${l.name} — ${egp(l.unit * l.qty)}`).join('\n');
  return [
    `🛒 أوردر جديد في ${shop}`,
    `الكود: ${order.code}`,
    `${order.customer} · ${order.phone}`,
    order.address ? `📍 ${order.address}` : '',
    lines,
    `الإجمالي: ${egp(order.total_cents)} — الدفع عند الاستلام`,
    order.note ? `📝 ${order.note}` : '',
  ].filter(Boolean).join('\n');
}
