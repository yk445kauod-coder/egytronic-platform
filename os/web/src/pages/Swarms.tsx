import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { useI18n } from "../i18n";
import { Badge, Empty, Field, Loading, Modal, StatusBadge, timeAgo, useToast } from "../components/ui";

export default function Swarms({ ctx }: { ctx: any }) {
  const { t, locale } = useI18n();
  const { push } = useToast();
  const [items, setItems] = useState<any[] | null>(null);
  const [agents, setAgents] = useState<any[]>([]);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ name: "", objective: "", agents: [] as string[], priority: 2 });

  const load = () => api.swarms().then((r) => setItems(r.swarms)).catch((e) => { push(e.message, true); setItems([]); });
  useEffect(() => {
    load();
    api.agents().then((r) => setAgents(r.agents)).catch(() => {});
  }, []);

  const toggleAgent = (slug: string) => {
    setForm((f) => ({ ...f, agents: f.agents.includes(slug) ? f.agents.filter((x) => x !== slug) : [...f.agents, slug] }));
  };

  const create = async () => {
    if (!form.objective.trim()) return;
    try {
      const res = await api.createSwarm({ name: form.name || "Swarm", objective: form.objective, agents: form.agents, priority: form.priority });
      push(locale === "ar" ? `تم تشغيل السرب على ${res.agents} وكلاء` : `Swarm started on ${res.agents} agents`);
      setAdding(false);
      setForm({ name: "", objective: "", agents: [], priority: 2 });
      load(); ctx.refresh?.();
    } catch (e) { push((e as Error).message, true); }
  };

  if (!items) return <Loading />;

  return (
    <>
      <div className="flex center gap mb">
        <p className="muted" style={{ margin: 0 }}>{t("swarmHint")}</p>
        <div style={{ flex: 1 }} />
        <button className="btn primary" onClick={() => setAdding(true)}>+ {t("newSwarm")}</button>
      </div>

      {items.length === 0 ? <Empty label={locale === "ar" ? "لا أسراب بعد. شغّل سرباً لهدف واحد على عدة وكلاء." : "No swarms yet. Fan one objective out to several agents."} /> : (
        <div className="grid g2">
          {items.map((s) => (
            <div className="panel" key={s.id} style={{ padding: 16 }}>
              <div className="flex center gap wrap">
                <StatusBadge status={s.status} />
                <span className="mono tiny dim" style={{ marginInlineStart: "auto" }}>{timeAgo(s.created_at)}</span>
              </div>
              <h3 style={{ fontFamily: "var(--display)", fontSize: 16, margin: "10px 0 6px" }}>{s.name}</h3>
              <p className="small muted" style={{ margin: "0 0 10px" }}>{s.objective}</p>
              <div className="chips">
                <Badge tone="info">{s.agent_ids.length} agents</Badge>
                <Badge tone="run">{s.task_ids.length} tasks</Badge>
              </div>
              <Link className="btn sm ghost mt" to="/tasks">↳ {t("kanban")}</Link>
            </div>
          ))}
        </div>
      )}

      {adding && (
        <Modal title={t("newSwarm")} onClose={() => setAdding(false)} footer={
          <div className="btn-row" style={{ marginInlineStart: "auto" }}>
            <button className="btn ghost" onClick={() => setAdding(false)}>{t("cancel")}</button>
            <button className="btn primary" onClick={create} disabled={!form.objective.trim()}>{t("create")}</button>
          </div>
        }>
          <Field label={t("title")}><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Launch swarm" /></Field>
          <Field label={t("swarmObjective")}><textarea rows={4} value={form.objective} onChange={(e) => setForm({ ...form, objective: e.target.value })} /></Field>
          <Field label={t("swarmAgents")}>
            <div className="grid g3" style={{ gap: 6 }}>
              {agents.filter((a) => a.slug !== "my-kortix").map((a) => (
                <label key={a.slug} className="chip" style={{ cursor: "pointer", justifyContent: "flex-start", background: form.agents.includes(a.slug) ? "var(--accent-soft)" : "transparent", borderColor: form.agents.includes(a.slug) ? "rgba(255,106,0,.4)" : undefined }}>
                  <input type="checkbox" checked={form.agents.includes(a.slug)} onChange={() => toggleAgent(a.slug)} style={{ width: "auto" }} />
                  {a.name_en}
                </label>
              ))}
            </div>
          </Field>
        </Modal>
      )}
    </>
  );
}
