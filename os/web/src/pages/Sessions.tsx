import { useEffect, useState } from "react";
import { api } from "../api";
import { useI18n } from "../i18n";
import { Empty, Loading, Modal, StatusBadge, timeAgo, useToast } from "../components/ui";
import { EventStream, ReviewBadges, useRunStream } from "../components/agent";

function RunView({ sessionId }: { sessionId: string }) {
  const { events, reviews, session } = useRunStream(sessionId);
  const live = ["queued", "running"].includes(session?.status);
  return (
    <>
      <div className="panel-head" style={{ marginTop: 16 }}>
        <b>سجل التشغيل</b>
        <span className="muted small">{live ? "يعمل الآن" : session?.status}</span>
      </div>
      <EventStream events={events} live={live} />
      <ReviewBadges reviews={reviews} />
    </>
  );
}

export default function Sessions({ ctx }: { ctx: any }) {
  const { t, locale } = useI18n();
  const { push } = useToast();
  const [sessions, setSessions] = useState<any[] | null>(null);
  const [open, setOpen] = useState<any>(null);
  const [detail, setDetail] = useState<any>(null);

  useEffect(() => {
    api.sessions().then((r) => setSessions(r.sessions)).catch((e) => { push(e.message, true); setSessions([]); });
  }, []);

  const view = async (s: any) => {
    setOpen(s);
    setDetail(null);
    try { const r = await api.session(s.id); setDetail(r.session); } catch (e) { push((e as Error).message, true); }
  };

  if (!sessions) return <Loading />;

  return (
    <>
      <div className="hero" style={{ paddingTop: 0 }}>
        <div className="kicker">SESSIONS — {sessions.length}</div>
        <h1>{locale === "ar" ? <>كل جلسة على <span className="orange">GitHub Actions</span>.</> : <>Every session runs on <span className="orange">GitHub Actions</span>.</>}</h1>
        <p>{locale === "ar" ? "كل جلسة لها وكيل، مهمة، موديل، وسجل. النتيجة تعود عبر callback وتُسجَّل في D1." : "Each session has an agent, a task, a model and a log. The result returns through a callback into D1."}</p>
      </div>

      <div className="panel">
        {sessions.length ? (
          <div className="scroll-x">
            <table>
              <thead>
                <tr><th>ID</th><th>{t("agent")}</th><th>{t("kanban")}</th><th>{t("model")}</th><th>{t("status")}</th><th>{t("created")}</th></tr>
              </thead>
              <tbody>
                {sessions.map((s) => (
                  <tr key={s.id} style={{ cursor: "pointer" }} onClick={() => view(s)}>
                    <td className="mono tiny">{s.id}</td>
                    <td>{locale === "ar" ? s.agent_name_ar : s.agent_name_en || s.agent_slug || "—"}</td>
                    <td className="small" style={{ maxWidth: 280, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{s.task_title || s.trigger || "—"}</td>
                    <td className="mono tiny dim">{s.model || "—"}</td>
                    <td><StatusBadge status={s.status} /></td>
                    <td className="mono tiny dim">{timeAgo(s.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <Empty />}
      </div>

      {open && (
        <Modal title={`Session ${open.id}`} onClose={() => setOpen(null)}>
          <div className="kv mb">
            <dt>{t("agent")}</dt><dd>{locale === "ar" ? open.agent_name_ar : open.agent_name_en || "—"}</dd>
            <dt>{t("kanban")}</dt><dd>{open.task_title || "—"}</dd>
            <dt>trigger</dt><dd className="mono small">{open.trigger || "—"}</dd>
            <dt>{t("model")}</dt><dd className="mono small">{open.model || "—"}</dd>
            <dt>{t("status")}</dt><dd><StatusBadge status={open.status} /></dd>
            <dt>tokens</dt><dd className="mono small">{open.tokens || 0}</dd>
            <dt>{t("created")}</dt><dd className="mono small">{open.created_at}</dd>
          </div>
          {detail?.result && (
            <>
              <div className="mono tiny dim mb-s">RESULT</div>
              <pre className="code" style={{ maxHeight: 260 }}>{detail.result}</pre>
            </>
          )}
          {detail?.log && (
            <>
              <div className="mono tiny dim mt mb-s">LOG</div>
              <pre className="code" style={{ maxHeight: 240 }}>{detail.log}</pre>
            </>
          )}
          {!detail && <Loading />}
        </Modal>
      )}
    </>
  );
}
