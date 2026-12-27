import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../api";
import { useI18n } from "../i18n";
import { Badge, Empty, Field, Loading, Modal, Panel, StatusBadge, timeAgo, useToast } from "../components/ui";

export default function Agents({ ctx }: { ctx: any }) {
  const { slug } = useParams();
  return slug ? <AgentDetail slug={slug} ctx={ctx} /> : <AgentGrid />;
}

function AgentGrid() {
  const { t, locale } = useI18n();
  const [agents, setAgents] = useState<any[] | null>(null);

  useEffect(() => {
    api.agents().then((r) => setAgents(r.agents)).catch(() => setAgents([]));
  }, []);

  if (!agents) return <Loading />;

  const depts = Array.from(new Set(agents.map((a) => a.department)));

  return (
    <>
      <div className="hero" style={{ paddingTop: 0 }}>
        <div className="kicker">TEAM — {agents.length} AGENTS</div>
        <h1 style={{ fontSize: 28 }}>{locale === "ar" ? <>فريق <span className="orange">وكلاء</span> لكل قسم.</> : <>An <span className="orange">agent team</span> per department.</>}</h1>
        <p>{t("permissionsHint")}</p>
      </div>

      {depts.map((dept) => (
        <div key={dept}>
          <div className="section-title"><h2>{dept}</h2><span className="rule" /></div>
          <div className="grid g4">
            {agents.filter((a) => a.department === dept).map((a) => (
              <Link key={a.id} className="panel agent-card" to={`/agents/${a.slug}`}>
                <div className="flex center gap">
                  <span className="avatar">{(a.name_en || "?").slice(0, 2).toUpperCase()}</span>
                  <div style={{ minWidth: 0 }}>
                    <div className="name">{locale === "ar" ? a.name_ar : a.name_en}</div>
                    <div className="mono tiny dim">{a.slug}</div>
                  </div>
                  <div style={{ marginInlineStart: "auto" }}>
                    <StatusBadge status={a.status} />
                  </div>
                </div>
                <div className="role">{a.role}</div>
                <div className="chips">
                  <span className="chip">{a.provider}</span>
                  <span className="chip">{a.model}</span>
                  {a.open_tasks > 0 && <span className="chip orange">{a.open_tasks} {t("openTasks")}</span>}
                </div>
              </Link>
            ))}
          </div>
        </div>
      ))}
    </>
  );
}

function AgentDetail({ slug, ctx }: { slug: string; ctx: any }) {
  const { t, locale } = useI18n();
  const navigate = useNavigate();
  const { push } = useToast();
  const [data, setData] = useState<any>(null);
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<any>({});

  const load = () => api.agent(slug).then((r) => { setData(r); setForm({ provider: r.agent.provider, model: r.agent.model, prompt: r.agent.prompt }); }).catch((e) => push(e.message, true));

  useEffect(() => { load(); /* eslint-disable-next-line */ }, [slug]);

  if (!data) return <Loading />;
  const a = data.agent;

  const save = async () => {
    try {
      await api.updateAgent(a.slug, form);
      push(locale === "ar" ? "تم حفظ الوكيل" : "Agent saved");
      setEditing(false);
      load();
    } catch (e) { push((e as Error).message, true); }
  };

  return (
    <>
      <button className="btn ghost sm mb" onClick={() => navigate("/agents")}>← {t("agents")}</button>
      <div className="panel" style={{ padding: 20 }}>
        <div className="flex center gap wrap">
          <span className="avatar" style={{ width: 48, height: 48, fontSize: 15 }}>{(a.name_en || "?").slice(0, 2).toUpperCase()}</span>
          <div>
            <div style={{ fontFamily: "var(--display)", fontSize: 22, fontWeight: 700 }}>{locale === "ar" ? a.name_ar : a.name_en}</div>
            <div className="mono tiny dim">{a.slug} · {a.department} · {t("reportsTo")}: {a.reports_to || t("owner")}</div>
          </div>
          <div style={{ marginInlineStart: "auto" }} className="btn-row">
            <StatusBadge status={a.status} />
            <button className="btn sm" onClick={() => setEditing(true)}>{t("save")} / {t("details")}</button>
          </div>
        </div>
        <p className="muted mt-s">{a.role}</p>
        <div className="chips mt-s">
          <span className="chip orange">{a.provider} / {a.model}</span>
          {a.is_builtin ? <span className="chip">builtin</span> : null}
        </div>
      </div>

      <div className="grid g2 mt">
        <Panel title={t("prompt")}>
          <div className="small" style={{ whiteSpace: "pre-wrap", lineHeight: 1.8 }}>{a.prompt}</div>
        </Panel>
        <div className="grid" style={{ gap: 12 }}>
          <Panel title={t("tools")}>
            <div className="chips">{a.tools.map((x: string) => <span className="chip" key={x}>{x}</span>)}</div>
            <div className="mono tiny dim mt-s">{t("permissions")}</div>
            <div className="chips mt-s">{a.permissions.map((x: string) => <span className="chip" key={x}>{x}</span>)}</div>
          </Panel>
          <Panel title={t("skills")}>
            <div className="chips">{a.skills.map((x: string) => <span className="chip" key={x}>{x}</span>)}</div>
            <div className="mono tiny dim mt-s">{t("connectors")}</div>
            <div className="chips mt-s">{a.connectors.map((x: string) => <span className="chip" key={x}>{x}</span>)}</div>
          </Panel>
        </div>
      </div>

      <div className="grid g2 mt">
        <Panel title={t("tasks")} padded={false}>
          {data.tasks?.length ? (
            <table>
              <thead><tr><th>{t("title")}</th><th>{t("status")}</th><th>{t("created")}</th></tr></thead>
              <tbody>
                {data.tasks.map((task: any) => (
                  <tr key={task.id}>
                    <td>{task.title}</td>
                    <td><StatusBadge status={task.status} /></td>
                    <td className="mono tiny dim">{timeAgo(task.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <Empty />}
        </Panel>
        <Panel title={t("sessions")} padded={false}>
          {data.sessions?.length ? (
            <div className="list">
              {data.sessions.map((s: any) => (
                <div className="list-row" key={s.id}>
                  <StatusBadge status={s.status} />
                  <span className="mono tiny dim" style={{ flex: 1 }}>{s.id}</span>
                  <span className="tiny muted" style={{ maxWidth: 260, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{s.result || s.trigger || "—"}</span>
                  <span className="mono tiny dim">{timeAgo(s.created_at)}</span>
                </div>
              ))}
            </div>
          ) : <Empty />}
        </Panel>
      </div>

      {editing && (
        <Modal title={`${t("save")} — ${a.slug}`} onClose={() => setEditing(false)} footer={
          <div className="btn-row" style={{ marginInlineStart: "auto" }}>
            <button className="btn ghost" onClick={() => setEditing(false)}>{t("cancel")}</button>
            <button className="btn primary" onClick={save}>{t("save")}</button>
          </div>
        }>
          <div className="grid g2">
            <Field label="provider">
              <select value={form.provider} onChange={(e) => setForm({ ...form, provider: e.target.value })}>
                {["gemini", "openrouter", "pollinations", "workers-ai"].map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
            </Field>
            <Field label={t("model")}>
              <input value={form.model} onChange={(e) => setForm({ ...form, model: e.target.value })} />
            </Field>
          </div>
          <Field label={t("prompt")}>
            <textarea rows={8} value={form.prompt} onChange={(e) => setForm({ ...form, prompt: e.target.value })} />
          </Field>
        </Modal>
      )}
    </>
  );
}
