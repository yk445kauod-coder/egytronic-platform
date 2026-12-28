import { useEffect, useState } from "react";
import { api } from "../api";
import { useI18n } from "../i18n";
import { Field, Loading, useToast } from "../components/ui";
import { AgentOrb, EventStream, PreviewFrame, ReviewBadges, SwarmBoard, ThinkingDots, useRunStream } from "../components/agent";

const CAPS: [string, string, string][] = [
  ["website", "موقع", "landing كامل جاهز للنشر"],
  ["store", "متجر", "كتالوج + سلة + دفع تجريبي"],
  ["admin", "لوحة إدارة", "KPIs وجداول وفلاتر"],
  ["pos", "كاشير", "بيع سريع + إيصال"],
  ["crm", "CRM", "خط أنابيب وواجهة عملاء"],
  ["mobile", "تطبيق PWA", "شاشات موبايل + manifest"],
  ["portfolio", "معرض أعمال", "شبكة مشاريع + تواصل"],
];

export default function Webby() {
  const { locale } = useI18n();
  const { push } = useToast();
  const [capability, setCapability] = useState("website");
  const [title, setTitle] = useState("");
  const [brief, setBrief] = useState("");
  const [busy, setBusy] = useState(false);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [history, setHistory] = useState<any[]>([]);
  const { events, artifacts, reviews, session } = useRunStream(sessionId);

  useEffect(() => {
    api.tasks({ limit: "30" })
      .then((r) => setHistory((r.tasks || []).filter((t: any) => t.capability).slice(0, 8)))
      .catch(() => setHistory([]));
  }, [sessionId]);

  const build = async () => {
    if (!brief.trim()) return push("اكتب بريف المشروع أولاً", true);
    setBusy(true);
    try {
      const res = await api.webby({ title: title || brief.slice(0, 60), brief, capability });
      setSessionId(res.session_id);
      push("بدأ البناء — شاهد السرب");
    } catch (e) {
      push((e as Error).message, true);
    } finally {
      setBusy(false);
    }
  };

  const running = session && ["queued", "running"].includes(session.status);
  const index = artifacts.find((a) => a.path === "index.html");

  return (
    <>
      <div className="page-head">
        <div>
          <div className="kicker">WEBBY — AI BUILDER AGENT</div>
          <h1>{locale === "ar" ? "بريف واحد. سرب يبني. ملفات حقيقية." : "One brief. A swarm builds it. Real files."}</h1>
          <p className="lead">
            {locale === "ar"
              ? "Webby يخطّط الملفات، يوزّعها على وكلاء فرعيين متوازيين، يكتب HTML/CSS/JS فعلياً، ثم يمرّر التسليم على مجلس الحقيقة."
              : "Webby plans the files, fans them out to parallel sub-agents, writes real HTML/CSS/JS, then sends it to the council."}
          </p>
        </div>
        <div className="row">
          <AgentOrb slug="webby" name="Webby" size={54} state={running ? "writing" : "idle"} />
        </div>
      </div>

      <div className="panel">
        <div className="caps">
          {CAPS.map(([key, label, note]) => (
            <button key={key} className={`cap ${capability === key ? "on" : ""}`} onClick={() => setCapability(key)} title={note}>
              <b>{label}</b>
              <span className="muted small">{note}</span>
            </button>
          ))}
        </div>
        <div className="grid2 mt">
          <Field label="اسم المشروع">
            <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="مثال: متجر قهوة مختصة" />
          </Field>
          <Field label="الوصف / البريف">
            <textarea
              className="input"
              rows={3}
              value={brief}
              onChange={(e) => setBrief(e.target.value)}
              placeholder="العميل، الجمهور، الأقسام المطلوبة، الهوية، أي تكامل مطلوب…"
            />
          </Field>
        </div>
        <div className="row mt">
          <button className="btn btn-accent" disabled={busy || running} onClick={build}>
            {running ? <ThinkingDots label="يبني" /> : busy ? "…" : "ابنِ الآن"}
          </button>
          {sessionId && <span className="mono small muted">{sessionId}</span>}
        </div>
      </div>

      {sessionId && (
        <div className="split">
          <div className="panel">
            <div className="panel-head">
              <b>السرب</b>
              <span className="muted small">{running ? "يعمل الآن" : session?.status}</span>
            </div>
            <SwarmBoard events={events} files={artifacts} />
            <div className="stream-wrap">
              <EventStream events={events} live={running} />
            </div>
          </div>
          <div className="panel">
            <div className="panel-head">
              <b>الناتج</b>
              <span className="muted small">{artifacts.length} ملف</span>
            </div>
            {index ? <PreviewFrame sessionId={sessionId} /> : <Loading label="ينتظر index.html" />}
            <ReviewBadges reviews={reviews} />
          </div>
        </div>
      )}

      {history.length > 0 && (
        <div className="panel">
          <div className="panel-head"><b>آخر المشاريع</b></div>
          <div className="list">
            {history.map((t) => (
              <button key={t.id} className="list-row" onClick={() => setSessionId(t.session_id)}>
                <span className="row">
                  <AgentOrb slug="webby" size={22} />
                  <b>{t.title}</b>
                </span>
                <span className="row">
                  <span className="chip">{t.capability}</span>
                  <span className={`status ${t.status}`}>{t.status}</span>
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
