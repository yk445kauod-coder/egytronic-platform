import { all, first, run } from './db';
import type { Env } from './http';
import { telegram } from './notify';
import { pushTenant } from './push';

const egp = (c: number) => `${(c / 100).toLocaleString('ar-EG')} ج.م`;

/** The morning message: what sold, what is waiting, what is about to run out.
 *  Runs once a day from the tick; the day key makes a double tick harmless. */
export async function maybeDigest(env: Env, at: Date, force = false) {
  const cairo = new Date(at.getTime() + 3 * 3600 * 1000);
  if (!force && cairo.getUTCHours() !== 9) return null;
  const day = cairo.toISOString().slice(0, 10);
  const last = await first<any>(env, `SELECT value FROM os_settings WHERE key='shop_digest'`);
  if (!force && last?.value === day) return null;

  const tenants = await all<any>(env, `SELECT * FROM bk_tenants`);
  const sent: unknown[] = [];
  for (const t of tenants) {
    const today = await first<any>(
      env,
      `SELECT COUNT(*) AS n, SUM(total_cents) AS total FROM sh_orders WHERE tenant_id=? AND date(created_at)=date('now') AND status!='cancelled'`,
      t.id,
    );
    const waiting = await first<any>(env, `SELECT COUNT(*) AS n FROM sh_orders WHERE tenant_id=? AND status='new'`, t.id);
    const low = await all<any>(env, `SELECT name, stock FROM sh_products WHERE tenant_id=? AND active=1 AND stock<=3 ORDER BY stock`, t.id);
    if (!Number(today?.n) && !Number(waiting?.n) && !low.length) continue;

    const lines = [
      `☀️ صباح الخير — ${t.name}`,
      `أوردرات النهاردة: ${Number(today?.n) || 0}${Number(today?.total) ? ` بقيمة ${egp(Number(today.total))}` : ''}`,
      Number(waiting?.n) ? `مستني تأكيد: ${waiting.n}` : '',
      low.length ? `مخزون قليل: ${low.map((p: any) => `${p.name} (${p.stock})`).join('، ')}` : '',
      `https://egytronic-os.pages.dev/owner/${t.slug}`,
    ].filter(Boolean);
    const text = lines.join('\n');

    const set = await first<any>(env, `SELECT telegram_chat FROM sh_settings WHERE tenant_id=?`, t.id);
    const told = await telegram(env, String(set?.telegram_chat || ''), text);
    const pushed = await pushTenant(env, t.id, {
      title: `ملخص النهاردة — ${t.name}`,
      body: `${Number(today?.n) || 0} أوردر · ${Number(waiting?.n) || 0} مستني تأكيد${low.length ? ` · ${low.length} مخزون قليل` : ''}`,
      url: `/owner/${t.slug}`,
      tag: `digest-${day}`,
    });
    sent.push({ tenant: t.slug, telegram: told.ok, push: pushed.sent, text });
  }

  const pending = await first<any>(env, `SELECT COUNT(*) AS n FROM os_approvals WHERE status='pending'`);
  if (Number(pending?.n)) {
    await telegram(env, '', `🟠 مستني موافقتك: ${pending.n}\nhttps://egytronic-os.pages.dev/work`);
  }

  if (!force) await run(env, `INSERT OR REPLACE INTO os_settings (key, value, updated_at) VALUES ('shop_digest', ?, datetime('now'))`, day);
  return { day, sent };
}
