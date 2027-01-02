import { Component, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { api, ApiError, clearKey, getKey, setKey } from "./api";
import { useI18n } from "./i18n";
import { Icon, Kbd, ToastProvider, useToast } from "./components/ui";
import Overview from "./pages/Overview";
import Build from "./pages/Build";
import Bookings from "./pages/Bookings";
import Clients from "./pages/Clients";
import Menu from "./pages/Menu";
import Studio from "./pages/Studio";
import Chat from "./pages/Chat";
import Catalog from "./pages/Catalog";
import Site from "./pages/Site";
import Settings from "./pages/Settings";
import Webby from "./pages/Webby";
import Integrations from "./pages/Integrations";
import Work from "./pages/Work";

export type OsState = any;

const NAV: { group: string; items: [string, string, string][] }[] = [
  { group: "nav.command", items: [["/overview", "overview", "overview"], ["/chat", "chat", "chat"], ["/site", "site", "site"], ["/bookings", "bookings", "kanban"], ["/clients", "clients", "crm"], ["/menu", "menu", "catalog"], ["/studio", "studio", "spark"]] },
  { group: "nav.work", items: [["/work", "work", "kanban"], ["/webby", "webby", "webby"], ["/catalog", "catalog", "catalog"], ] },
  { group: "nav.govern", items: [] },
  { group: "nav.library", items: [["/catalog", "catalog", "catalog"], ] },
  { group: "nav.system", items: [["/integrations", "integrations", "integrations"], ["/settings", "settings", "settings"]] },
];

const TITLES: Record<string, string> = {
  "/": "overview", "/overview": "overview", "/chat": "chat",
  "/site": "site", "/settings": "settings", "/webby": "webby", "/channels": "channels",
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
  // Public, and the only thing this screen needs from the API: how big the
  // company actually is.
  const [counts, setCounts] = useState<{ agents: number; templates: number } | null>(null);
  useEffect(() => {
    fetch("/api/health")
      .then((r) => r.json())
      .then((d) => d?.counts && setCounts(d.counts))
      .catch(() => {});
  }, []);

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
            <span className="chip">{counts ? `${counts.agents} ${locale === "ar" ? "وكيل" : "agents"}` : "agents"}</span>
            <span className="chip">{counts ? `${counts.templates} ${locale === "ar" ? "قالب" : "templates"}` : "templates"}</span>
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
  const nav = useNavigate();
  const [palette, setPalette] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setPalette((p) => !p); }
      if (e.altKey && e.key.toLowerCase() === "l") { e.preventDefault(); toggle(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggle]);

  const key = "/" + (location.pathname.split("/")[1] || "");
  const title = t(TITLES[key] || "overview");

  return (
    <div className="mv-shell">

      <section className="mv-roomview" key={location.pathname}>
        <header className="mv-rv-head">
          <button className="mv-btn ghost" onClick={() => nav("/")} title={t("office")}>
            ← {t("office")}
          </button>
          <div className="mv-rv-title">
            <span className="mono tiny dim">{location.pathname}</span>
            <strong>{title}</strong>
          </div>
          <div className="mv-rv-actions">
            <span className="mv-chip">{state ? t("connected") : t("offline")}</span>
            <button className="mv-btn ghost" onClick={toggle}>{locale === "ar" ? "English" : "العربية"}</button>
            <button className="mv-btn ghost" onClick={() => setPalette(true)}>⌘K</button>
          </div>
        </header>
        <div className="mv-rv-body">{children}</div>
      </section>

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

  return (
    <Shell state={state} refresh={refresh}>
      <Routes>
        <Route path="/" element={<Build />} />
        <Route path="/build" element={<Build />} />
        <Route path="/bookings" element={<Bookings />} />
        <Route path="/clients" element={<Clients />} />
        <Route path="/menu" element={<Menu />} />
        <Route path="/studio" element={<Studio />} />
        <Route path="/overview" element={<Overview ctx={ctx} />} />
        <Route path="/chat" element={<Chat ctx={ctx} />} />
        <Route path="/catalog" element={<Catalog ctx={ctx} />} />
        <Route path="/site" element={<Site />} />
        <Route path="/settings" element={<Settings ctx={ctx} />} />
        <Route path="/work" element={<Work />} />
        <Route path="/webby" element={<Webby />} />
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