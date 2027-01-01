import { useEffect, useMemo, useState } from "react";
import { api } from "../api";

type Agent = { id: string; slug: string; name_ar: string; role: string; department: string; model: string };
type Task = {
  id: string; title: string; detail: string | null; status: string; priority: number;
  department: string | null; agent_id: string | null; session_id: string | null; created_at: string;
};
type Session = { id: string; status: string; agent_id: string | null; created_at: string; summary?: string };

const AR_STATUS: Record<string, string> = {
  open: "مفتوح",
  todo: "مستني",
  in_progress: "شغال",
  blocked: "متوقف",
  done: "خلص",
  failed: "فشل",
};
const AR_SESSION: Record<string, string> = {
  queued: "في الطابور",
  dispatched: "اتبعت",
  running: "بيشتغل",
  done: "خلص",
  failed: "فشل",
  cancelled: "اتلغى",
};
const statusColor = (s: string) =>
  s === "done" ? "#1f8a4c" : s === "failed" || s === "blocked" ? "#c0392b" : s === "in_progress" || s === "running" ? "#FF6A00" : "#666";

const when = (iso: string) => {
  const d = new Date(String(iso).replace(" ", "T") + (String(iso).includes("Z") ? "" : "Z"));
  const mins = Math.round((Date.now() - d.getTime()) / 60000);
  if (!Number.isFinite(mins)) return "";
  if (mins < 1) return "الآن";
  if (mins < 60) return `قبل ${mins} دقيقة`;
  if (mins < 1440) return `قبل ${Math.round(mins / 60)} ساعة`;
  return `قبل ${Math.round(mins / 1440)} يوم`;
};

export default function Work() {
  const [agents, setAgents] = useState<Agent[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [loop, setLoop] = useState<any>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [form, setForm] = useState({ agent: "", title: "", detail: "" });
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [approvals, setApprovals] = useState<any[]>([]);
  const [notes, setNotes] = useState<Record<string, string>>({});

  const load = async () => {
    try {
      setErr("");
      const [a, t, s, l, ap] = await Promise.all([
        api.agents(),
        api.tasks({ limit: "100" }),
        api.sessions(),
        api.loop(),
        api.approvals("pending"),
      ]);
      setAgents(a.agents || []);
      setTasks(t.tasks || []);
      setSessions(s.sessions || []);
      setLoop(l);
      setApprovals(ap.approvals || []);
      if (!form.agent && a.agents?.length) {
        const chef = a.agents.find((x: Agent) => x.slug === "chief-of-staff");
        setForm((f) => ({ ...f, agent: (chef || a.agents[0]).slug }));
      }
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  useEffect(() => {
    load();
    const t = setInterval(load, 20000);
    return () => clearInterval(t);
  }, []);

  const counts = useMemo(() => {
    const c = { in_progress: 0, open: 0, done: 0 };
    for (const t of tasks) {
      if (t.status === "in_progress") c.in_progress += 1;
      else if (t.status === "done") c.done += 1;
      else c.open += 1;
    }
    return c;
  }, [tasks]);

  const agentOf = (id: string | null) => agents.find((a) => a.id === id);

  const openTask = async (t: Task) => {
    if (open === t.id) {
      setOpen(null);
      return;
    }
    setOpen(t.id);
    if (!t.session_id || t.id in answers) return;
    try {
      const r: any = await api.session(t.session_id);
      setAnswers((a) => ({ ...a, [t.id]: r?.session?.result || "" }));
    } catch {
      setAnswers((a) => ({ ...a, [t.id]: "" }));
    }
  };

  const decide = async (id: string, decision: "approved" | "rejected") => {
    const note = (notes[id] || "").trim();
    if (decision === "rejected" && !note) {
      setErr("اكتب ملاحظة الأول — الوكيل هيشتغل على أساسها في الجولة الجديدة.");
      return;
    }
    try {
      setErr("");
      await api.decide(id, decision, note);
      setNotes((n) => ({ ...n, [id]: "" }));
      await load();
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  const submit = async () => {
    if (!form.title.trim() || busy) return;
    setBusy(true);
    setErr("");
    try {
      const res: any = await api.createTask({ title: form.title.trim(), detail: form.detail.trim() || undefined, agent: form.agent });
      setForm((f) => ({ ...f, title: "", detail: "" }));
      await load();
      if (res?.dispatch && res.dispatch.ok === false) {
        setErr(
          res.dispatch.status === 401
            ? "المهمة اتسجلت، بس GitHub رفض الإرسال (401). توكن GitHub في إعدادات Cloudflare منتهي."
            : `المهمة اتسجلت، والإرسال لـ GitHub فشل: ${res.dispatch.detail || res.dispatch.status || "سبب غير معروف"}`,
        );
      }
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="work-page" dir="rtl">
      <h1>الشغل</h1>
      <p className="sub">مين بيشتغل، على إيه، ووقف ليه.</p>

      {loop && !loop.dispatch_ready && (
        <div className="work-warn">
          <strong>الوكلاء مش هيشتغلوا دلوقتي.</strong> المهام بتتسجل والجلسات بتتفتح، لكن مفيش تنفيذ بيبدأ
          لأن توكن GitHub مش مضبوط في Cloudflare{loop.github_repo ? ` (${loop.github_repo})` : ""}. حدّث
          <code>GITHUB_TOKEN</code> في إعدادات المشروع، وأول مهمة بعدها هتشتغل لوحدها.
        </div>
      )}
      {err && <div className="work-err">{err}</div>}

      <div className="work-counts">
        <div><b style={{ color: "#FF6A00" }}>{counts.in_progress}</b><span>شغال دلوقتي</span></div>
        <div><b>{counts.open}</b><span>مستني</span></div>
        <div><b style={{ color: "#1f8a4c" }}>{counts.done}</b><span>خلص</span></div>
        <div><b>{agents.length}</b><span>وكيل</span></div>
      </div>

      {approvals.length > 0 && (
        <>
          <h2>مستنية موافقتك ({approvals.length})</h2>
          <div className="work-approvals">
            {approvals.map((a) => (
              <div key={a.id} className="work-apr">
                <div className="work-apr-head">
                  <b>{a.title}</b>
                  <span className="muted">{a.requested_by} · {when(a.created_at)}</span>
                </div>
                <p className="work-apr-summary">{a.summary || "مفيش ملخص."}</p>
                <input
                  value={notes[a.id] || ""}
                  onChange={(e) => setNotes((n) => ({ ...n, [a.id]: e.target.value }))}
                  placeholder="ملاحظة للوكيل (مطلوبة لو رجّعت)"
                />
                <div className="work-apr-actions">
                  <button className="btn primary" onClick={() => decide(a.id, "approved")}>وافق وسلّم</button>
                  <button className="btn ghost" onClick={() => decide(a.id, "rejected")}>رجّع للتعديل</button>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      <h2>مهمة جديدة</h2>
      <div className="work-new">
        <select value={form.agent} onChange={(e) => setForm({ ...form, agent: e.target.value })}>
          {agents.map((a) => (
            <option key={a.slug} value={a.slug}>
              {a.name_ar} — {a.role.slice(0, 40)}
            </option>
          ))}
        </select>
        <input
          value={form.title}
          onChange={(e) => setForm({ ...form, title: e.target.value })}
          placeholder="المطلوب في سطر"
          onKeyDown={(e) => e.key === "Enter" && submit()}
        />
        <textarea
          value={form.detail}
          onChange={(e) => setForm({ ...form, detail: e.target.value })}
          placeholder="التفاصيل (اختياري)"
          rows={2}
        />
        <button className="btn primary" onClick={submit} disabled={busy || !form.title.trim()}>
          {busy ? "بيتبعت…" : "ابعت للوكيل"}
        </button>
      </div>

      <h2>المهام</h2>
      <table className="work-table">
        <tbody>
          {tasks.map((t) => {
            const a = agentOf(t.agent_id);
            return (
              <tr key={t.id} onClick={() => openTask(t)} className="click">
                <td style={{ width: 8, background: statusColor(t.status) }} />
                <td>
                  <b>{t.title}</b>
                  {open === t.id && t.detail && <p className="sub" style={{ margin: "6px 0 0" }}>{t.detail}</p>}
                  {open === t.id && t.session_id && (
                    <div className="work-answer">
                      {answers[t.id] ? answers[t.id] : <span className="muted">الوكيل لسه ما كتبش رد.</span>}
                    </div>
                  )}
                </td>
                <td className="muted">{a ? a.name_ar : t.department || "—"}</td>
                <td>
                  <span className="tag" style={{ color: statusColor(t.status) }}>{AR_STATUS[t.status] || t.status}</span>
                </td>
                <td className="muted" style={{ whiteSpace: "nowrap" }}>{when(t.created_at)}</td>
              </tr>
            );
          })}
          {!tasks.length && <tr><td className="muted">مفيش مهام لسه.</td></tr>}
        </tbody>
      </table>

      <h2>الوكلاء</h2>
      <div className="work-agents">
        {agents.map((a) => (
          <div key={a.slug} className="work-agent">
            <b>{a.name_ar}</b>
            <span>{a.department}</span>
            <small className="muted">{a.model}</small>
          </div>
        ))}
      </div>

      <h2>آخر الجلسات</h2>
      <table className="work-table">
        <tbody>
          {sessions.slice(0, 15).map((s) => (
            <tr key={s.id}>
              <td style={{ width: 8, background: statusColor(s.status) }} />
              <td className="muted">{agentOf(s.agent_id)?.name_ar || s.agent_id || "—"}</td>
              <td><span className="tag" style={{ color: statusColor(s.status) }}>{AR_SESSION[s.status] || s.status}</span></td>
              <td className="muted" style={{ whiteSpace: "nowrap" }}>{when(s.created_at)}</td>
            </tr>
          ))}
          {!sessions.length && <tr><td className="muted">مفيش جلسات.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}
