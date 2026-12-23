// Console formatting: escaping, numbers, currency and timestamps.
// Anything that reads the clock takes it as an argument, so the output is testable.

export const esc = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);

export const num = (n) => Number(n || 0).toLocaleString("en-US");
export const egp = (n) => `${num(n)} <small>ج.م</small>`;

// D1 hands back "2026-12-20 18:04:00" in UTC with no zone; without the Z the
// browser would read it as local time and every timestamp would drift.
export const asDate = (value) => {
  if (!value) return null;
  const iso = String(value).includes("T") ? value : String(value).replace(" ", "T") + "Z";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
};

export const dateLabel = (value) => {
  const d = asDate(value);
  if (!d) return "";
  return d.toLocaleDateString("ar-EG-u-nu-latn", { day: "numeric", month: "short" });
};

export const ago = (value, now = Date.now()) => {
  const d = asDate(value);
  if (!d) return "";
  const mins = Math.round((now - d.getTime()) / 60000);
  if (mins < 1) return "الآن";
  if (mins < 60) return `قبل ${mins} دقيقة`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `قبل ${hours} ساعة`;
  const days = Math.round(hours / 24);
  if (days < 30) return `قبل ${days} يوم`;
  return dateLabel(value);
};

export const daysBetween = (value, now = Date.now()) => {
  const d = asDate(value);
  return d ? Math.floor((now - d.getTime()) / 86400000) : 0;
};

export const todayKey = (now = new Date()) => now.toISOString().slice(0, 10);

export const isLate = (task, today = todayKey()) =>
  Boolean(task.due_at) && String(task.due_at).slice(0, 10) < today && task.status !== "done";

export const isToday = (task, today = todayKey()) =>
  Boolean(task.due_at) && String(task.due_at).slice(0, 10) === today && task.status !== "done";

export const initials = (name) => String(name || "?").trim().charAt(0).toUpperCase();
