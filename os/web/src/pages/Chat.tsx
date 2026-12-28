import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { api } from "../api";
import { useI18n } from "../i18n";
import { Avatar, Icon, PageHead, useToast } from "../components/ui";

type Msg = { id?: string; role: string; content: string; meta?: any; created_at?: string };

const tasksOf = (meta: any): any[] => (Array.isArray(meta?.tasks) ? meta.tasks : []);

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
  const areaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    api.messages("main").then((r) => setMessages(r.messages || [])).catch(() => {});
  }, []);

  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, busy]);

  useEffect(() => {
    const el = areaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = input ? `${Math.min(180, el.scrollHeight)}px` : "";
  }, [input]);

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
    <div className="chat-page">
      <PageHead
        kicker="MY KORTIX — ROUTER"
        title={locale === "ar" ? <>اطلب بالعربي، <span className="orange">والباقي علينا.</span></> : <>Ask in plain words. <span className="orange">The org handles the rest.</span></>}
        lead={locale === "ar"
          ? "الموجّه يفهم الطلب، يكتب النتيجة ومعايير النجاح، ويوزّع المهام على الوكلاء ثم يفتح جلسة تنفيذ."
          : "The router reads the request, writes the outcome and success criteria, assigns agents, then opens an execution session."}
        actions={<Link className="btn" to="/tasks">{t("kanban")}</Link>}
      />

      <div className="chat">
        <div className="chat-log" ref={logRef}>
          {messages.length === 0 && !busy && (
            <div className="empty" style={{ margin: "auto 0" }}>
              <span className="mono">MY KORTIX</span>
              {locale === "ar" ? "ابدأ بطلب واحد — مثال: هوية بصرية لمطعم + عرض سعر." : "Start with one request — e.g. restaurant identity + proposal."}
            </div>
          )}

          <AnimatePresence initial={false}>
            {messages.map((m, i) => (
              <motion.div
                key={m.id || i}
                className={`msg ${m.role === "user" ? "user" : ""}`}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.24, ease: [0.2, 0, 0, 1] }}
              >
                <Avatar label={m.role === "user" ? "YK" : "MK"} accent={m.role !== "user"} />
                <div style={{ minWidth: 0 }}>
                  <div className="who">{m.role === "user" ? t("owner") : "MY KORTIX"}</div>
                  <div className="bubble">{m.content}</div>
                  {m.meta && (
                    <div className="chips" style={{ marginTop: 7 }}>
                      {m.meta.routed_by && <span className="chip">{m.meta.routed_by}</span>}
                      {m.meta.agent && <span className="chip orange">{m.meta.agent}</span>}
                      {tasksOf(m.meta).length > 0 && <span className="chip">{tasksOf(m.meta).length} tasks</span>}
                      {tasksOf(m.meta).map((task: any) => (
                        <Link key={task.id || task.title} className="chip" to="/tasks">↳ {task.title} · {task.agent || "—"}</Link>
                      ))}
                    </div>
                  )}
                </div>
              </motion.div>
            ))}
          </AnimatePresence>

          {busy && (
            <div className="msg">
              <Avatar label="MK" accent />
              <div>
                <div className="who">MY KORTIX</div>
                <div className="bubble flex center gap-s" style={{ color: "var(--fg-muted)" }}>
                  <i className="spin" /> {locale === "ar" ? "يوجّه الطلب…" : "routing…"}
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="chat-in">
          <div style={{ flex: 1, minWidth: 0 }}>
            {messages.length === 0 && (
              <div className="chips mb-s">
                {suggestions.map((s) => (
                  <button key={s} className="chip" onClick={() => send(s)} style={{ height: 24 }}>{s}</button>
                ))}
              </div>
            )}
            <textarea
              ref={areaRef}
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
            <div className="flex between mono tiny dim composer-hint" style={{ marginTop: 6 }}>
              <span>Enter ↵ {locale === "ar" ? "إرسال" : "send"} · Shift+Enter {locale === "ar" ? "سطر" : "newline"}</span>
              <span>{input.length ? `${input.length}` : "—"}</span>
            </div>
          </div>
          <button className="btn primary" onClick={() => send()} disabled={busy || !input.trim()} style={{ height: 42, width: 46 }}>
            <Icon name="send" size={16} />
          </button>
        </div>
      </div>

      {last && (
        <div className="panel mt">
          <div className="panel-head">
            <h3>{locale === "ar" ? "آخر توجيه" : "Last route"}</h3>
            <div className="right mono tiny dim">{last.routed_by} · {last.intent}</div>
          </div>
          <div className="panel-body">
            <div className="chips">
              <span className="chip">provider: {last.routed_by}</span>
              <span className="chip">intent: {last.intent}</span>
              <span className="chip">agent: {last.agent || "—"}</span>
              <span className="chip">tasks: {tasksOf(last).length}</span>
              {tasksOf(last).map((task: any) => (
                <span key={task.id} className={`chip ${task.dispatched ? "orange" : ""}`}>
                  {task.dispatched ? "→ Actions" : "queued"}: {task.agent}
                </span>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
