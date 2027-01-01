import { useEffect, useState } from "react";
import { api } from "../api";
import { useI18n } from "../i18n";

type Statement = { agent: string; role: string; text: string };

export default function WarRoom() {
  const { locale } = useI18n();
  const ar = locale === "ar";
  const [brief, setBrief] = useState("");
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [statements, setStatements] = useState<Statement[]>([]);
  const [plan, setPlan] = useState<any>(null);
  const [outcomeId, setOutcomeId] = useState("");
  const [feed, setFeed] = useState<any[]>([]);

  const load = async () => {
    try {
      const res: any = await api.council();
      setFeed(res.outcomes || []);
    } catch {
      /* the feed is optional */
    }
  };
  useEffect(() => {
    load();
  }, []);

  const convene = async () => {
    if (!brief.trim()) return;
    setBusy("convene");
    setErr("");
    setStatements([]);
    setPlan(null);
    try {
      const res: any = await api.convene(brief.trim());
      setStatements(res.statements || []);
      setPlan(res.plan);
      setOutcomeId(res.outcome_id);
      await load();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy("");
    }
  };

  const approve = async () => {
    setBusy("approve");
    setErr("");
    try {
      await api.approveCouncil(outcomeId);
      await load();
      setPlan(null);
      setStatements([]);
      setBrief("");
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy("");
    }
  };

  return (
    <div className="warroom">
      <h1>{ar ? "غرفة الحرب" : "War room"}</h1>
      <p className="sub">
        {ar
          ? "اكتب البريف مرة واحدة. المجلس يتناقش، مدير المنتج يكتب الخطة، وأنت توافق قبل أي تنفيذ."
          : "Write the brief once. The council argues, the PM writes the plan, you approve before anything runs."}
      </p>

      <textarea
        className="warroom-input"
        rows={4}
        value={brief}
        onChange={(e) => setBrief(e.target.value)}
        placeholder={ar ? "مثال: عايز موقع لعيادة أسنان في المعادي بأسعار معلنة وحجز واتساب" : "e.g. a dental clinic site with published prices and WhatsApp booking"}
      />
      <div className="warroom-actions">
        <button className="btn primary" onClick={convene} disabled={Boolean(busy) || !brief.trim()}>
          {busy === "convene" ? (ar ? "المجلس بيتناقش…" : "council is talking…") : ar ? "اجمع المجلس" : "Convene the council"}
        </button>
      </div>

      {err && <p className="warroom-err">{err}</p>}

      {statements.length > 0 && (
        <div className="warroom-room">
          {statements.map((s) => (
            <div key={s.agent + s.text.slice(0, 8)} className="warroom-seat">
              <b>{s.agent}</b>
              <span>{s.role}</span>
              <p>{s.text}</p>
            </div>
          ))}
        </div>
      )}

      {plan && (
        <div className="warroom-plan">
          <h2>{ar ? "الخطة النهائية" : "Final plan"}</h2>
          <p className="warroom-outcome">{plan.outcome}</p>
          {plan.criteria?.length > 0 && (
            <>
              <h3>{ar ? "معايير القبول" : "Definition of done"}</h3>
              <ul>{plan.criteria.map((c: string) => <li key={c}>{c}</li>)}</ul>
            </>
          )}
          <h3>{ar ? "المهام" : "Tasks"}</h3>
          <ul className="warroom-tasks">
            {(plan.tasks || []).map((t: any, i: number) => (
              <li key={i}>
                <b>{t.title}</b> <span>{t.department} · {t.capability}</span>
              </li>
            ))}
          </ul>
          <button className="btn primary" onClick={approve} disabled={Boolean(busy)}>
            {busy === "approve" ? (ar ? "بيتنفّذ…" : "dispatching…") : ar ? "أوافق — نفّذ" : "Approve — run it"}
          </button>
        </div>
      )}

      <h2>{ar ? "سجل الخطط" : "Plan log"}</h2>
      <div className="warroom-feed">
        {feed.length === 0 && <p className="sub">{ar ? "لا خطط بعد." : "No plans yet."}</p>}
        {feed.map((o) => (
          <div key={o.id} className="warroom-row">
            <b>{o.title}</b>
            <span className={`chip ${o.status}`}>{o.status}</span>
            <ul>
              {(o.tasks || []).map((t: any) => (
                <li key={t.id}>
                  {t.title} <span className={`chip ${t.status}`}>{t.status}</span>
                  {t.site_url && <a href={t.site_url} target="_blank" rel="noreferrer"> ↗ {t.site_url}</a>}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
}
