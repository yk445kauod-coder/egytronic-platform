import { useEffect, useState } from "react";
import { api } from "../api";
import { useI18n } from "../i18n";
import { Badge, Empty, Loading, StatusBadge, timeAgo, useToast } from "../components/ui";

export default function Triggers({ ctx }: { ctx: any }) {
  const { t, locale } = useI18n();
  const { push } = useToast();
  const [items, setItems] = useState<any[] | null>(null);
  const [busy, setBusy] = useState("");

  const load = () => api.triggers().then((r) => setItems(r.triggers)).catch((e) => { push(e.message, true); setItems([]); });
  useEffect(() => { load(); }, []);

  const toggle = async (tr: any) => {
    setBusy(tr.slug);
    try { await api.patchTrigger(tr.slug, { enabled: !tr.enabled }); load(); }
    catch (e) { push((e as Error).message, true); }
    finally { setBusy(""); }
  };

  const run = async (tr: any) => {
    setBusy(tr.slug);
    try {
      const res = await api.runTrigger(tr.slug);
      push(res.dispatch?.ok ? (locale === "ar" ? "أُرسلت للتنفيذ" : "Dispatched") : (locale === "ar" ? "أُنشئت جلسة في الطابور" : "Session queued"));
      load(); ctx.refresh?.();
    } catch (e) { push((e as Error).message, true); }
    finally { setBusy(""); }
  };

  if (!items) return <Loading />;

  return (
    <>
      <div className="hero" style={{ paddingTop: 0 }}>
        <div className="kicker">TRIGGERS — CRON + WEBHOOK + EVENT</div>
        <h1 style={{ fontSize: 28 }}>{locale === "ar" ? <>الشركة تعمل <span className="orange">بدون أن تُطلَب</span>.</> : <>The company works <span className="orange">without being asked</span>.</>}</h1>
        <p>{locale === "ar" ? "مشغّلات مجدولة (Cloudflare Cron) وأحداث (webhook) تفتح جلسات وتوزّع مهام تلقائياً." : "Scheduled triggers (Cloudflare Cron) and inbound events (webhook) open sessions and assign tasks automatically."}</p>
      </div>

      {items.length === 0 ? <Empty /> : (
        <div className="panel">
          <div className="scroll-x">
            <table>
              <thead><tr><th>slug</th><th>{t("title")}</th><th>type</th><th>cron / event</th><th>{t("agent")}</th><th>runs</th><th>{t("status")}</th><th /></tr></thead>
              <tbody>
                {items.map((tr) => (
                  <tr key={tr.id}>
                    <td className="mono tiny orange">{tr.slug}</td>
                    <td>{tr.name}</td>
                    <td><span className="chip">{tr.type}</span></td>
                    <td className="mono tiny">{tr.cron || tr.event_key || "—"}</td>
                    <td className="small">{locale === "ar" ? tr.agent_name_ar : tr.agent_name_en || "—"}</td>
                    <td className="mono tiny dim">{tr.runs}</td>
                    <td>{tr.enabled ? <Badge tone="ok">{t("active")}</Badge> : <Badge>{t("draft")}</Badge>}</td>
                    <td>
                      <div className="btn-row" style={{ flexWrap: "nowrap" }}>
                        <button className="btn sm" disabled={busy === tr.slug} onClick={() => run(tr)}>{t("run")}</button>
                        <button className="btn sm ghost" disabled={busy === tr.slug} onClick={() => toggle(tr)}>{tr.enabled ? "⏸" : "▶"}</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="panel mt" style={{ padding: 14 }}>
        <div className="mono tiny dim mb-s">CRON</div>
        <div className="flow">
          <span className="step">Cloudflare Cron (every 15m)</span><span className="arrow">→</span>
          <span className="step hot">POST /api/cron/tick</span><span className="arrow">→</span>
          <span className="step">create task + session</span><span className="arrow">→</span>
          <span className="step">repository_dispatch</span><span className="arrow">→</span>
          <span className="step">GitHub Actions</span><span className="arrow">→</span>
          <span className="step">POST /api/callback</span><span className="arrow">→</span>
          <span className="step">D1</span>
        </div>
        <div className="mono tiny dim mt">last fire: {items.map((x) => x.last_fired_at).filter(Boolean).sort().slice(-1)[0] ? timeAgo(items.map((x) => x.last_fired_at).filter(Boolean).sort().slice(-1)[0]) : "—"}</div>
      </div>
    </>
  );
}
