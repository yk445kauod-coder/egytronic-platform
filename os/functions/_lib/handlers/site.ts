import { json } from '../http';
import { all, first } from '../db';
import type { Ctx } from './system';

const SITE = 'https://egytronic.pages.dev';

async function probe(url: string): Promise<number> {
  try {
    const res = await fetch(url, { method: 'HEAD', redirect: 'follow', signal: AbortSignal.timeout(8000) });
    return res.status;
  } catch {
    return 0;
  }
}

const num = async (env: Ctx['env'], sql: string) => Number((await first<{ n: number }>(env, sql))?.n ?? 0);

function fill(rows: { day: string; hits: number; visitors: number }[], days: number) {
  const byDay = new Map(rows.map((r) => [r.day, r]));
  const out: { day: string; hits: number; visitors: number }[] = [];
  for (let i = days - 1; i >= 0; i -= 1) {
    const d = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
    out.push(byDay.get(d) ?? { day: d, hits: 0, visitors: 0 });
  }
  return out;
}

export async function site({ env }: Ctx) {
  const [status, visits7, visitors7, visits30, newInquiries, subscribers, clientsActive, projectsOpen, invoiced, collected, daily, pages, referrers, gscDays, gscTop, inquiries] =
    await Promise.all([
      probe(SITE),
      num(env, `SELECT COUNT(*) AS n FROM hits WHERE COALESCE(bot,0)=0 AND created_at >= date('now','-7 day')`),
      num(env, `SELECT COUNT(DISTINCT visitor_id) AS n FROM hits WHERE COALESCE(bot,0)=0 AND created_at >= date('now','-7 day')`),
      num(env, `SELECT COUNT(*) AS n FROM hits WHERE COALESCE(bot,0)=0 AND created_at >= date('now','-30 day')`),
      num(env, `SELECT COUNT(*) AS n FROM inquiries WHERE status='new'`),
      num(env, `SELECT COUNT(*) AS n FROM subscribers`),
      num(env, `SELECT COUNT(*) AS n FROM clients WHERE status='active'`),
      num(env, `SELECT COUNT(*) AS n FROM projects WHERE status <> 'shipped'`),
      num(env, `SELECT COALESCE(SUM(total),0) AS n FROM invoices WHERE status IN ('sent','partial','draft')`),
      num(env, `SELECT COALESCE(SUM(amount),0) AS n FROM payments`),
      all<{ day: string; hits: number; visitors: number }>(
        env,
        `SELECT substr(created_at,1,10) AS day, COUNT(*) AS hits, COUNT(DISTINCT visitor_id) AS visitors
           FROM hits WHERE COALESCE(bot,0)=0 AND created_at >= date('now','-13 day')
          GROUP BY day ORDER BY day`
      ),
      all<{ path: string; hits: number }>(
        env,
        `SELECT path, COUNT(*) AS hits FROM hits
          WHERE COALESCE(bot,0)=0 AND created_at >= date('now','-30 day')
          GROUP BY path ORDER BY hits DESC LIMIT 8`
      ),
      all<{ ref: string; hits: number }>(
        env,
        `SELECT COALESCE(NULLIF(referrer,''),'direct') AS ref, COUNT(*) AS hits FROM hits
          WHERE COALESCE(bot,0)=0 AND created_at >= date('now','-30 day')
          GROUP BY ref ORDER BY hits DESC LIMIT 6`
      ),
      all<{ day: string; clicks: number; impressions: number; position: number }>(
        env,
        `SELECT day, clicks, impressions, position FROM gsc_daily ORDER BY day DESC LIMIT 28`
      ),
      all<{ query: string; clicks: number; impressions: number }>(
        env,
        `SELECT query, SUM(clicks) AS clicks, SUM(impressions) AS impressions FROM gsc_queries
          WHERE day >= date('now','-28 day') GROUP BY query ORDER BY clicks DESC, impressions DESC LIMIT 10`
      ),
      all<Record<string, unknown>>(
        env,
        `SELECT id, created_at, name, email, phone, package, message, status, value
           FROM inquiries ORDER BY id DESC LIMIT 12`
      ),
    ]);

  return json({
    site: { url: SITE, admin_url: `${SITE}/admin`, status, ok: status >= 200 && status < 400 },
    kpi: {
      visits7,
      visitors7,
      visits30,
      inquiries_new: newInquiries,
      subscribers,
      clients_active: clientsActive,
      projects_open: projectsOpen,
      invoiced,
      collected,
    },
    series: fill(daily, 14),
    pages,
    referrers,
    gsc: { days: gscDays.reverse(), queries: gscTop },
    inquiries,
  });
}
