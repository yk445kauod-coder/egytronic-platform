import { useEffect, useRef, useState } from "react";
import { api } from "../api";
import { useI18n } from "../i18n";
import { Loading, timeAgo, useToast } from "../components/ui";
import { AgentOrb, ThinkingDots } from "../components/agent";

const ASKABLE = [
  ["", "بدون وكيل"],
  ["my-kortix", "My Kortix — الموجّه"],
  ["egytron", "Egytron — الرئيس التنفيذي"],
  ["webby", "Webby — بناء المواقع"],
  ["product-manager", "مدير المنتج"],
  ["cto", "CTO"],
  ["marketer", "التسويق"],
  ["sales", "المبيعات"],
  ["finance", "المالية"],
  ["support", "الدعم"],
];

export default function Channels() {
  const { locale } = useI18n();
  const { push } = useToast();
  const [channels, setChannels] = useState<any[] | null>(null);
  const [active, setActive] = useState<any>(null);
  const [posts, setPosts] = useState<any[]>([]);
  const [text, setText] = useState("");
  const [ask, setAsk] = useState("");
  const [sending, setSending] = useState(false);
  const end = useRef<HTMLDivElement>(null);

  const load = async () => {
    try {
      const r = await api.channels();
      setChannels(r.channels || []);
      if (!active && r.channels?.length) setActive(r.channels[0]);
    } catch (e) {
      push((e as Error).message, true);
      setChannels([]);
    }
  };

  useEffect(() => { load(); }, []);
  useEffect(() => {
    if (!active) return;
    let stop = false;
    const tick = async () => {
      try {
        const r = await api.channelPosts(active.id);
        if (!stop) setPosts(r.posts || []);
      } catch { /* keep last */ }
      if (!stop) setTimeout(tick, 4000);
    };
    tick();
    return () => { stop = true; };
  }, [active?.id]);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [posts.length]);

  const send = async () => {
    if (!text.trim() || !active) return;
    setSending(true);
    try {
      await api.postMessage(active.id, { body: text, ask_agent: ask || undefined });
      setText("");
      const r = await api.channelPosts(active.id);
      setPosts(r.posts || []);
      if (ask) push("الوكيل بدأ العمل — تابع الرد في الجلسات");
    } catch (e) {
      push((e as Error).message, true);
    } finally {
      setSending(false);
    }
  };

  if (!channels) return <Loading />;

  return (
    <>
      <div className="page-head">
        <div>
          <div className="kicker">CHANNELS</div>
          <h1>{locale === "ar" ? "غرف الفريق — بشر ووكلاء في نفس المكان." : "Team rooms — humans and agents in one place."}</h1>
          <p className="lead">{locale === "ar" ? "اكتب رسالة، واختر وكيلاً ليرد فعلياً: يبدأ جلسة تنفيذ على GitHub Actions." : "Write, pick an agent, and it actually runs a session on GitHub Actions."}</p>
        </div>
      </div>
      <div className="channels">
        <aside className="channel-list">
          {channels.map((c) => (
            <button key={c.id} className={`channel ${active?.id === c.id ? "on" : ""}`} onClick={() => setActive(c)}>
              <span className="hash">#</span>
              <span className="grow">
                <b>{c.name}</b>
                <span className="muted small">{c.topic}</span>
              </span>
              <span className="muted small">{c.posts || 0}</span>
            </button>
          ))}
        </aside>
        <section className="channel-main">
          <header className="channel-head">
            <b>#{active?.name}</b>
            <span className="muted small">{active?.topic}</span>
          </header>
          <div className="thread">
            {!posts.length && <div className="empty-thread">لا رسائل بعد. اكتب أول رسالة واختر وكيلاً ليرد.</div>}
            {posts.map((p) => (
              <div key={p.id} className={`post ${p.author_type === "agent" ? "agent" : "human"}`}>
                <div className="post-head">
                  {p.author_type === "agent" ? <AgentOrb slug={p.author} size={24} state="done" /> : <span className="avatar-xs">YK</span>}
                  <b>{p.author_type === "agent" ? p.author : "أنت"}</b>
                  <span className="muted small">{timeAgo(p.created_at)}</span>
                </div>
                <div className="post-body">{p.body}</div>
              </div>
            ))}
            <div ref={end} />
          </div>
          <footer className="composer">
            <select className="input select" value={ask} onChange={(e) => setAsk(e.target.value)}>
              {ASKABLE.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
            <input
              className="input grow"
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && send()}
              placeholder={`رسالة إلى #${active?.slug || ""}`}
            />
            <button className="btn btn-accent" onClick={send} disabled={sending || !text.trim()}>
              {sending ? <ThinkingDots label="" /> : "إرسال"}
            </button>
          </footer>
        </section>
      </div>
    </>
  );
}
