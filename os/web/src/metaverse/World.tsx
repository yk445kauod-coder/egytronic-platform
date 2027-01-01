import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../api";
import { useI18n } from "../i18n";
import { W, H, buildWorld, hitTest, paintActors, paintStatic, step, type Actor, type Dept, type Room, type World as WorldModel } from "./world";

type Live = { slug: string; status: string; task: string };

export default function World({ backdrop = false }: { backdrop?: boolean }) {
  const nav = useNavigate();
  const { locale, t } = useI18n();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const worldRef = useRef<WorldModel | null>(null);
  const bgRef = useRef<HTMLCanvasElement | null>(null);
  const [agents, setAgents] = useState<any[]>([]);
  const [sessions, setSessions] = useState<any[]>([]);
  const [depts, setDepts] = useState<Dept[]>([]);
  const [selected, setSelected] = useState<Actor | null>(null);
  const [room, setRoom] = useState<Room | null>(null);
  const [tick, setTick] = useState(0);
  const [rooms, setRooms] = useState<Room[]>([]);

  const load = useCallback(async () => {
    try {
      const [a, s, c] = await Promise.all([api.agents(), api.sessions(), api.company().catch(() => null)]);
      setAgents(a.agents || []);
      setSessions(s.sessions || []);
      const list: Dept[] = (c?.company?.departments || []).map((d: any) =>
        typeof d === "string" ? { slug: d, name: d } : { slug: d.slug, name: d.name || d.slug },
      );
      setDepts(list);
      setTick((n) => n + 1);
    } catch {
      /* the login screen handles auth; the world just stays empty */
    }
  }, []);

  useEffect(() => {
    load();
    const timer = setInterval(load, 20_000);
    return () => clearInterval(timer);
  }, [load]);

  // rebuild the world whenever the data changes
  useEffect(() => {
    const world = buildWorld(depts, agents, sessions);
    worldRef.current = world;
    const bg = document.createElement("canvas");
    bg.width = W;
    bg.height = H;
    const bctx = bg.getContext("2d");
    if (bctx) paintStatic(bctx, world);
    bgRef.current = bg;
    setRooms(world.rooms);
  }, [depts, agents, sessions, tick]);

  // animation loop
  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    ctx.imageSmoothingEnabled = false;
    let raf = 0;
    let last = performance.now();
    let elapsed = 0;
    const frame = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      elapsed += dt;
      const world = worldRef.current;
      if (world) {
        step(world, dt);
        if (bgRef.current) ctx.drawImage(bgRef.current, 0, 0);
        paintActors(ctx, world, elapsed, selected?.slug);
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [selected]);

  const live = useMemo<Live[]>(
    () =>
      sessions
        .filter((s) => ["running", "in_progress", "queued"].includes(String(s.status)))
        .map((s) => ({ slug: s.agent_slug || s.agent || "", status: String(s.status), task: s.task_title || s.title || s.id })),
    [sessions],
  );

  const onClick = (event: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    const world = worldRef.current;
    if (!canvas || !world) return;
    const rect = canvas.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * W;
    const y = ((event.clientY - rect.top) / rect.height) * H;
    const hit = hitTest(world, x, y);
    if (hit?.kind === "agent") {
      setSelected(hit.actor);
      setRoom(null);
    } else if (hit?.kind === "room") {
      setRoom(hit.room);
      setSelected(null);
    } else {
      setSelected(null);
      setRoom(null);
    }
  };

  const roomAgents = room ? agents.filter((a) => a.department === room.slug) : [];

  if (backdrop) {
    return (
      <div className="mv mv-backdrop" aria-hidden="true">
        <div className="mv-stage">
          <div className="mv-frame">
            <canvas ref={canvasRef} width={W} height={H} className="mv-canvas" />
            <div className="mv-labels">
              {rooms.map((r) => (
                <span key={r.slug} className="mv-room" style={{ left: `${(r.x / W) * 100}%`, top: `${(r.y / H) * 100}%` }}>
                  {r.label}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mv">
      <header className="mv-top">
        <div className="mv-brand">
          <span className="mv-mark">E</span>
          <div>
            <strong>EGYTRONIC</strong>
            <small>{locale === "ar" ? "الشركة كمكان" : "the company as a place"}</small>
          </div>
        </div>
        <div className="mv-stats">
          <span className="mv-chip">{agents.length} {locale === "ar" ? "وكيل" : "agents"}</span>
          <span className="mv-chip hot">{live.length} {locale === "ar" ? "شغّال الآن" : "working"}</span>
          <span className="mv-chip">{depts.length || "—"} {locale === "ar" ? "قسم" : "depts"}</span>
        </div>
        <div className="mv-actions">
          <button className="mv-btn" onClick={() => nav("/office")}>{locale === "ar" ? "عرض الأقسام" : "Departments"}</button>
          <button className="mv-btn ghost" onClick={() => nav("/overview")}>{locale === "ar" ? "الواجهة الكلاسيكية" : "Classic UI"}</button>
        </div>
      </header>

      <div className="mv-stage">
        <div className="mv-frame">
          <canvas ref={canvasRef} width={W} height={H} onClick={onClick} className="mv-canvas" />
          <div className="mv-labels">
            {rooms.map((r) => (
              <span
                key={r.slug}
                className={`mv-room${room?.slug === r.slug ? " on" : ""}`}
                style={{ left: `${(r.x / W) * 100}%`, top: `${(r.y / H) * 100}%` }}
                onClick={() => {
                  setRoom(r);
                  setSelected(null);
                }}
              >
                {r.label}
              </span>
            ))}
          </div>
          <div className="mv-scan" />
        </div>
        <p className="mv-hint mono">
          {locale === "ar"
            ? "اضغط على أي شخص لتعرف شغّاله على إيه — الغرفة بتتنور لما فيها شغل"
            : "Click a person to see what they are on — a room lights up while it works"}
        </p>
      </div>

      {(selected || room) && (
        <aside className="mv-panel">
          {selected && (
            <>
              <div className="mv-panel-head">
                <span className="mv-dot" style={{ background: selected.color }} />
                <div>
                  <strong>{selected.name}</strong>
                  <small className="mono">{selected.slug}</small>
                </div>
              </div>
              <p className="mv-role">{selected.role}</p>
              <div className="mv-row">
                <span className="mv-k">{locale === "ar" ? "الحالة" : "state"}</span>
                <span className={`mv-v${selected.working ? " hot" : ""}`}>
                  {selected.working ? (locale === "ar" ? "شغّال" : "working") : (locale === "ar" ? "متاح" : "idle")}
                </span>
              </div>
              {selected.task && (
                <div className="mv-row">
                  <span className="mv-k">{locale === "ar" ? "المهمة" : "task"}</span>
                  <span className="mv-v">{selected.task.slice(0, 90)}</span>
                </div>
              )}
              <div className="mv-row">
                <span className="mv-k">{locale === "ar" ? "القسم" : "dept"}</span>
                <span className="mv-v mono">{selected.room.slug}</span>
              </div>
              <div className="mv-panel-actions">
                <button className="mv-btn" onClick={() => nav(`/agents?focus=${selected.slug}`)}>{locale === "ar" ? "ملف الوكيل" : "Agent"}</button>
                <button className="mv-btn ghost" onClick={() => nav("/sessions")}>{locale === "ar" ? "الجلسات" : "Sessions"}</button>
              </div>
            </>
          )}
          {room && (
            <>
              <div className="mv-panel-head">
                <span className="mv-dot" />
                <div>
                  <strong>{room.label}</strong>
                  <small className="mono">{room.slug}</small>
                </div>
              </div>
              <div className="mv-list">
                {roomAgents.map((a) => {
                  const busy = live.some((l) => l.slug === a.slug);
                  return (
                    <button key={a.slug} className="mv-item" onClick={() => nav(`/agents?focus=${a.slug}`)}>
                      <span className={`mv-dot${busy ? " hot" : ""}`} />
                      <span>{a.name_ar || a.name_en || a.slug}</span>
                      <small className="mono">{busy ? "busy" : "idle"}</small>
                    </button>
                  );
                })}
                {!roomAgents.length && <p className="mv-empty">{locale === "ar" ? "لا وكلاء في هذا القسم." : "No agents in this department."}</p>}
              </div>
            </>
          )}
          <button className="mv-close" onClick={() => { setSelected(null); setRoom(null); }}>×</button>
        </aside>
      )}

      <nav className="mv-dock">
        {[
          ["/chat", t("chat")],
          ["/tasks", t("kanban")],
          ["/sessions", t("sessions")],
          ["/approvals", t("approvals")],
          ["/skills", t("skills")],
          ["/connectors", t("connectors")],
          ["/triggers", t("triggers")],
          ["/integrations", t("integrations")],
        ].map(([to, label]) => (
          <button key={to} className="mv-door" onClick={() => nav(to)}>
            {label}
          </button>
        ))}
      </nav>
    </div>
  );
}
