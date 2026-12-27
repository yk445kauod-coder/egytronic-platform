import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { useI18n } from "../i18n";

const PATHS: Record<string, string> = {
  overview: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  chat: "M4 4h16v12H8l-4 4z",
  agents: "M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM2 20c0-3.3 2.7-6 6-6s6 2.7 6 6M17 11a2.5 2.5 0 1 0 0-5M22 20c0-2.6-1.6-4.8-4-5.6",
  kanban: "M4 4h4v16H4zM10 4h4v10h-4zM16 4h4v13h-4z",
  sessions: "M4 5h16v12H4zM8 21h8M12 17v4",
  outcomes: "M12 3v3M12 18v3M3 12h3M18 12h3M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z",
  approvals: "M4 4h16v16H4zM8 12l3 3 5-6",
  audit: "M5 3h11l3 3v15H5zM8 9h8M8 13h8M8 17h5",
  skills: "M4 5a2 2 0 0 1 2-2h12v18H6a2 2 0 0 1-2-2zM8 7h8M8 11h8",
  connectors: "M9 3v6M15 3v6M6 9h12v4a6 6 0 0 1-12 0zM12 19v2",
  triggers: "M12 7v5l3 2M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z",
  swarms: "M12 3a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM5 17a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM19 17a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM12 7v6M12 13l-6 4M12 13l6 4",
  catalog: "M3 7l9-4 9 4-9 4zM3 7v10l9 4 9-4V7M12 11v10",
  site: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3c2.5 2.4 4 5.6 4 9s-1.5 6.6-4 9c-2.5-2.4-4-5.6-4-9s1.5-6.6 4-9z",
  settings: "M4 6h16M4 12h16M4 18h16M8 4v4M16 10v4M10 16v4",
  logout: "M14 4h5v16h-5M10 8l-4 4 4 4M6 12h9",
  plus: "M12 5v14M5 12h14",
  refresh: "M20 11a8 8 0 1 0-2.3 6.7M20 5v6h-6",
  send: "M4 20l16-8L4 4v6l10 2-10 2z",
  check: "M5 13l4 4L19 7",
  x: "M6 6l12 12M18 6L6 18",
  play: "M7 4l13 8-13 8z",
  external: "M14 4h6v6M20 4l-9 9M18 14v6H4V6h6",
  copy: "M9 9h11v11H9zM4 15V4h11",
  key: "M14 7a4 4 0 1 1-3.5 5.9L4 19.4V21H3v-3l7-7A4 4 0 0 1 14 7z",
};

export function Icon({ name, size = 15 }: { name: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="square" strokeLinejoin="miter" aria-hidden="true">
      <path d={PATHS[name] || PATHS.overview} />
    </svg>
  );
}

export function Badge({ tone, children, dot = true }: { tone?: "ok" | "run" | "warn" | "err" | "info" | string; children: ReactNode; dot?: boolean }) {
  return (
    <span className={`badge ${tone || ""}`}>
      {dot && <i className="dot" style={{ background: "currentColor" }} />}
      {children}
    </span>
  );
}

const STATUS_TONE: Record<string, string> = {
  done: "ok", completed: "ok", approved: "ok", active: "ok", verified: "ok",
  in_progress: "run", running: "run", queued: "run", verifying: "run", review: "warn",
  blocked: "err", failed: "err", rejected: "err",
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
          {typeof title === "string" ? <h2>{title}</h2> : title}
          <div className="spacer" />
          {right}
        </div>
      )}
      <div className={padded ? "panel-body" : ""}>{children}</div>
    </section>
  );
}

export function Stat({ label, value, foot, accent }: { label: string; value: ReactNode; foot?: string; accent?: boolean }) {
  return (
    <div className={`stat panel ${accent ? "accent" : ""}`}>
      <div className="label">{label}</div>
      <div className="value num">{value}</div>
      {foot && <div className="foot">{foot}</div>}
    </div>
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

export function Empty({ label }: { label?: string }) {
  const { t } = useI18n();
  return (
    <div className="empty">
      <span className="mono">∅</span>
      {label || t("empty")}
    </div>
  );
}

export function Modal({ title, onClose, children, footer }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="modal-bg" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-label={title}>
        <div className="modal-head">
          <h3>{title}</h3>
          <div className="spacer" style={{ flex: 1 }} />
          <button className="btn ghost sm" onClick={onClose} aria-label="close">
            <Icon name="x" size={13} />
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="panel-head" style={{ borderBottom: "none", borderTop: "1px solid var(--line)" }}>{footer}</div>}
      </div>
    </div>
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
      {toasts.map((toast) => (
        <div key={toast.id} className={`toast ${toast.error ? "err" : ""}`}>{toast.message}</div>
      ))}
    </ToastContext.Provider>
  );
}

export const useToast = () => useContext(ToastContext);

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="field">
      <span>{label}</span>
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
