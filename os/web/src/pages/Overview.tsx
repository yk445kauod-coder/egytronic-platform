import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { useI18n } from "../i18n";
import { Empty, Loading, Panel, Stat, StatusBadge, timeAgo } from "../components/ui";

const DEPT_LABEL: Record<string, string> = {
  leadership: "القيادة", product: "المنتج", engineering: "الهندسة", operations: "التشغيل",
  design: "التصميم", marketing: "التسويق", sales: "المبيعات", support: "الدعم",
  finance: "المالية", data: "البيانات", people: "الموارد", quality: "الجودة", general: "عام",
};

const FLOW = ["intake", "triage", "outcome", "tasks", "sessions", "verify", "approve", "deliver", "audit", "learn"];

export default function Overview({ ctx }: { ctx: any }) {
  const { t, locale } = useI18n();
  const [agents, setAgents] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const state = ctx.state;

  useEffect(() => {
    api.agents().then((r) => setAgents(r.agents)).catch(() => {}).finally(() => setLoading(false));
  }, []);

  if (!state) return <Loading />;
  const c = state.counts || {};
  const byDept = agents.reduce<Record<string, any[]>>((acc, a) => {
    (acc[a.department] = acc[a.department] || []).push(a);
    return acc;
  }, {});

  return (
    <>
      <div className="hero">
        <div className="kicker">{t("overviewKicker")} — {locale === "ar" ? "القاهرة" : "Cairo"}</div>
        <h1>
          {locale === "ar" ? (
            <>شركة واحدة، <span className="orange">فريق وكلاء</span>، وذاكرة واحدة.</>
          ) : (
            <>One company, an <span className="orange">agent team</span>, one memory.</>
          )}
        </h1>
        <p>{t("overviewLead")}</p>
        <div className="flow" style={{ marginTop: 16 }}>
          {FLOW.map((step, i) => (
            <span key={step} className="flex center gap-s">
              <span className={`step ${i < 4 ? "hot" : ""}`}>{step}</span>
              {i < FLOW.length - 1 && <span className="arrow">→</span>}
            </span>
          ))}
        </div>
      </div>

      <div className="grid g5">
        <Stat label={t("agents")} value={c.agents ?? 0} foot={`${Object.keys(byDept).length} ${t("depart")}`} accent />
        <Stat label={t("openTasks")} value={c.tasks_open ?? 0} foot={`${c.tasks_done ?? 0} ${t("done")}`} />
        <Stat label={t("liveSessions")} value={c.sessions_live ?? 0} foot={`${c.sessions_total ?? 0} ${t("sessions")}`} />
        <Stat label={t("approvals")} value={c.approvals_pending ?? 0} foot={t("pending")} />
        <Stat label={t("catalogStat")} value={c.templates ?? 0} foot={`${c.products ?? 0} ${t("products")}`} />
      </div>

      <div className="section-title"><h2>{t("orgMap")}</h2><span className="idx">01</span><span className="rule" /></div>
      {loading ? (
        <Loading />
      ) : (
        <div className="orgmap">
          {Object.entries(byDept).map(([dept, people]) => (
            <div className="dept" key={dept}>
              <h4>{DEPT_LABEL[dept] || dept}</h4>
              <div className="people">
                {people.map((a) => (
                  <Link className="person" key={a.id} to={`/agents/${a.slug}`}>
                    <span className="mini">{(a.name_en || "?").slice(0, 2).toUpperCase()}</span>
                    <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {locale === "ar" ? a.name_ar : a.name_en}
                    </span>
                    {a.open_tasks > 0 && <span className="mono tiny dim" style={{ marginInlineStart: "auto" }}>{a.open_tasks}</span>}
                  </Link>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="section-title"><h2>{t("recentActivity")}</h2><span className="idx">02</span><span className="rule" /></div>
      <div className="grid g2">
        <Panel title={t("liveSessions")} right={<Link className="btn ghost sm" to="/sessions">{t("open")}</Link>} padded={false}>
          {state.sessions?.length ? (
            <div className="list">
              {state.sessions.map((s: any) => (
                <div className="list-row" key={s.id}>
                  <StatusBadge status={s.status} />
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {locale === "ar" ? s.name_ar : s.name_en || s.agent_slug || "—"}
                    </div>
                    <div className="mono tiny dim">{s.task || s.trigger || s.model || "—"}</div>
                  </div>
                  <span className="mono tiny dim">{timeAgo(s.created_at)}</span>
                </div>
              ))}
            </div>
          ) : <Empty />}
        </Panel>

        <Panel title={t("recentActivity")} right={<Link className="btn ghost sm" to="/audit">{t("open")}</Link>} padded={false}>
          {state.recent_audit?.length ? (
            <div className="list">
              {state.recent_audit.map((e: any) => (
                <div className="list-row" key={e.id}>
                  <span className="mono tiny orange">{e.action}</span>
                  <span className="tiny muted" style={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {e.resource_type} {e.resource_id ? `· ${String(e.resource_id).slice(0, 18)}` : ""}
                  </span>
                  <span className="mono tiny dim">{timeAgo(e.created_at)}</span>
                </div>
              ))}
            </div>
          ) : <Empty />}
        </Panel>
      </div>

      <div className="grid g2 mt">
        <Panel title={t("approvals")} right={<Link className="btn ghost sm" to="/approvals">{t("open")}</Link>} padded={false}>
          {state.approvals?.length ? (
            <div className="list">
              {state.approvals.map((a: any) => (
                <div className="list-row" key={a.id}>
                  <span className={`badge ${a.risk === "high" ? "err" : a.risk === "medium" ? "warn" : ""}`}>{a.risk}</span>
                  <span style={{ flex: 1 }}>{a.title}</span>
                  <span className="mono tiny dim">{timeAgo(a.created_at)}</span>
                </div>
              ))}
            </div>
          ) : <Empty />}
        </Panel>

        <Panel title={t("modelChain")}>
          <div className="chips">
            {(state.model_chain || []).map((m: string, i: number) => (
              <span className="chip" key={m}><span className="orange mono">{i + 1}</span> {m}</span>
            ))}
          </div>
          <div className="kv mt">
            <dt>{t("repo")}</dt><dd className="mono small">{state.repo || "—"}</dd>
            <dt>{t("db")}</dt><dd className="mono small">D1 · egytronic-contact · os_*</dd>
            <dt>{t("operatingModel")}</dt><dd className="small muted">intake → triage → outcome → tasks → sessions → verify → approve → deliver → audit → learn</dd>
          </div>
        </Panel>
      </div>
    </>
  );
}
