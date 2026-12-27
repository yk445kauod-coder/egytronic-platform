import { useEffect, useState } from "react";
import { api } from "../api";
import { useI18n } from "../i18n";
import { Badge, Empty, Icon, Loading, Panel, Stat, StatusBadge, timeAgo } from "../components/ui";

const AR = {
  kicker: "الموقع والتحليلات",
  title: "كل ما يخص الموقع",
  accent: "في شاشة واحدة.",
  lead: "نفس قاعدة البيانات التي تشغّل الموقع: الزيارات، الاستفسارات، العملاء، الفواتير، ونتائج Google Search Console — بدون تسجيل دخول ثانٍ.",
  visits7: "زيارات ٧ أيام",
  visitors7: "زوار فريدون",
  visits30: "زيارات ٣٠ يوم",
  inquiriesNew: "استفسارات جديدة",
  subscribers: "مشتركو النشرة",
  clients: "عملاء نشطون",
  projects: "مشاريع مفتوحة",
  invoiced: "مستحق (جنيه)",
  collected: "محصّل (جنيه)",
  traffic: "حركة آخر ١٤ يوم",
  pages: "أكثر الصفحات زيارة",
  refs: "مصادر الزيارة",
  gsc: "Search Console",
  queries: "أهم كلمات البحث",
  inbox: "آخر الاستفسارات",
  openSite: "فتح الموقع",
  openAdmin: "لوحة التحكم",
  up: "الموقع شغّال",
  down: "الموقع لا يستجيب",
  none: "لا بيانات بعد",
  clicks: "نقرات",
  impressions: "ظهور",
  name: "الاسم",
  pkg: "الباقة",
  msg: "الرسالة",
  when: "التاريخ",
};

const EN = {
  kicker: "SITE & ANALYTICS",
  title: "Everything about the site,",
  accent: "one screen.",
  lead: "The same database that powers the site: traffic, inquiries, clients, invoices and Google Search Console — no second login.",
  visits7: "Visits (7d)",
  visitors7: "Unique visitors",
  visits30: "Visits (30d)",
  inquiriesNew: "New inquiries",
  subscribers: "Subscribers",
  clients: "Active clients",
  projects: "Open projects",
  invoiced: "Outstanding (EGP)",
  collected: "Collected (EGP)",
  traffic: "Last 14 days",
  pages: "Top pages",
  refs: "Referrers",
  gsc: "Search Console",
  queries: "Top queries",
  inbox: "Latest inquiries",
  openSite: "Open site",
  openAdmin: "Control panel",
  up: "Site is up",
  down: "Site is not responding",
  none: "No data yet",
  clicks: "clicks",
  impressions: "impressions",
  name: "Name",
  pkg: "Package",
  msg: "Message",
  when: "When",
};

export default function Site() {
  const { locale } = useI18n();
  const s = locale === "ar" ? AR : EN;
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.site().then(setData).catch(() => {}).finally(() => setLoading(false));
  }, []);

  if (loading) return <Loading />;
  if (!data) return <Empty>{s.none}</Empty>;

  const k = data.kpi || {};
  const max = Math.max(1, ...(data.series || []).map((d: any) => d.hits));
  const gscClicks = (data.gsc?.days || []).reduce((n: number, d: any) => n + (d.clicks || 0), 0);
  const gscImpr = (data.gsc?.days || []).reduce((n: number, d: any) => n + (d.impressions || 0), 0);

  return (
    <>
      <div className="hero" style={{ paddingTop: 0 }}>
        <div className="kicker">{s.kicker}</div>
        <h1>{s.title} <span className="orange">{s.accent}</span></h1>
        <p>{s.lead}</p>
        <div className="flex gap-s wrap" style={{ marginTop: 14 }}>
          <Badge tone={data.site?.ok ? "ok" : "err"}>{data.site?.ok ? s.up : s.down}</Badge>
          <a className="btn ghost sm" href={data.site?.url} target="_blank" rel="noreferrer"><Icon name="external" /> {s.openSite}</a>
          <a className="btn ghost sm" href={data.site?.admin_url} target="_blank" rel="noreferrer"><Icon name="key" /> {s.openAdmin}</a>
        </div>
      </div>

      <div className="grid g4" style={{ marginBottom: 14 }}>
        <Stat label={s.visits7} value={k.visits7} note={`${s.visits30} · ${k.visits30}`} />
        <Stat label={s.visitors7} value={k.visitors7} />
        <Stat label={s.inquiriesNew} value={k.inquiries_new} tone={k.inquiries_new ? "warn" : undefined} />
        <Stat label={s.subscribers} value={k.subscribers} />
      </div>
      <div className="grid g4" style={{ marginBottom: 18 }}>
        <Stat label={s.clients} value={k.clients_active} />
        <Stat label={s.projects} value={k.projects_open} />
        <Stat label={s.invoiced} value={k.invoiced} />
        <Stat label={s.collected} value={k.collected} />
      </div>

      <div className="grid g2" style={{ marginBottom: 18 }}>
        <Panel title={s.traffic}>
          <div className="bars" style={{ display: "flex", alignItems: "flex-end", gap: 4, height: 150 }}>
            {(data.series || []).map((d: any) => (
              <div key={d.day} title={`${d.day} · ${d.hits}`} style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "flex-end", height: "100%" }}>
                <div style={{ height: `${Math.max(2, (d.hits / max) * 100)}%`, background: d.hits ? "var(--orange)" : "#1c1c20", borderRadius: 1 }} />
              </div>
            ))}
          </div>
          <div className="flex between mono tiny dim" style={{ marginTop: 8 }}>
            <span>{data.series?.[0]?.day}</span>
            <span>{data.series?.[data.series.length - 1]?.day}</span>
          </div>
        </Panel>

        <Panel title={s.gsc} right={<span className="mono tiny dim">{gscClicks} {s.clicks} · {gscImpr} {s.impressions}</span>}>
          {(data.gsc?.queries || []).length === 0 ? (
            <Empty>{s.none}</Empty>
          ) : (
            <table>
              <thead><tr><th>{s.queries}</th><th>{s.clicks}</th><th>{s.impressions}</th></tr></thead>
              <tbody>
                {data.gsc.queries.map((q: any) => (
                  <tr key={q.query}><td>{q.query}</td><td className="mono">{q.clicks}</td><td className="mono dim">{q.impressions}</td></tr>
                ))}
              </tbody>
            </table>
          )}
        </Panel>
      </div>

      <div className="grid g2" style={{ marginBottom: 18 }}>
        <Panel title={s.pages}>
          {(data.pages || []).length === 0 ? <Empty>{s.none}</Empty> : (
            <table>
              <thead><tr><th>path</th><th>{s.visits30}</th></tr></thead>
              <tbody>{data.pages.map((p: any) => <tr key={p.path}><td className="mono">{p.path || "/"}</td><td className="mono">{p.hits}</td></tr>)}</tbody>
            </table>
          )}
        </Panel>
        <Panel title={s.refs}>
          {(data.referrers || []).length === 0 ? <Empty>{s.none}</Empty> : (
            <table>
              <thead><tr><th>source</th><th>{s.visits30}</th></tr></thead>
              <tbody>{data.referrers.map((r: any) => <tr key={r.ref}><td className="mono">{r.ref}</td><td className="mono">{r.hits}</td></tr>)}</tbody>
            </table>
          )}
        </Panel>
      </div>

      <Panel title={s.inbox} right={<a className="btn ghost sm" href={data.site?.admin_url} target="_blank" rel="noreferrer">{s.openAdmin} <Icon name="external" /></a>}>
        {(data.inquiries || []).length === 0 ? <Empty>{s.none}</Empty> : (
          <div className="scroll-x">
            <table>
              <thead><tr><th>{s.when}</th><th>{s.name}</th><th>{s.pkg}</th><th>{s.msg}</th><th>status</th></tr></thead>
              <tbody>
                {data.inquiries.map((q: any) => (
                  <tr key={q.id}>
                    <td className="mono dim tiny">{timeAgo(q.created_at)}</td>
                    <td>{q.name}<div className="mono tiny dim">{q.email}</div></td>
                    <td className="mono tiny">{q.package || "—"}</td>
                    <td style={{ maxWidth: 420 }}>{q.message}</td>
                    <td><StatusBadge status={q.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </>
  );
}
