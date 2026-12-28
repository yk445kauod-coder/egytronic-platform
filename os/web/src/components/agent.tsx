import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "../api";
import { Icon, timeAgo } from "./ui";

/* Every agent gets its own orb and mascot, derived from its slug so the whole
   family is stable without a design pass per agent. */
const PALETTES = [
  ["#FF6A00", "#FFB27A"], ["#FF8A3D", "#FFD1A6"], ["#E8480F", "#FF9670"],
  ["#FFB020", "#FFE0A3"], ["#2BD9A8", "#9CF3DC"], ["#4C8DFF", "#A8C8FF"],
  ["#A56BFF", "#D5BCFF"], ["#FF5A7A", "#FFB3C1"],
];

function hash(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

export function orbFor(slug = "agent") {
  const h = hash(slug);
  const [accent, glow] = PALETTES[h % PALETTES.length];
  return { accent, glow, petals: 3 + (h % 5), tilt: h % 360, seed: h };
}

export function AgentOrb({
  slug,
  name,
  size = 34,
  state = "idle",
}: {
  slug?: string;
  name?: string;
  size?: number;
  state?: "idle" | "thinking" | "writing" | "done" | "blocked";
}) {
  const { accent, glow, petals, tilt } = useMemo(() => orbFor(slug), [slug]);
  const initials = (name || slug || "?").replace(/^ال/, "").slice(0, 2);
  return (
    <span className={`orb orb-${state}`} style={{ width: size, height: size, ["--orb" as any]: accent, ["--orb-glow" as any]: glow }}>
      <svg viewBox="0 0 40 40" width={size} height={size} aria-hidden>
        <defs>
          <radialGradient id={`g-${slug}`} cx="35%" cy="30%">
            <stop offset="0%" stopColor={glow} stopOpacity="0.95" />
            <stop offset="100%" stopColor={accent} stopOpacity="0.35" />
          </radialGradient>
        </defs>
        <circle cx="20" cy="20" r="18" fill={`url(#g-${slug})`} opacity="0.55" />
        <g className="orb-petals" style={{ transformOrigin: "20px 20px", transform: `rotate(${tilt}deg)` }}>
          {Array.from({ length: petals }).map((_, i) => (
            <circle
              key={i}
              cx={20 + 13 * Math.cos((i / petals) * Math.PI * 2)}
              cy={20 + 13 * Math.sin((i / petals) * Math.PI * 2)}
              r={2.2}
              fill={accent}
            />
          ))}
        </g>
        <circle cx="20" cy="20" r="8.5" fill="#0b0b0b" stroke={accent} strokeWidth="1.4" />
        <text x="20" y="23.2" textAnchor="middle" fontSize="7.5" fill={glow} fontFamily="var(--font-ui)">
          {initials}
        </text>
      </svg>
    </span>
  );
}

export function AgentTag({ slug, name, state }: { slug?: string; name?: string; state?: any }) {
  return (
    <span className="agent-tag">
      <AgentOrb slug={slug} name={name} size={22} state={state} />
      <span>{name || slug}</span>
    </span>
  );
}

export function ThinkingDots({ label = "يفكّر" }: { label?: string }) {
  return (
    <span className="thinking">
      <span>{label}</span>
      <i /><i /><i />
    </span>
  );
}

export function Shimmer({ lines = 3 }: { lines?: number }) {
  return (
    <div className="shimmer">
      {Array.from({ length: lines }).map((_, i) => (
        <span key={i} style={{ width: `${92 - i * 14}%` }} />
      ))}
    </div>
  );
}

/* ── live run stream ────────────────────────────────────────────────────── */

export type RunEvent = { seq: number; kind: string; agent?: string; payload: any; created_at: string };

export function useRunStream(sessionId?: string | null) {
  const [events, setEvents] = useState<RunEvent[]>([]);
  const [artifacts, setArtifacts] = useState<{ path: string; bytes: number; mime: string }[]>([]);
  const [reviews, setReviews] = useState<any[]>([]);
  const [session, setSession] = useState<any>(null);
  const cursor = useRef(0);

  useEffect(() => {
    if (!sessionId) return;
    cursor.current = 0;
    setEvents([]);
    let stop = false;
    let timer: any;
    const tick = async () => {
      try {
        const data = await api.sessionEvents(sessionId, cursor.current);
        if (stop) return;
        if (data.events?.length) {
          cursor.current = data.events[data.events.length - 1].seq;
          setEvents((prev) => [...prev, ...data.events]);
        }
        setArtifacts(data.artifacts || []);
        setReviews(data.reviews || []);
        setSession(data.session || null);
        const running = ["queued", "running"].includes(data.session?.status);
        timer = setTimeout(tick, running ? 1800 : 8000);
      } catch {
        timer = setTimeout(tick, 5000);
      }
    };
    tick();
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [sessionId]);

  return { events, artifacts, reviews, session };
}

export function EventStream({ events, live }: { events: RunEvent[]; live?: boolean }) {
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "nearest" });
  }, [events.length]);
  return (
    <div className="stream">
      {events.map((e) => {
        const p = e.payload || {};
        if (e.kind === "thinking")
          return (
            <div key={e.seq} className="ev ev-think">
              <Icon name="brain" size={14} />
              <div>{p.text}</div>
            </div>
          );
        if (e.kind === "action")
          return (
            <div key={e.seq} className="ev ev-tool">
              <Icon name="bolt" size={14} />
              <div>
                <b className="mono">{p.tool}</b>
                <span className="muted"> {Object.entries(p.args || {}).map(([k, v]) => `${k}=${v}`).join(" · ")}</span>
              </div>
            </div>
          );
        if (e.kind === "file")
          return (
            <div key={e.seq} className="ev ev-file">
              <Icon name="file" size={14} />
              <div>
                <b className="mono">{p.path}</b>
                <span className="muted"> · {p.bytes} bytes · {p.author}</span>
              </div>
            </div>
          );
        if (e.kind === "cursor")
          return (
            <div key={e.seq} className="ev ev-cursor">
              <AgentOrb slug={p.agent} size={16} state="writing" />
              <div className="muted">{p.agent} → <span className="mono">{p.path}</span></div>
            </div>
          );
        if (e.kind === "review" || e.kind === "review_one") {
          const list = p.reviews || [p];
          return (
            <div key={e.seq} className="ev ev-review">
              <Icon name="check" size={14} />
              <div>
                {list.map((r: any, i: number) => (
                  <div key={i}>
                    <b>{r.lens || r.reviewer}</b>{" "}
                    <span className={r.verdict === "pass" ? "ok" : "warn"}>{r.verdict} · {r.score}</span>
                  </div>
                ))}
              </div>
            </div>
          );
        }
        if (e.kind === "delegate" || e.kind === "plan")
          return (
            <div key={e.seq} className="ev ev-plan">
              <Icon name="swarms" size={14} />
              <div className="muted">
                {e.kind === "delegate" ? `فوّض إلى ${p.to} → ${p.title}` : `خطة: ${(p.tasks || []).map((t: any) => t.agent).join(" · ")}`}
              </div>
            </div>
          );
        if (e.kind === "done")
          return (
            <div key={e.seq} className="ev ev-done">
              <Icon name="check" size={14} />
              <div>{p.summary || p.status}</div>
            </div>
          );
        return (
          <div key={e.seq} className="ev ev-status">
            <span className="dot" />
            <div className="muted">{p.text || e.kind}</div>
          </div>
        );
      })}
      {live && (
        <div className="ev ev-live">
          <ThinkingDots />
        </div>
      )}
      <div ref={end} />
    </div>
  );
}

/* The swarm picture: one cursor per sub-agent, each drifting to the file it
   writes. Purely derived from the event stream, so it is a view of real work. */
export function SwarmBoard({ events, files }: { events: RunEvent[]; files: { path: string; bytes: number }[] }) {
  const cursors = useMemo(() => {
    const map = new Map<string, { agent: string; path: string; at: number }>();
    for (const e of events) {
      if (e.kind === "cursor" && e.payload?.agent) map.set(e.payload.agent, { agent: e.payload.agent, path: e.payload.path, at: e.seq });
    }
    return [...map.values()];
  }, [events]);

  const slots = useMemo(() => {
    const names = [...new Set(cursors.map((c) => c.agent))];
    return names.map((name, i) => {
      const total = Math.max(names.length, 1);
      const angle = (i / total) * Math.PI * 2 - Math.PI / 2;
      return { name, x: 50 + Math.cos(angle) * 30, y: 50 + Math.sin(angle) * 26 };
    });
  }, [cursors]);

  return (
    <div className="swarm">
      <div className="swarm-core">
        <AgentOrb slug="webby" name="Webby" size={56} state={cursors.length ? "writing" : "thinking"} />
        <span className="swarm-label">Webby</span>
      </div>
      {slots.map((s) => {
        const written = cursors.find((c) => c.agent === s.name);
        return (
          <div key={s.name} className="swarm-cursor" style={{ left: `${s.x}%`, top: `${s.y}%` }}>
            <span className="cursor-arrow">➤</span>
            <AgentOrb slug={s.name} size={20} state={written ? "done" : "writing"} />
            <span className="cursor-name">{s.name.replace("webby-", "")}</span>
            {written && <span className="cursor-file mono">{written.path}</span>}
          </div>
        );
      })}
      <div className="swarm-files">
        {files.map((f) => (
          <span key={f.path} className="chip mono">{f.path} <b className="muted">{f.bytes}</b></span>
        ))}
      </div>
    </div>
  );
}

export function PreviewFrame({ sessionId, file = "index.html" }: { sessionId: string; file?: string }) {
  const [tick, setTick] = useState(0);
  return (
    <div className="preview">
      <div className="preview-bar">
        <span className="mono small">/api/preview/{sessionId.slice(0, 12)}…/{file}</span>
        <span className="row">
          <button className="btn btn-ghost btn-xs" onClick={() => setTick((t) => t + 1)}><Icon name="refresh" size={12} /> تحديث</button>
          <a className="btn btn-ghost btn-xs" href={`/api/preview/${sessionId}/${file}`} target="_blank" rel="noreferrer"><Icon name="open" size={12} /> نافذة</a>
        </span>
      </div>
      <iframe
        key={tick}
        title="preview"
        sandbox="allow-scripts"
        src={`/api/preview/${sessionId}/${file}?t=${tick}`}
        className="preview-frame"
      />
    </div>
  );
}

export function ReviewBadges({ reviews }: { reviews: any[] }) {
  if (!reviews.length) return null;
  return (
    <div className="reviews">
      {reviews.map((r, i) => (
        <div key={i} className={`review ${r.verdict === "pass" ? "pass" : "changes"}`}>
          <div className="row between">
            <b>{r.lens}</b>
            <span className="mono">{r.score}</span>
          </div>
          <div className="muted small">{r.verdict === "pass" ? "مقبول" : "يحتاج تعديل"}</div>
          <p className="small">{String(r.notes || "").slice(0, 220)}</p>
        </div>
      ))}
    </div>
  );
}

export function LastActivity({ value }: { value?: string }) {
  return <span className="muted small">{value ? timeAgo(value) : "—"}</span>;
}
