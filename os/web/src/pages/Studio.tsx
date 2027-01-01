import { useEffect, useRef, useState } from "react";
import { api } from "../api";

type Msg = { role: "user" | "assistant"; content: string };

export default function Studio() {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [req, setReq] = useState<any>(null);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [site, setSite] = useState<any>(null);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => { end.current?.scrollIntoView({ behavior: "smooth" }); }, [msgs.length, busy]);

  const send = async () => {
    const value = text.trim();
    if (!value || busy) return;
    const next = [...msgs, { role: "user" as const, content: value }];
    setMsgs(next);
    setText("");
    setBusy("chat");
    setErr("");
    try {
      const res: any = await api.intake({ messages: next });
      setMsgs([...next, { role: "assistant", content: res.reply || "…" }]);
      if (res.ready && res.requirements) setReq(res.requirements);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy("");
    }
  };

  const build = async () => {
    if (!req) return;
    setBusy("build");
    setErr("");
    setSite(null);
    try {
      const res: any = await api.buildAgent(req.id);
      setSite(res);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy("");
    }
  };

  return (
    <div className="studio">
      <h1>الاستوديو</h1>
      <p className="sub">اتكلم. الوكيل يسأل، يكتب requirements.md، وبعدها يبني الموقع من الملف نفسه.</p>

      <div className="studio-grid">
        <div className="chat-pane">
          <div className="chat-log">
            {msgs.length === 0 && (
              <div className="chat-hint">
                ابدأ بجملة زي: «عندي مركز صيانة تكييفات في مدينة نصر، كشف 200 وتركيب 900. عايز موقع بحجز أونلاين.»
              </div>
            )}
            {msgs.map((m, i) => (
              <div key={i} className={`bubble ${m.role}`}>{m.content}</div>
            ))}
            {busy === "chat" && <div className="bubble assistant typing">بيكتب…</div>}
            <div ref={end} />
          </div>
          <div className="chat-bar">
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") send(); }}
              placeholder="اكتب هنا…"
            />
            <button className="btn primary" onClick={send} disabled={!!busy || !text.trim()}>
              {busy === "chat" ? "…" : "إرسال"}
            </button>
          </div>
        </div>

        <div className="req-pane">
          <h2>requirements.md</h2>
          {req ? (
            <>
              <pre className="md">{req.markdown}</pre>
              <div className="build-actions">
                <button className="btn primary" onClick={build} disabled={!!busy}>
                  {busy === "build" ? "بياخد دقيقة…" : "ابني الموقع من الملف"}
                </button>
                {site && <a className="btn ghost" href={site.url} target="_blank" rel="noreferrer">افتح الموقع ↗</a>}
              </div>
              {site && (
                <p className="sub">
                  {site.title} · {site.bytes} حرف · {site.model} · <a href={site.url} target="_blank" rel="noreferrer">{site.url}</a>
                </p>
              )}
            </>
          ) : (
            <p className="sub">لسه مفيش ملف. كمّل الكلام لحد ما الوكيل يكتبه.</p>
          )}
          {err && <p className="build-err">{err}</p>}
        </div>
      </div>
    </div>
  );
}
