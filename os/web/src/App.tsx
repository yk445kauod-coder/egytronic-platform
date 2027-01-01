import { Component, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { NavLink, Route, Routes, useLocation } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { api, ApiError, clearKey, getKey, setKey } from "./api";
import { useI18n } from "./i18n";
import { Icon, Kbd, ToastProvider, useToast } from "./components/ui";
import Overview from "./pages/Overview";
import Office from "./pages/Office";
import World from "./metaverse/World";
import Chat from "./pages/Chat";
import Agents from "./pages/Agents";
import Kanban from "./pages/Kanban";
import Sessions from "./pages/Sessions";
import Outcomes from "./pages/Outcomes";
import Approvals from "./pages/Approvals";
import Audit from "./pages/Audit";
import Skills from "./pages/Skills";
import Connectors from "./pages/Connectors";
import Triggers from "./pages/Triggers";
import Swarms from "./pages/Swarms";
import Catalog from "./pages/Catalog";
import Site from "./pages/Site";
import Settings from "./pages/Settings";
import Webby from "./pages/Webby";
import Channels from "./pages/Channels";
import CRM from "./pages/CRM";
import Docs from "./pages/Docs";
import Integrations from "./pages/Integrations";

export type OsState = any;

const NAV: { group: string; items: [string, string, string][] }[] = [
  { group: "nav.command", items: [["/overview", "overview", "overview"], ["/chat", "chat", "chat"], ["/crm", "crm", "crm"], ["/site", "site", "site"]] },
  { group: "nav.work", items: [["/office", "office", "office"], ["/webby", "webby", "webby"], ["/agents", "agents", "agents"], ["/tasks", "kanban", "kanban"], ["/sessions", "sessions", "sessions"], ["/swarms", "swarms", "swarms"], ["/channels", "channels", "channels"]] },
  { group: "nav.govern", items: [["/outcomes", "outcomes", "outcomes"], ["/approvals", "approvals", "approvals"], ["/audit", "audit", "audit"]] },
  { group: "nav.library", items: [["/skills", "skills", "skills"], ["/connectors", "connectors", "connectors"], ["/triggers", "triggers", "triggers"], ["/catalog", "catalog", "catalog"], ["/docs", "docs", "docs"]] },
  { group: "nav.system", items: [["/integrations", "integrations", "integrations"], ["/settings", "settings", "settings"]] },
];

const TITLES: Record<string, string> = {
  "/": "overview", "/overview": "overview", "/chat": "chat", "/agents": "agents", "/tasks": "kanban", "/sessions": "sessions",
  "/swarms": "swarms", "/outcomes": "outcomes", "/approvals": "approvals", "/audit": "audit",
  "/skills": "skills", "/connectors": "connectors", "/triggers": "triggers", "/catalog": "catalog",
  "/site": "site", "/settings": "settings", "/webby": "webby", "/channels": "channels",
  "/office": "office", "/crm": "crm", "/docs": "docs", "/integrations": "integrations",
};

const ease = [0.2, 0, 0, 1] as const;

class Boundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="panel" style={{ padding: 18 }}>
        <div className="kicker">RENDER ERROR</div>
        <h2 style={{ fontSize: 16, marginBottom: 8 }}>{this.state.error.message}</h2>
        <pre className="code" style={{ whiteSpace: "pre-wrap", maxHeight: 320 }}>
          {String(this.state.error.stack || "")}
        </pre>
        <button className="btn mt" onClick={() => this.setState({ error: null })}>retry</button>
      </div>
    );
  }
}

function Clock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);
  return (
    <span className="clock">
      {now.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
    </span>
  );
}

function Brand() {
  return (
    <div className="brand-mark">
      <div className="brand-glyph" />
      <div>
        <div className="brand-name">EGYTRONIC<span>OS</span></div>
        <div className="brand-sub">company operating system</div>
      </div>
    </div>
  );
}

function Login({ onDone }: { onDone: () => void }) {
  const { t, locale } = useI18n();
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!value.trim()) return;
    setBusy(true);
    setError("");
    setKey(value);
    try {
      await api.state();
      onDone();
    } catch (err) {
      clearKey();
      setError(err instanceof ApiError && err.status === 401 ? t("wrongKey") : (err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="login">
      <motion.div className="login-card" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45, ease }}>
        <Brand />
        <h1>{locale === "ar" ? "دخول المالك" : "Owner access"}</h1>
        <p className="sub">
          {locale === "ar"
            ? "مفتاح واحد يفتح الشركة كلها: الوكلاء، المهام، الجلسات، الموقع والتحليلات."
            : "One key opens the whole company: agents, tasks, sessions, site and analytics."}
        </p>
        <form onSubmit={submit}>
          <div className="field-wrap">
            <Icon name="key" size={15} />
            <input
              type="password"
              value={value}
              autoFocus
              onChange={(e) => setValue(e.target.value)}
              placeholder="eos_…"
              spellCheck={false}
              autoComplete="off"
            />
          </div>
          {error && <div className="badge err" style={{ marginTop: 10 }}>{error}</div>}
          <button className="btn primary" type="submit" disabled={busy || !value.trim()}>
            {busy ? <i className="spin" /> : <Icon name="key" size={14} />}
            {busy ? (locale === "ar" ? "بيتحقق…" : "checking…") : locale === "ar" ? "افتح الشركة" : "Enter the company"}
          </button>
        </form>
        <div className="login-foot">
          <div className="row">intake → triage → outcome → tasks → sessions → verify → approve → audit</div>
          <div className="chips">
            <span className="chip">17 agents</span>
            <span className="chip">77 templates</span>
            <span className="chip">D1 · Cloudflare</span>
          </div>
        </div>
      </motion.div>
    </div>
  );
}

function Palette({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  const [q, setQ] = useState("");
  const [i, setI] = useState(0);
  const items = useMemo(
    () => NAV.flatMap((g) => g.items.map(([to, label, icon]) => ({ to, label, icon, group: g.group }))),
    []
  );
  const filtered = items.filter((it) => !q || t(it.label).includes(q) || it.to.includes(q) || t(it.group).includes(q));

  useEffect(() => setI(0), [q]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowDown") { e.preventDefault(); setI((n) => Math.min(filtered.length - 1, n + 1)); }
      if (e.key === "ArrowUp") { e.preventDefault(); setI((n) => Math.max(0, n - 1)); }
      if (e.key === "Enter" && filtered[i]) { window.location.assign(filtered[i].to); onClose(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [filtered, i, onClose]);

  return (
    <div className="modal-bg" onMouseDown={(e) => e.target === e.currentTarget && onClose()} style={{ alignItems: "flex-start" }}>
      <div className="palette">
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("search") + "…"} />
        <div className="list">
          {filtered.map((it, idx) => (
            <a key={it.to} href={it.to} className={`list-row ${idx === i ? "on" : ""}`} onMouseEnter={() => setI(idx)}>
              <Icon name={it.icon} size={14} />
              <span>{t(it.label)}</span>
              <span className="spacer" />
              <span className="idx">{it.to}</span>
            </a>
          ))}
          {filtered.length === 0 && <div className="empty">∅</div>}
        </div>
      </div>
    </div>
  );
}

function Shell({ state, refresh, children }: { state: OsState; refresh: () => void; children: ReactNode }) {
  const { t, locale, toggle } = useI18n();
  const location = useLocation();
  const [palette, setPalette] = useState(false);
  const [rail, setRail] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setPalette((p) => !p); }
      if (e.altKey && e.key.toLowerCase() === "l") { e.preventDefault(); toggle(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggle]);

  useEffect(() => { setRail(false); }, [location.pathname]);

  const key = "/" + (location.pathname.split("/")[1] || "");
  const title = t(TITLES[key] || "overview");
  const counts: Record<string, number> = {
    agents: state?.counts?.agents, tasks: state?.counts?.tasks_open, approvals: state?.counts?.approvals_pending,
  };

  return (
    <div className="shell">
      <div className={`rail-scrim ${rail ? "on" : ""}`} onClick={() => setRail(false)} aria-hidden="true" />
      <nav className={`rail ${rail ? "open" : ""}`} aria-hidden={!rail && undefined}>
        <div className="rail-head"><Brand /></div>
        <div className="rail-scroll">
          {NAV.map((group) => (
            <div key={group.group}>
              <div className="nav-group">{t(group.group)}</div>
              {group.items.map(([to, label, icon]) => (
                <NavLink key={to} to={to} end={to === "/"} className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}>
                  <Icon name={icon} />
                  <span>{t(label)}</span>
                  {counts[label] ? <span className="count">{counts[label]}</span> : null}
                </NavLink>
              ))}
            </div>
          ))}
        </div>
        <div className="rail-foot">
          <div className="health-row">
            <span>API / D1</span>
            <span className="flex center gap-s"><i className={`dot ${state ? "up" : "wait"}`} />{state ? t("connected") : t("offline")}</span>
          </div>
          <div className="health-row">
            <span>{t("modelChain")}</span>
            <span className="mono">{(state?.model_chain || []).length || 4}×</span>
          </div>
          <button className="btn ghost sm" onClick={toggle} style={{ justifyContent: "space-between" }}>
            {locale === "ar" ? "English" : "العربية"} <span className="mono dim">⌥L</span>
          </button>
        </div>
      </nav>

      <div className="main">
        <header className="topbar">
          <button
            className="btn ghost icon menu-btn"
            onClick={() => setRail(true)}
            aria-label="menu"
            aria-expanded={rail}
          >
            <Icon name="menu" size={18} />
          </button>
          <div>
            <div className="crumb">EGYTRONIC / {title.toUpperCase()}</div>
          </div>
          <div className="spacer" />
          <button className="btn ghost sm search-btn" onClick={() => setPalette(true)} style={{ gap: 8 }} aria-label={t("search")}>
            <Icon name="search" size={13} />
            <span className="mono tiny dim search-label">{t("search")}</span>
            <span className="search-kbd"><Kbd>⌘K</Kbd></span>
          </button>
          <Clock />
          <button className="btn ghost icon" onClick={refresh} title={t("refresh")}><Icon name="refresh" size={14} /></button>
          <button
            className="btn ghost icon"
            title={t("logout")}
            onClick={() => { clearKey(); window.location.href = "/"; window.location.reload(); }}
          >
            <Icon name="logout" size={14} />
          </button>
        </header>

        <main className="page">
          <AnimatePresence mode="wait">
            <motion.div
              key={location.pathname}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.22, ease }}
            >
              <Boundary key={location.pathname}>{children}</Boundary>
            </motion.div>
          </AnimatePresence>
        </main>
      </div>

      {palette && <Palette onClose={() => setPalette(false)} />}
    </div>
  );
}

function App() {
  const location = useLocation();
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [state, setState] = useState<OsState>(null);
  const { push } = useToast();

  const refresh = useCallback(async () => {
    try {
      const data = await api.state();
      setState(data);
      setAuthed(true);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) setAuthed(false);
      else push((err as Error).message, true);
    }
  }, [push]);

  useEffect(() => {
    if (getKey()) refresh();
    else setAuthed(false);
  }, [refresh]);

  const ctx = useMemo(() => ({ state, refresh, push }), [state, refresh, push]);

  if (authed === null) {
    return <div className="loading" style={{ minHeight: "100vh", justifyContent: "center" }}><i className="spin" /> EGYTRONIC OS</div>;
  }
  if (!authed) return <Login onDone={() => refresh()} />;

  if (location.pathname === "/") return <World />;

  return (
    <Shell state={state} refresh={refresh}>
      <Routes>
        <Route path="/overview" element={<Overview ctx={ctx} />} />
        <Route path="/chat" element={<Chat ctx={ctx} />} />
        <Route path="/agents" element={<Agents ctx={ctx} />} />
        <Route path="/agents/:slug" element={<Agents ctx={ctx} />} />
        <Route path="/tasks" element={<Kanban ctx={ctx} />} />
        <Route path="/sessions" element={<Sessions ctx={ctx} />} />
        <Route path="/outcomes" element={<Outcomes ctx={ctx} />} />
        <Route path="/approvals" element={<Approvals ctx={ctx} />} />
        <Route path="/audit" element={<Audit ctx={ctx} />} />
        <Route path="/skills" element={<Skills ctx={ctx} />} />
        <Route path="/connectors" element={<Connectors ctx={ctx} />} />
        <Route path="/triggers" element={<Triggers ctx={ctx} />} />
        <Route path="/office" element={<Office ctx={ctx} />} />
        <Route path="/swarms" element={<Swarms ctx={ctx} />} />
        <Route path="/catalog" element={<Catalog ctx={ctx} />} />
        <Route path="/site" element={<Site />} />
        <Route path="/settings" element={<Settings ctx={ctx} />} />
        <Route path="/webby" element={<Webby />} />
        <Route path="/channels" element={<Channels />} />
        <Route path="/crm" element={<CRM />} />
        <Route path="/docs" element={<Docs />} />
        <Route path="/integrations" element={<Integrations />} />
        <Route path="*" element={<Overview ctx={ctx} />} />
      </Routes>
    </Shell>
  );
}

export default function Root() {
  return (
    <ToastProvider>
      <App />
    </ToastProvider>
  );
}
