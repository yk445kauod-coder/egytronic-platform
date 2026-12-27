import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { useI18n } from "../i18n";
import { Icon, useToast } from "../components/ui";

type Msg = { id?: string; role: string; content: string; meta?: any; created_at?: string };

const SUGGESTIONS_AR = [
  "اعمل هوية بصرية كاملة لمطعم جديد في القاهرة",
  "جهّز عرض سعر لنظام POS لمحل حلويات",
  "اكتب خطة محتوى شهرية لإنستجرام مع SEO",
  "راجع أداء الوكلاء الأسبوع ده واقترح تحسينات",
];
const SUGGESTIONS_EN = [
  "Build a full visual identity for a new Cairo restaurant",
  "Prepare a POS proposal for a dessert shop",
  "Write a monthly Instagram content plan with SEO",
  "Review agent performance this week and suggest fixes",
];

export default function Chat({ ctx }: { ctx: any }) {
  const { t, locale } = useI18n();
  const { push } = useToast();
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [last, setLast] = useState<any>(null);
  const logRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    api.messages("main").then((r) => setMessages(r.messages || [])).catch(() => {});
  }, []);

  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, busy]);

  const send = async (text?: string) => {
    const message = (text ?? input).trim();
    if (!message || busy) return;
    setInput("");
    setBusy(true);
    setMessages((m) => [...m, { role: "user", content: message }]);
    try {
      const res = await api.chat(message, "main");
      setLast(res);
      setMessages((m) => [...m, { role: "assistant", content: res.reply, meta: { routed_by: res.routed_by, agent: res.agent, tasks: res.tasks } }]);
      ctx.refresh?.();
    } catch (err) {
      push((err as Error).message, true);
      setMessages((m) => [...m, { role: "assistant", content: `⚠ ${(err as Error).message}` }]);
    } finally {
      setBusy(false);
    }
  };

  const suggestions = locale === "ar" ? SUGGESTIONS_AR : SUGGESTIONS_EN;

  return (
    <div>
      <div className="hero" style={{ paddingTop: 0 }}>
        <div className="kicker">MY KORTIX — ROUTER</div>
        <h1 style={{ fontSize: 28 }}>{locale === "ar" ? <>اطلب بالعربي، <span className="orange">والباقي علينا.</span></> : <>Ask in plain words. <span className="orange">The org handles the rest.</span></>}</h1>
        <p>{locale === "ar" ? "الموجّه يفهم الطلب، يكتب النتيجة ومعايير النجاح، ويوزّع المهام على الوكلاء ثم يفتح جلسة تنفيذ." : "The router reads the request, writes the outcome and success criteria, assigns the agents, then opens an execution session."}</p>
      </div>

      <div className="chat">
        <div className="chat-log" ref={logRef}>
          {messages.length === 0 && !busy && (
            <div className="empty">
              <span className="mono">EGYTRONIC OS</span>
              {locale === "ar" ? "ابدأ بطلب واحد. مثال: هوية بصرية لمطعم + عرض سعر." : "Start with one request. Example: restaurant identity + proposal."}
            </div>
          )}
          {messages.map((m, i) => (
            <div key={m.id || i} className={`msg ${m.role === "user" ? "user" : ""}`}>
              {m.role !== "user" && <span className="avatar">MK</span>}
              <div>
                <div className="who">{m.role === "user" ? t("owner") : "MY KORTIX"}</div>
                <div className="bubble">{m.content}</div>
                {m.meta && (
                  <div className="chips" style={{ marginTop: 7 }}>
                    {m.meta.routed_by && <span className="chip">routed: {m.meta.routed_by}</span>}
                    {m.meta.agent && <span className="chip orange">{m.meta.agent}</span>}
                    {m.meta.tasks?.length ? <span className="chip">{m.meta.tasks.length} tasks</span> : null}
                  </div>
                )}
                {m.meta?.tasks?.length ? (
                  <div className="chips" style={{ marginTop: 6 }}>
                    {m.meta.tasks.map((task: any) => (
                      <Link key={task.id} className="chip" to="/tasks">↳ {task.title} · {task.agent || "—"}</Link>
                    ))}
                  </div>
                ) : null}
              </div>
            </div>
          ))}
          {busy && (
            <div className="msg">
              <span className="avatar">MK</span>
              <div>
                <div className="who">MY KORTIX</div>
                <div className="bubble flex center gap-s"><i className="spin" /> {locale === "ar" ? "يوجّه الطلب…" : "routing…"}</div>
              </div>
            </div>
          )}
        </div>
        <div className="chat-in">
          <div style={{ flex: 1 }}>
            <div className="chips mb-s">
              {suggestions.map((s) => (
                <button key={s} className="chip" style={{ cursor: "pointer", background: "transparent" }} onClick={() => send(s)}>{s}</button>
              ))}
            </div>
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={t("chatPlaceholder")}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  send();
                }
              }}
            />
          </div>
          <button className="btn primary" onClick={() => send()} disabled={busy || !input.trim()} style={{ height: 46 }}>
            <Icon name="send" /> {t("send")}
          </button>
        </div>
      </div>

      {last && (
        <div className="panel mt" style={{ padding: 14 }}>
          <div className="mono tiny dim mb-s">LAST ROUTE</div>
          <div className="chips">
            <span className="chip">provider: {last.routed_by}</span>
            <span className="chip">intent: {last.intent}</span>
            <span className="chip">agent: {last.agent || "—"}</span>
            <span className="chip">tasks: {last.tasks?.length || 0}</span>
            {last.tasks?.map((task: any) => (
              <span key={task.id} className={`chip ${task.dispatched ? "orange" : ""}`}>{task.dispatched ? "→ Actions" : "queued"}: {task.agent}</span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
