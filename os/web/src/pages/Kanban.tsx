import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { api } from "../api";
import { useI18n } from "../i18n";
import { Avatar, Empty, Field, Icon, Loading, Modal, PageHead, StatusBadge, timeAgo, useToast } from "../components/ui";

const COLUMNS = ["todo", "in_progress", "review", "done", "blocked"];

export default function Kanban({ ctx }: { ctx: any }) {
  const { t, locale } = useI18n();
  const { push } = useToast();
  const [tasks, setTasks] = useState<any[] | null>(null);
  const [agents, setAgents] = useState<any[]>([]);
  const [adding, setAdding] = useState(false);
  const [dept, setDept] = useState("all");
  const [q, setQ] = useState("");
  const [drag, setDrag] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [form, setForm] = useState({ title: "", detail: "", agent_id: "", start: true, priority: 2 });

  const load = () => api.tasks().then((r) => setTasks(r.tasks)).catch((e) => { push(e.message, true); setTasks([]); });

  useEffect(() => {
    load();
    api.agents().then((r) => setAgents(r.agents)).catch(() => {});
  }, []);

  const filtered = useMemo(() => {
    if (!tasks) return [];
    return tasks.filter((task) => (dept === "all" || task.department === dept) && (!q || (task.title || "").includes(q) || (task.detail || "").includes(q)));
  }, [tasks, dept, q]);

  const move = async (id: string, status: string) => {
    const before = tasks;
    setTasks((all) => (all || []).map((task) => (task.id === id ? { ...task, status } : task)));
    try {
      await api.updateTask(id, { status });
      ctx.refresh?.();
    } catch (e) {
      push((e as Error).message, true);
      setTasks(before);
    }
  };

  const create = async () => {
    if (!form.title.trim()) return;
    try {
      const res = await api.createTask(form);
      push(form.start ? (locale === "ar" ? "تم إنشاء المهمة وإرسالها للتنفيذ" : "Task created and dispatched") : (locale === "ar" ? "تم إنشاء المهمة" : "Task created"));
      setAdding(false);
      setForm({ title: "", detail: "", agent_id: "", start: true, priority: 2 });
      load();
      ctx.refresh?.();
      if (!form.start) return;
      if (res.session_id && !res.dispatch?.ok) push(locale === "ar" ? "الجلسة في الطابور — ستُنفّذ عند توفر Actions" : "Session queued — will run when Actions is available");
    } catch (e) { push((e as Error).message, true); }
  };

  if (!tasks) return <Loading />;
  const departments = Array.from(new Set(tasks.map((task) => task.department).filter(Boolean)));

  return (
    <>
      <PageHead
        kicker="TASKS / KANBAN"
        title={locale === "ar" ? <>لوحة <span className="orange">المهام</span></> : <>Task <span className="orange">board</span></>}
        lead={locale === "ar" ? "اسحب البطاقة بين الأعمدة لتغيير الحالة. كل مهمة مرتبطة بوكيل وقسم وجلسة تنفيذ." : "Drag a card between columns to change its status. Every task belongs to an agent, a department and a session."}
        actions={
          <>
            <input placeholder={`${t("search")}…`} value={q} onChange={(e) => setQ(e.target.value)} style={{ width: 190, height: 32 }} />
            <select value={dept} onChange={(e) => setDept(e.target.value)} style={{ width: 170, height: 32 }}>
              <option value="all">{t("all")} — {t("depart")}</option>
              {departments.map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
            <button className="btn primary" onClick={() => setAdding(true)}><Icon name="plus" size={13} /> {t("newTask")}</button>
          </>
        }
      />

      <div className="kanban">
        {COLUMNS.map((col) => {
          const items = filtered.filter((task) => task.status === col);
          return (
            <div
              className={`col ${over === col ? "over" : ""}`}
              key={col}
              onDragOver={(e) => { e.preventDefault(); setOver(col); }}
              onDragLeave={() => setOver((o) => (o === col ? null : o))}
              onDrop={(e) => {
                e.preventDefault();
                setOver(null);
                const id = e.dataTransfer.getData("text/plain") || drag;
                if (id) move(id, col);
                setDrag(null);
              }}
            >
              <div className="col-head">
                <StatusBadge status={col} />
                <span className="n">{items.length}</span>
              </div>
              <div className="col-body">
                <AnimatePresence initial={false}>
                  {items.map((task) => (
                    <motion.div
                      className="card"
                      key={task.id}
                      layout
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.97 }}
                      transition={{ duration: 0.18, ease: [0.2, 0, 0, 1] }}
                      draggable
                      onDragStart={(e: any) => {
                        e.dataTransfer?.setData("text/plain", task.id);
                        setDrag(task.id);
                      }}
                      onDragEnd={() => { setDrag(null); setOver(null); }}
                      style={drag === task.id ? { opacity: 0.45 } : undefined}
                    >
                      <div className="ct">{task.title}</div>
                      <div className="cm">
                        <Avatar label={task.agent_name_en || "?"} />
                        <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {locale === "ar" ? task.agent_name_ar : task.agent_name_en || "—"}
                        </span>
                        {task.priority === 1 && <span className="badge err">P1</span>}
                      </div>
                      <div className="cm">
                        <span className="dept">{task.department || "—"}</span>
                        <span className="mono tiny dim">· {timeAgo(task.created_at)}</span>
                        {task.session_id && <span className="chip" style={{ marginInlineStart: "auto", fontSize: 9 }}>session</span>}
                      </div>
                      <div className="move">
                        <select value={task.status} onChange={(e) => move(task.id, e.target.value)} aria-label="move">
                          {COLUMNS.map((c) => <option key={c} value={c}>{t(c)}</option>)}
                        </select>
                        {task.status === "todo" && (
                          <button
                            className="btn sm ghost"
                            title={t("dispatch")}
                            onClick={async () => {
                              try { await api.dispatch(task.id); push(locale === "ar" ? "أُرسلت للتنفيذ" : "Dispatched"); load(); ctx.refresh?.(); }
                              catch (e) { push((e as Error).message, true); }
                            }}
                          >
                            <Icon name="play" size={12} />
                          </button>
                        )}
                      </div>
                    </motion.div>
                  ))}
                </AnimatePresence>
                {items.length === 0 && <div className="empty" style={{ padding: 14, fontSize: 11 }}>—</div>}
              </div>
            </div>
          );
        })}
      </div>

      {adding && (
        <Modal
          title={t("addTaskTitle")}
          onClose={() => setAdding(false)}
          footer={
            <>
              <button className="btn ghost" onClick={() => setAdding(false)}>{t("cancel")}</button>
              <button className="btn primary" onClick={create} disabled={!form.title.trim()}>{t("create")}</button>
            </>
          }
        >
          <Field label={t("taskTitle")}><input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} autoFocus /></Field>
          <Field label={t("taskDetail")}><textarea rows={4} value={form.detail} onChange={(e) => setForm({ ...form, detail: e.target.value })} /></Field>
          <div className="grid g2">
            <Field label={t("chooseAgent")}>
              <select value={form.agent_id} onChange={(e) => setForm({ ...form, agent_id: e.target.value })}>
                <option value="">—</option>
                {agents.map((a) => <option key={a.id} value={a.id}>{a.name_en} · {a.department}</option>)}
              </select>
            </Field>
            <Field label={t("priority")}>
              <select value={form.priority} onChange={(e) => setForm({ ...form, priority: Number(e.target.value) })}>
                <option value={1}>P1 — high</option>
                <option value={2}>P2 — normal</option>
                <option value={3}>P3 — low</option>
              </select>
            </Field>
          </div>
          <label className="row" style={{ cursor: "pointer" }}>
            <input type="checkbox" checked={form.start} onChange={(e) => setForm({ ...form, start: e.target.checked })} style={{ width: "auto" }} />
            <span className="small">{t("sendToActions")}</span>
          </label>
        </Modal>
      )}
    </>
  );
}
