import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { api } from "../api";
import { useI18n } from "../i18n";
import { Avatar, DEPT_AR, Empty, Loading, Meter, PageHead, Panel, Stat, StatusBadge, timeAgo } from "../components/ui";
import { AgentOrb } from "../components/agent";

const FLOW = ["intake", "triage", "outcome", "tasks", "sessions", "verify", "approve", "deliver", "audit", "learn"];

export default function Overview({ ctx }: { ctx: any }) {
  const { t, locale } = useI18n();
  const [agents, setAgents] = useState<any[]>([]);
  const [tasks, setTasks] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const state = ctx.state;

  useEffect(() => {
    Promise.all([api.agents().catch(() => ({ agents: [] })), api.tasks().catch(() => ({ tasks: [] }))])
      .then(([a, k]) => {
        setAgents(a.agents || []);
        setTasks(k.tasks || []);
      })
      .finally(() => setLoading(false));
  }, []);

  if (!state) return <Loading />;

  const c = state.counts || {};
  const dept = locale === "ar" ? DEPT_AR : null;
  const open = tasks.filter((k) => k.status !== "done").slice(0, 7);
  const byStatus: Record<string, number> = {};
  (state.tasks_by_status || []).forEach((r: any) => (byStatus[r.status] = r.n));
  const load = Math.min(100, Math.round(((c.tasks_done || 0) / Math.max(1, (c.tasks_done || 0) + (c.tasks_open || 0))) * 100));
  const activity = (state.sessions || []).slice(0, 5);
  const audit = (state.recent_audit || []).slice(0, 7);
  const top = [...agents].sort((a, b) => (b.open_tasks || 0) - (a.open_tasks || 0)).slice(0, 6);

  return (
    <>
      <PageHead
        kicker={`${t("overviewKicker")} · ${locale === "ar" ? "القاهرة" : "Cairo"}`}
        title={locale === "ar" ? <>غرفة عمليات <span className="orange">Egytronic</span></> : <>Egytronic <span className="orange">operations room</span></>}
        lead={t("overviewLead")}
        actions={
          <>
            <Link className="btn" to="/chat">{t("chat")}</Link>
            <Link className="btn primary" to="/tasks">{locale === "ar" ? "مهمة جديدة" : "New task"}</Link>
          </>
        }
      />

      {agents.length > 0 && (
        <div className="team-strip">
          {agents.map((a) => (
            <Link
              key={a.id}
              to={`/agents/${a.slug}`}
              className={`teammate ${a.open_tasks ? "busy" : ""}`}
              title={`${a.name_ar} · ${DEPT_AR[a.department] || a.department}`}
            >
              <AgentOrb slug={a.slug} name={a.name_ar} size={36} state={a.open_tasks ? "thinking" : "idle"} />
              <span className="tm-name">{a.name_ar}</span>
              {a.open_tasks ? <span className="tm-load">{a.open_tasks}</span> : null}
            </Link>
          ))}
        </div>
      )}

      <div className="grid g5 stagger" style={{ marginBottom: 14 }}>
        <Stat label={locale === "ar" ? "وكلاء نشطون" : "Active agents"} value={c.agents || 0} note={`${agents.length} ${locale === "ar" ? "إجمالي" : "total"}`} accent />
        <Stat label={locale === "ar" ? "مهام مفتوحة" : "Open tasks"} value={c.tasks_open || 0} note={`${c.tasks_done || 0} ${locale === "ar" ? "منجزة" : "done"}`} />
        <Stat label={locale === "ar" ? "جلسات حيّة" : "Live sessions"} value={c.sessions_live || 0} note={`${c.sessions_total || 0} ${locale === "ar" ? "إجمالي" : "total"}`} />
        <Stat label={locale === "ar" ? "موافقات معلّقة" : "Pending approvals"} value={c.approvals_pending || 0} tone={c.approvals_pending ? "warn" : undefined} />
        <Stat label={locale === "ar" ? "قوالب جاهزة" : "Templates"} value={c.templates || 0} note={`${c.products || 0} ${locale === "ar" ? "منتج" : "products"}`} />
      </div>

      <Panel
        title={locale === "ar" ? "نموذج التشغيل" : "Operating model"}
        right={<span className="mono tiny dim">{Math.round(load)}% {locale === "ar" ? "إنجاز" : "throughput"}</span>}
        className="mb"
      >
        <div className="flow">
          {FLOW.map((step, i) => {
            const map: Record<string, string> = { tasks: "todo", sessions: "in_progress", verify: "review", approve: "pending" };
            const n = byStatus[map[step]] || 0;
            return (
              <span key={step} className={`step ${n ? "hot" : ""}`}>
                <b>{String(i + 1).padStart(2, "0")}</b> {t(step)}
              </span>
            );
          })}
        </div>
        <div className="mt" style={{ display: "grid", gap: 6 }}>
          <Meter value={load} />
          <div className="flex between mono tiny dim">
            <span>{c.tasks_done || 0} done</span>
            <span>{c.tasks_open || 0} open</span>
          </div>
        </div>
      </Panel>

      <div className="grid g-split" style={{ marginBottom: 14 }}>
        <Panel
          title={locale === "ar" ? "المهام الجارية" : "In-flight tasks"}
          padded={false}
          right={<Link className="btn ghost sm" to="/tasks">{locale === "ar" ? "الكل" : "All"}</Link>}
        >
          {loading ? <Loading /> : open.length === 0 ? <Empty /> : (
            <div className="scroll-x">
              <table>
                <thead>
                  <tr>
                    <th>{locale === "ar" ? "المهمة" : "Task"}</th>
                    <th>{locale === "ar" ? "القسم" : "Dept"}</th>
                    <th>{locale === "ar" ? "الوكيل" : "Agent"}</th>
                    <th>{t("status")}</th>
                    <th>{locale === "ar" ? "عمرها" : "Age"}</th>
                  </tr>
                </thead>
                <tbody>
                  {open.map((k, i) => (
                    <motion.tr key={k.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: i * 0.03 }}>
                      <td style={{ maxWidth: 320 }}>
                        <div style={{ fontWeight: 550 }}>{k.title}</div>
                        <div className="mono tiny dim">{k.id}</div>
                      </td>
                      <td><span className="dept">{dept?.[k.department] || k.department || "—"}</span></td>
                      <td className="dim">{locale === "ar" ? k.agent_name_ar : k.agent_name_en || "—"}</td>
                      <td><StatusBadge status={k.status} /></td>
                      <td className="mono tiny dim">{timeAgo(k.created_at)}</td>
                    </motion.tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        <Panel
          title={locale === "ar" ? "الفريق" : "The team"}
          padded={false}
          right={<Link className="btn ghost sm" to="/agents">{agents.length}</Link>}
        >
          <div className="list">
            {top.map((a) => (
              <Link className="list-row" key={a.id} to={`/agents/${a.slug}`}>
                <Avatar label={a.name_en} />
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 12.5, fontWeight: 550 }}>{locale === "ar" ? a.name_ar : a.name_en}</div>
                  <div className="dept">{dept?.[a.department] || a.department}</div>
                </div>
                <div style={{ marginInlineStart: "auto" }} className="flex center gap-s">
                  {a.open_tasks ? <span className="chip orange">{a.open_tasks}</span> : null}
                  <StatusBadge status={a.status} />
                </div>
              </Link>
            ))}
            {top.length === 0 && <Empty />}
          </div>
        </Panel>
      </div>

      <div className="grid g3">
        <Panel title={locale === "ar" ? "آخر الجلسات" : "Recent sessions"} padded={false}>
          <div className="list">
            {activity.map((s: any) => (
              <div className="list-row" key={s.id}>
                <Avatar label={s.name_en || "MK"} accent={s.status === "running"} />
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 12.5, fontWeight: 550, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {s.task || s.trigger || s.id}
                  </div>
                  <div className="mono tiny dim">{s.model || "—"} · {timeAgo(s.created_at)}</div>
                </div>
                <div style={{ marginInlineStart: "auto" }}><StatusBadge status={s.status} /></div>
              </div>
            ))}
            {activity.length === 0 && <Empty />}
          </div>
        </Panel>

        <Panel title={locale === "ar" ? "التدقيق" : "Audit"} padded={false} right={<Link className="btn ghost sm" to="/audit">{locale === "ar" ? "الكل" : "All"}</Link>}>
          <div className="list">
            {audit.map((a: any) => (
              <div className="list-row" key={a.id}>
                <span className="dot up" style={{ marginTop: 2 }} />
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 12.5 }}>{a.action}</div>
                  <div className="mono tiny dim">{a.actor} · {a.resource_type} · {timeAgo(a.created_at)}</div>
                </div>
              </div>
            ))}
            {audit.length === 0 && <Empty />}
          </div>
        </Panel>

        <Panel title={locale === "ar" ? "سلسلة الموديلات" : "Model chain"}>
          <div className="chips" style={{ marginBottom: 10 }}>
            {(state.model_chain || ["workers-ai", "openrouter", "gemini", "pollinations"]).map((m: string, i: number) => (
              <span key={m} className={`chip ${i === 0 ? "orange" : ""}`}>{i + 1}. {m}</span>
            ))}
          </div>
          <div className="kv">
            <span className="k">repo</span>
            <span className="v mono tiny">{state.repo || "—"}</span>
            <span className="k">db</span>
            <span className="v mono tiny">D1 · up</span>
            <span className="k">cron</span>
            <span className="v mono tiny">enabled</span>
          </div>
          <div className="mt" style={{ display: "grid", gap: 7 }}>
            {(state.model_chain || ["workers-ai", "openrouter", "gemini", "pollinations"]).map((m: string, i: number) => (
              <div key={m} className="flex center gap-s">
                <span className={`dot ${i === 0 ? "up" : "wait"}`} />
                <span className="mono tiny" style={{ color: i === 0 ? "#e8e8e8" : "var(--fg-dim)" }}>{m}</span>
                <span className="spacer" />
                <span className="mono tiny dim">{i === 0 ? "primary" : `fallback ${i}`}</span>
              </div>
            ))}
          </div>
        </Panel>
      </div>
    </>
  );
}
