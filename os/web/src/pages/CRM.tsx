import { useEffect, useState } from "react";
import { api } from "../api";
import { useI18n } from "../i18n";
import { Drawer, Field, Loading, Modal, timeAgo, useToast } from "../components/ui";
import { AgentOrb } from "../components/agent";

const STAGE_LABEL: Record<string, string> = {
  lead: "عميل محتمل", qualified: "مؤهل", proposal: "عرض سعر", won: "فوز", lost: "خسارة",
};

export default function CRM() {
  const { locale } = useI18n();
  const { push } = useToast();
  const [data, setData] = useState<any>(null);
  const [open, setOpen] = useState<any>(null);
  const [acts, setActs] = useState<any[]>([]);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState<any>({ name: "", company: "", email: "", value: "", stage: "lead" });
  const [note, setNote] = useState("");

  const load = async () => {
    try { setData(await api.crm()); } catch (e) { push((e as Error).message, true); }
  };
  useEffect(() => { load(); }, []);

  const openContact = async (c: any) => {
    setOpen(c);
    try { const r = await api.contactActivities(c.id); setActs(r.activities || []); } catch { setActs([]); }
  };

  const move = async (c: any, stage: string) => {
    try {
      const r = await api.patchContact(c.id, { stage });
      setOpen(r.contact);
      await load();
      openContact(r.contact);
    } catch (e) { push((e as Error).message, true); }
  };

  const create = async () => {
    if (!form.name.trim()) return push("الاسم مطلوب", true);
    try {
      await api.createContact({ ...form, value: Number(form.value) || 0 });
      setAdding(false);
      setForm({ name: "", company: "", email: "", value: "", stage: "lead" });
      load();
    } catch (e) { push((e as Error).message, true); }
  };

  const addNote = async () => {
    if (!note.trim() || !open) return;
    await api.addActivity(open.id, { body: note, kind: "note" });
    setNote("");
    openContact(open);
  };

  const toTask = async () => {
    if (!open) return;
    try {
      const r = await api.contactToTask(open.id, {});
      push(`بدأ وكيل المنتج على المشروع — جلسة ${String(r.session_id).slice(0, 12)}…`);
      openContact(open);
    } catch (e) { push((e as Error).message, true); }
  };

  if (!data) return <Loading />;
  const byStage = (stage: string) => (data.contacts || []).filter((c: any) => c.stage === stage);

  return (
    <>
      <div className="page-head">
        <div>
          <div className="kicker">CRM — {data.contacts?.length || 0} عميل</div>
          <h1>{locale === "ar" ? "من أول رسالة إلى تسليم مدفوع." : "From first message to a paid delivery."}</h1>
          <p className="lead">{locale === "ar" ? "كل عميل له سجل نشاط، وكل صفقة تتحول بزر واحد إلى مهمة حقيقية لوكيل." : "Every contact has an activity trail; a deal becomes a real agent task in one click."}</p>
        </div>
        <button className="btn btn-accent" onClick={() => setAdding(true)}>+ عميل</button>
      </div>

      <div className="pipeline">
        {(data.stages || []).map((stage: string) => {
          const items = byStage(stage);
          const sum = items.reduce((n: number, c: any) => n + (c.value || 0), 0);
          return (
            <div key={stage} className={`lane lane-${stage}`}>
              <header>
                <b>{STAGE_LABEL[stage] || stage}</b>
                <span className="muted small">{items.length} · {sum.toLocaleString("ar-EG")} ج.م</span>
              </header>
              {items.map((c: any) => (
                <button key={c.id} className="deal" onClick={() => openContact(c)}>
                  <b>{c.company || c.name}</b>
                  <span className="muted small">{c.name}{c.email ? ` · ${c.email}` : ""}</span>
                  <span className="deal-foot">
                    <span className="mono small">{Number(c.value || 0).toLocaleString("ar-EG")}</span>
                    <span className="muted small">{timeAgo(c.updated_at)}</span>
                  </span>
                </button>
              ))}
              {!items.length && <div className="lane-empty">—</div>}
            </div>
          );
        })}
      </div>

      {adding && (
        <Modal title="عميل جديد" onClose={() => setAdding(false)} footer={<button className="btn btn-accent" onClick={create}>إضافة</button>}>
          <div className="grid2">
            <Field label="الاسم"><input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
            <Field label="الشركة"><input className="input" value={form.company} onChange={(e) => setForm({ ...form, company: e.target.value })} /></Field>
            <Field label="البريد"><input className="input" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
            <Field label="القيمة التقديرية"><input className="input" value={form.value} onChange={(e) => setForm({ ...form, value: e.target.value })} /></Field>
          </div>
        </Modal>
      )}

      {open && (
        <Drawer title={open.company || open.name} onClose={() => setOpen(null)} footer={
          <div className="row">
            <button className="btn btn-accent" onClick={toTask}><AgentOrb slug="product-manager" size={18} /> حوّلها لمهمة</button>
            {open.stage !== "won" && <button className="btn" onClick={() => move(open, "won")}>فوز</button>}
          </div>
        }>
          <div className="row wrap">
            {(data.stages || []).map((s: string) => (
              <button key={s} className={`chip ${open.stage === s ? "on" : ""}`} onClick={() => move(open, s)}>{STAGE_LABEL[s]}</button>
            ))}
          </div>
          <div className="kv mt">
            <div><span className="muted">الاسم</span><b>{open.name}</b></div>
            <div><span className="muted">البريد</span><b>{open.email || "—"}</b></div>
            <div><span className="muted">القيمة</span><b>{Number(open.value || 0).toLocaleString("ar-EG")} ج.م</b></div>
            <div><span className="muted">المصدر</span><b>{open.source || "—"}</b></div>
          </div>
          <div className="row mt">
            <input className="input grow" value={note} onChange={(e) => setNote(e.target.value)} placeholder="ملاحظة / مكالمة / متابعة…" onKeyDown={(e) => e.key === "Enter" && addNote()} />
            <button className="btn" onClick={addNote}>إضافة</button>
          </div>
          <div className="timeline mt">
            {acts.map((a) => (
              <div key={a.id} className="tl-row">
                <span className={`tl-dot ${a.kind}`} />
                <div>
                  <div>{a.body}</div>
                  <div className="muted small">{a.actor} · {timeAgo(a.created_at)}</div>
                </div>
              </div>
            ))}
            {!acts.length && <div className="muted small">لا نشاط بعد.</div>}
          </div>
        </Drawer>
      )}
    </>
  );
}
