import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { NavLink, Route, Routes, useLocation } from "react-router-dom";
import { api, ApiError, clearKey, getKey, setKey } from "./api";
import { useI18n } from "./i18n";
import { Icon, ToastProvider, useToast } from "./components/ui";
import Overview from "./pages/Overview";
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

export type OsState = any;

const NAV: { group: string; items: [string, string, string][] }[] = [
  { group: "nav.command", items: [["/", "overview", "overview"], ["/chat", "chat", "chat"], ["/site", "site", "site"]] },
  { group: "nav.work", items: [["/agents", "agents", "agents"], ["/tasks", "kanban", "kanban"], ["/sessions", "sessions", "sessions"], ["/swarms", "swarms", "swarms"]] },
  { group: "nav.govern", items: [["/outcomes", "outcomes", "outcomes"], ["/approvals", "approvals", "approvals"], ["/audit", "audit", "audit"]] },
  { group: "nav.library", items: [["/skills", "skills", "skills"], ["/connectors", "connectors", "connectors"], ["/triggers", "triggers", "triggers"], ["/catalog", "catalog", "catalog"]] },
  { group: "nav.system", items: [["/settings", "settings", "settings"]] },
];

const TITLES: Record<string, string> = {
  "/": "overview",
  "/chat": "chat",
  "/agents": "agents",
  "/tasks": "kanban",
  "/sessions": "sessions",
  "/swarms": "swarms",
  "/outcomes": "outcomes",
  "/approvals": "approvals",
  "/audit": "audit",
  "/skills": "skills",
  "/connectors": "connectors",
  "/triggers": "triggers",
  "/catalog": "catalog",
  "/site": "site",
  "/settings": "settings",
};

function Login({ onDone }: { onDone: () => void }) {
  const { t } = useI18n();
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
      <aside className="aside">
        <div>
          <div className="brand-mark">
            <div className="brand-glyph" />
            <div className="brand-name">EGYTRONIC<span>OS</span></div>
          </div>
          <h1>
            {t("overviewTitle").split("،")[0]}
            <br />
            <span>Egytronic OS</span>
          </h1>
          <p className="muted" style={{ maxWidth: "38ch" }}>{t("overviewLead")}</p>
        </div>
        <div className="spec-list">
          <div><b>17</b> agent · 12 departments</div>
          <div><b>77</b> verified templates · 43 sellable products</div>
          <div><b>0</b> Docker · <b>0</b> paid services</div>
          <div>{t("poweredBy")}</div>
        </div>
      </aside>
      <div className="form">
        <div className="brand-sub" style={{ marginBottom: 20 }}>EGYTRONIC / OS</div>
        <h2>{t("loginTitle")}</h2>
        <p>{t("loginSub")}</p>
        <form onSubmit={submit}>
          <label className="field">
            <span>{t("apiKey")}</span>
            <input type="password" value={value} onChange={(e) => setValue(e.target.value)} placeholder="eos_••••••••" autoFocus />
          </label>
          {error && <div className="badge err" style={{ marginBottom: 12 }}>{error}</div>}
          <button className="btn primary" type="submit" disabled={busy || !value.trim()} style={{ width: "100%", padding: "10px 14px" }}>
            {busy ? <i className="spin" /> : <Icon name="key" />} {t("enter")}
          </button>
        </form>
        <div className="dim small" style={{ marginTop: 18 }}>
          {t("permissionsHint")}
        </div>
      </div>
    </div>
  );
}

function Clock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);
  return <span className="clock">{now.toLocaleTimeString("en-GB")} · UTC{(-now.getTimezoneOffset() / 60 >= 0 ? "+" : "") + -now.getTimezoneOffset() / 60}</span>;
}

function Shell({ state, refresh, children }: { state: OsState; refresh: () => void; children: ReactNode }) {
  const { t, toggle, locale } = useI18n();
  const location = useLocation();
  const counts: Record<string, number> = {
    approvals: state?.counts?.approvals_pending ?? 0,
    kanban: state?.counts?.tasks_open ?? 0,
    sessions: state?.counts?.sessions_live ?? 0,
    agents: state?.counts?.agents ?? 0,
  };
  const key = location.pathname.startsWith("/agents/") ? "/agents" : location.pathname;
  const title = t(TITLES[key] || "overview");

  return (
    <div className="shell">
      <nav className="rail">
        <div className="brand">
          <div className="brand-mark">
            <div className="brand-glyph" />
            <div className="brand-name">EGYTRONIC<span>OS</span></div>
          </div>
          <div className="brand-sub">{t("brand.sub")}</div>
        </div>
        <div className="nav">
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
            <span className="dim">{(state?.model_chain || []).length || 4}×</span>
          </div>
          <button className="btn ghost sm" onClick={toggle} style={{ justifyContent: "space-between" }}>
            {locale === "ar" ? "English" : "العربية"} <span className="mono dim">⌥L</span>
          </button>
        </div>
      </nav>
      <div className="main">
        <header className="topbar">
          <span className="crumb">EGYTRONIC / {t(TITLES[key] || "overview").toUpperCase()}</span>
          <h1>{title}</h1>
          <div className="spacer" />
          <Clock />
          <button className="btn ghost sm" onClick={refresh} title={t("refresh")}><Icon name="refresh" size={13} /></button>
          <button className="btn ghost sm" onClick={() => { clearKey(); location.pathname !== "/" && (window.location.href = "/"); window.location.reload(); }} title={t("logout")}>
            <Icon name="logout" size={13} />
          </button>
        </header>
        <main className="page">{children}</main>
      </div>
    </div>
  );
}

function App() {
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [state, setState] = useState<OsState>(null);
  const { push } = useToast();

  const refresh = useCallback(async () => {
    try {
      const data = await api.state();
      setState(data);
      setAuthed(true);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setAuthed(false);
      } else {
        push((err as Error).message, true);
      }
    }
  }, [push]);

  useEffect(() => {
    if (getKey()) refresh();
    else setAuthed(false);
  }, [refresh]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey && (e.key === "l" || e.key === "L")) {
        e.preventDefault();
        document.querySelector<HTMLButtonElement>(".rail-foot .btn")?.click();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const ctx = useMemo(() => ({ state, refresh, push }), [state, refresh, push]);

  if (authed === null) {
    return <div className="loading" style={{ minHeight: "100vh", justifyContent: "center" }}><i className="spin" /> EGYTRONIC OS</div>;
  }
  if (!authed) return <Login onDone={() => { refresh(); }} />;

  return (
    <Shell state={state} refresh={refresh}>
      <Routes>
        <Route path="/" element={<Overview ctx={ctx} />} />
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
        <Route path="/swarms" element={<Swarms ctx={ctx} />} />
        <Route path="/catalog" element={<Catalog ctx={ctx} />} />
        <Route path="/site" element={<Site />} />
        <Route path="/settings" element={<Settings ctx={ctx} />} />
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
