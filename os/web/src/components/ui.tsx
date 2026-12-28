import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import {
  Activity, AlertTriangle, ArrowUpRight, BookOpen, Boxes, Brain, Check, CheckCheck, Circle,
  ClipboardList, Clock, Copy, Cpu, FileText, GitBranch, Globe, Inbox, Key, LayoutDashboard,
  ListChecks, LogOut, MessageSquare, Network, Package, Play, Plus, RefreshCw, Send, Settings,
  Menu, Search, ShieldCheck, Sparkles, Target, Users, X, Zap, Hammer, AtSign, BookMarked,
  Plug, Rocket, FileCode,
} from "lucide-react";
import { useI18n } from "../i18n";

const ICONS: Record<string, any> = {
  overview: LayoutDashboard, chat: MessageSquare, agents: Users, kanban: ListChecks,
  sessions: Activity, outcomes: Target, approvals: ShieldCheck, audit: FileText,
  skills: BookOpen, connectors: Network, triggers: Zap, swarms: GitBranch,
  catalog: Package, site: Globe, settings: Settings, logout: LogOut, plus: Plus,
  refresh: RefreshCw, send: Send, check: Check, x: X, play: Play, external: ArrowUpRight,
  copy: Copy, key: Key, inbox: Inbox, cpu: Cpu, brain: Brain, boxes: Boxes,
  clock: Clock, sparkles: Sparkles, checkCheck: CheckCheck, alert: AlertTriangle,
  clipboard: ClipboardList, circle: Circle, search: Search, menu: Menu,
  webby: Hammer, channels: AtSign, docs: BookMarked, integrations: Plug, bolt: Zap,
  file: FileCode, open: ArrowUpRight, crm: Rocket,
};

export function Icon({ name, size = 15, className = "" }: { name: string; size?: number; className?: string }) {
  const Cmp = ICONS[name] || Circle;
  return <Cmp size={size} strokeWidth={1.9} className={className} aria-hidden />;
}

export function Avatar({ label, size = "sm", accent = false }: { label: string; size?: "sm" | "lg"; accent?: boolean }) {
  const text = (label || "?").trim().slice(0, 2).toUpperCase();
  return <span className={`avatar ${size === "lg" ? "lg" : ""} ${accent ? "accent" : ""}`}>{text}</span>;
}

export function Badge({ tone, children, dot = true }: { tone?: string; children: ReactNode; dot?: boolean }) {
  return <span className={`badge ${tone || ""}`} style={dot ? undefined : { paddingInlineStart: 7 }}>{children}</span>;
}

const STATUS_TONE: Record<string, string> = {
  done: "ok", completed: "ok", approved: "ok", active: "ok", verified: "ok", online: "ok",
  in_progress: "run", running: "run", queued: "run", verifying: "run", review: "warn",
  blocked: "err", failed: "err", rejected: "err", offline: "err",
  todo: "info", pending: "warn", draft: "",
};

export function StatusBadge({ status }: { status: string }) {
  const { t } = useI18n();
  return <Badge tone={STATUS_TONE[status] ?? ""}>{t(status)}</Badge>;
}

export function Panel({ title, right, children, padded = true, className = "" }: { title?: ReactNode; right?: ReactNode; children: ReactNode; padded?: boolean; className?: string }) {
  return (
    <section className={`panel ${className}`}>
      {(title || right) && (
        <div className="panel-head">
          {typeof title === "string" ? <h3>{title}</h3> : title}
          {right && <div className="right">{right}</div>}
        </div>
      )}
      <div className={padded ? "panel-body" : ""}>{children}</div>
    </section>
  );
}

export function PageHead({ kicker, title, lead, actions }: { kicker?: string; title: ReactNode; lead?: string; actions?: ReactNode }) {
  return (
    <header className="page-head">
      <div style={{ minWidth: 0 }}>
        {kicker && <div className="kicker">{kicker}</div>}
        <h2>{title}</h2>
        {lead && <p>{lead}</p>}
      </div>
      {actions && <div className="btn-row" style={{ marginInlineStart: "auto" }}>{actions}</div>}
    </header>
  );
}

function useCountUp(target: number, duration = 700) {
  const [value, setValue] = useState(0);
  const from = useRef(0);
  useEffect(() => {
    const start = performance.now();
    const origin = from.current;
    let raf = 0;
    const step = (now: number) => {
      const p = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      setValue(Math.round(origin + (target - origin) * eased));
      if (p < 1) raf = requestAnimationFrame(step);
      else from.current = target;
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, duration]);
  return value;
}

export function Stat({ label, value, note, foot, tone, accent }: { label: string; value: ReactNode; note?: string; foot?: string; tone?: string; accent?: boolean }) {
  const numeric = typeof value === "number" ? value : null;
  const shown = useCountUp(numeric ?? 0);
  const cls = tone ? tone : accent ? "accent" : "";
  return (
    <motion.div className={`stat ${cls}`} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.28, ease: [0.2, 0, 0, 1] }}>
      <div className="label">{label}</div>
      <div className="value">{numeric !== null ? shown.toLocaleString("en-US") : value}</div>
      {(note || foot) && <div className="note">{note || foot}</div>}
    </motion.div>
  );
}

export function Loading({ label }: { label?: string }) {
  const { t } = useI18n();
  return (
    <div className="loading">
      <i className="spin" />
      {label || t("loading")}
    </div>
  );
}

export function Empty({ label, children }: { label?: string; children?: ReactNode }) {
  const { t } = useI18n();
  return (
    <div className="empty">
      <span className="mono">∅</span>
      {children || label || t("empty")}
    </div>
  );
}

export function Modal({ title, onClose, children, footer }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return createPortal(
    <div className="modal-bg" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <motion.div className="modal" role="dialog" aria-label={title} initial={{ opacity: 0, y: 12, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: 0.22, ease: [0.2, 0, 0, 1] }}>
        <div className="modal-head">
          <h3>{title}</h3>
          <div className="spacer" />
          <button className="btn ghost sm" onClick={onClose} aria-label="close"><Icon name="x" size={13} /></button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="foot">{footer}</div>}
      </motion.div>
    </div>,
    document.body,
  );
}

export function Drawer({ title, onClose, children, footer }: { title: ReactNode; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  return createPortal(
    <>
      <div className="modal-bg" onMouseDown={(e) => e.target === e.currentTarget && onClose()} />
      <aside className="drawer">
        <div className="modal-head">
          <h3>{title}</h3>
          <div className="spacer" />
          <button className="btn ghost sm" onClick={onClose} aria-label="close"><Icon name="x" size={13} /></button>
        </div>
        <div className="modal-body" style={{ flex: 1 }}>{children}</div>
        {footer && <div className="foot">{footer}</div>}
      </aside>
    </>,
    document.body,
  );
}

export function Tabs({ value, options, onChange }: { value: string; options: [string, string][]; onChange: (v: string) => void }) {
  return (
    <div className="tabs" role="tablist">
      {options.map(([key, label]) => (
        <button key={key} role="tab" aria-selected={value === key} className={value === key ? "on" : ""} onClick={() => onChange(key)}>{label}</button>
      ))}
    </div>
  );
}

export function Meter({ value, max = 100, tone }: { value: number; max?: number; tone?: string }) {
  const pct = Math.max(0, Math.min(100, (value / Math.max(1, max)) * 100));
  return (
    <div className="meter">
      <motion.span initial={{ width: 0 }} animate={{ width: `${pct}%` }} transition={{ duration: 0.6, ease: [0.2, 0, 0, 1] }} style={tone ? { background: tone } : undefined} />
    </div>
  );
}

export function Bars({ data, height = 132 }: { data: { day: string; hits: number }[]; height?: number }) {
  const max = Math.max(1, ...data.map((d) => d.hits));
  return (
    <div className="bars" style={{ height }}>
      {data.map((d, i) => (
        <div key={d.day} title={`${d.day} · ${d.hits}`}>
          <motion.i
            initial={{ height: 0 }}
            animate={{ height: `${Math.max(2, (d.hits / max) * 100)}%` }}
            transition={{ duration: 0.5, delay: i * 0.02, ease: [0.2, 0, 0, 1] }}
            style={d.hits ? { background: "var(--accent)" } : undefined}
          />
        </div>
      ))}
    </div>
  );
}

export function CopyButton({ value, label = "copy" }: { value: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      className="btn ghost sm"
      onClick={async () => {
        await navigator.clipboard.writeText(value);
        setDone(true);
        setTimeout(() => setDone(false), 1400);
      }}
    >
      <Icon name={done ? "check" : "copy"} size={12} /> {label}
    </button>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd
      style={{
        fontFamily: "var(--font-mono)",
        fontSize: 10,
        padding: "1px 5px",
        borderRadius: 4,
        border: "1px solid var(--border)",
        background: "var(--surface-2)",
        color: "var(--fg-muted)",
      }}
    >
      {children}
    </kbd>
  );
}

type ToastCtx = { push: (message: string, error?: boolean) => void };
const ToastContext = createContext<ToastCtx>({ push: () => {} });

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<{ id: number; message: string; error: boolean }[]>([]);
  const push = useCallback((message: string, error = false) => {
    const id = Date.now() + Math.random();
    setToasts((all) => [...all, { id, message, error }]);
    setTimeout(() => setToasts((all) => all.filter((x) => x.id !== id)), 4200);
  }, []);
  const value = useMemo(() => ({ push }), [push]);
  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="toasts">
        <AnimatePresence>
          {toasts.map((toast) => (
            <motion.div
              key={toast.id}
              className={`toast ${toast.error ? "err" : ""}`}
              initial={{ opacity: 0, y: 10, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 6, scale: 0.98 }}
              transition={{ duration: 0.2, ease: [0.2, 0, 0, 1] }}
            >
              <Icon name={toast.error ? "alert" : "check"} size={13} />
              {toast.message}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
}

export const useToast = () => useContext(ToastContext);

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="field">
      <span className="label">{label}</span>
      {children}
    </label>
  );
}

export function timeAgo(value?: string | null): string {
  if (!value) return "—";
  const then = new Date(value.includes("T") ? value : value.replace(" ", "T") + "Z").getTime();
  const diff = Date.now() - then;
  if (Number.isNaN(diff)) return value;
  const mins = Math.round(diff / 60000);
  if (mins < 1) return "now";
  if (mins < 60) return `${mins}m`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h`;
  return `${Math.round(hours / 24)}d`;
}

export const DEPT_AR: Record<string, string> = {
  leadership: "القيادة", product: "المنتج", engineering: "الهندسة", operations: "التشغيل",
  design: "التصميم", marketing: "التسويق", sales: "المبيعات", support: "الدعم",
  finance: "المالية", data: "البيانات", people: "الموارد", quality: "الجودة", general: "عام",
};
