import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../api";
import { useI18n } from "../i18n";
import { Loading, useToast } from "../components/ui";
import { AgentOrb } from "../components/agent";

const DEPTS: Record<string, { ar: string; en: string }> = {
  leadership: { ar: "القيادة", en: "Leadership" },
  product: { ar: "المنتج", en: "Product" },
  engineering: { ar: "الهندسة", en: "Engineering" },
  design: { ar: "التصميم", en: "Design" },
  marketing: { ar: "التسويق", en: "Marketing" },
  sales: { ar: "المبيعات", en: "Sales" },
  support: { ar: "الدعم", en: "Support" },
  finance: { ar: "المالية", en: "Finance" },
  data: { ar: "البيانات", en: "Data" },
  governance: { ar: "الحكم والمراجعة", en: "Governance" },
};

const LIVE = new Set(["running", "in_progress", "queued"]);

export default function Office(_props: { ctx?: any }) {
  const { locale } = useI18n();
  const { push } = useToast();
  const nav = useNavigate();
  const [agents, setAgents] = useState<any[] | null>(null);
  const [sessions, setSessions] = useState<any[]>([]);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    Promise.all([api.agents(), api.sessions()])
      .then(([a, s]) => {
        setAgents(a.agents || []);
        setSessions(s.sessions || []);
      })
      .catch((e) => {
        push((e as Error).message, true);
        setAgents([]);
      });
    const timer = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(timer);
  }, []);

  const byAgent = useMemo(() => {
    const map: Record<string, any[]> = {};
    for (const s of sessions) {
      if (!LIVE.has(String(s.status))) continue;
      const slug = s.agent_slug || s.agent || "unassigned";
      (map[slug] ||= []).push(s);
    }
    return map;
  }, [sessions]);

  const recent = useMemo(
    () =>
      [...sessions]
        .sort((a, b) => String(b.created_at || "").localeCompare(String(a.created_at || "")))
        .slice(0, 8),
    [sessions],
  );

  if (!agents) return <Loading />;

  const working = agents.filter((a) => byAgent[a.slug]?.length).length;
  const groups: Record<string, any[]> = {};
  for (const agent of agents) {
    const dept = String(agent.department || "engineering");
    (groups[dept] ||= []).push(agent);
  }

  return (
    <>
      <div className="flex center gap mb">
        <p className="muted" style={{ margin: 0 }}>
          {locale === "ar"
            ? "مكتب الشركة: كل قسم ووكلاؤه، ومن يعمل الآن على ماذا."
            : "The company floor: every department, its agents, and who is working on what."}
        </p>
        <div style={{ flex: 1 }} />
        <span className="chip">{agents.length} {locale === "ar" ? "وكيل" : "agents"}</span>
        <span className="chip orange">{working} {locale === "ar" ? "شغّال الآن" : "working now"}</span>
        <span className="chip mono">{now.toLocaleTimeString(locale === "ar" ? "ar-EG" : "en-GB", { hour: "2-digit", minute: "2-digit" })}</span>
      </div>

      <div className="office">
        <div className="office-floor">
          {Object.entries(DEPTS).map(([slug, label]) => (
            <section className="office-dept" key={slug}>
              <header>
                <span className="mono tiny orange">{slug}</span>
                <h3>{locale === "ar" ? label.ar : label.en}</h3>
                <span className="mono tiny dim">{(groups[slug] || []).length}</span>
              </header>
              <div className="office-desks">
                {(groups[slug] || []).map((agent) => {
                  const live = byAgent[agent.slug] || [];
                  return (
                    <button
                      key={agent.slug}
                      className={`office-desk${live.length ? " live" : ""}`}
                      onClick={() => nav(`/agents?focus=${agent.slug}`)}
                      title={agent.role || agent.slug}
                    >
                      <AgentOrb slug={agent.slug} size={34} state={live.length ? "thinking" : "idle"} />
                      <span className="office-desk-name">{locale === "ar" ? agent.name_ar || agent.slug : agent.name_en || agent.slug}</span>
                      <span className="office-desk-task">
                        {live.length
                          ? (live[0].task_title || live[0].prompt || "…").slice(0, 42)
                          : locale === "ar" ? "متاح" : "idle"}
                      </span>
                    </button>
                  );
                })}
                {!(groups[slug] || []).length && <span className="office-empty mono tiny dim">—</span>}
              </div>
            </section>
          ))}
        </div>

        <aside className="office-rail">
          <div className="section-title"><h2>{locale === "ar" ? "آخر الحركة" : "Latest"}</h2><span className="rule" /></div>
          {recent.map((s) => (
            <button key={s.id} className="list-row" onClick={() => nav(`/sessions?open=${s.id}`)}>
              <div className="row between">
                <span className="mono tiny orange">{s.agent_slug || s.agent || "—"}</span>
                <span className={`status ${LIVE.has(String(s.status)) ? "running" : "idle"}`}>{s.status}</span>
              </div>
              <div className="small" style={{ marginTop: 4 }}>{(s.task_title || s.title || s.id || "").slice(0, 56)}</div>
            </button>
          ))}
          {!recent.length && <p className="muted small">{locale === "ar" ? "لا جلسات بعد." : "No sessions yet."}</p>}
        </aside>
      </div>
    </>
  );
}
