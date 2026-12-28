import { useEffect, useState } from "react";
import { api } from "../api";
import { useI18n } from "../i18n";
import { Empty, Field, Loading, Modal, useToast } from "../components/ui";

export default function Skills(_props: { ctx?: any }) {
  const { t, locale } = useI18n();
  const { push } = useToast();
  const [items, setItems] = useState<any[] | null>(null);
  const [open, setOpen] = useState<any>(null);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ name_ar: "", name_en: "", description: "", category: "workflow", body: "" });
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("all");

  const load = () => api.skills().then((r) => setItems(r.skills)).catch((e) => { push(e.message, true); setItems([]); });
  useEffect(() => { load(); }, []);

  const create = async () => {
    if (!form.name_en.trim() || !form.body.trim()) return;
    try {
      await api.createSkill(form);
      push(locale === "ar" ? "تمت إضافة المهارة" : "Skill added");
      setAdding(false);
      setForm({ name_ar: "", name_en: "", description: "", category: "workflow", body: "" });
      load();
    } catch (e) { push((e as Error).message, true); }
  };

  if (!items) return <Loading />;
  const needle = q.trim().toLowerCase();
  const visible = items.filter((s) => {
    if (cat !== "all" && s.category !== cat) return false;
    if (!needle) return true;
    return [s.slug, s.name_ar, s.name_en, s.description, s.category].some((v) => String(v || "").toLowerCase().includes(needle));
  });
  const cats = Array.from(new Set(visible.map((s) => s.category)));
  const fromGithub = items.filter((s) => String(s.source || "").startsWith("github:")).length;

  return (
    <>
      <div className="flex center gap mb">
        <p className="muted" style={{ margin: 0 }}>{locale === "ar" ? "المهارات هي طريقة الشركة في تنفيذ العمل. كل جلسة تحمل مهارات وكيلها." : "Skills encode how the company does the work. Every session carries its agent's skills."}</p>
        <div style={{ flex: 1 }} />
        <input className="input" style={{ maxWidth: 220 }} value={q} onChange={(e) => setQ(e.target.value)} placeholder={locale === "ar" ? "بحث في المهارات…" : "search skills…"} />
        <select className="input" style={{ maxWidth: 160 }} value={cat} onChange={(e) => setCat(e.target.value)}>
          <option value="all">{locale === "ar" ? "كل التصنيفات" : "all categories"} — {items.length}</option>
          {Array.from(new Set(items.map((s) => s.category))).map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <button className="btn primary" onClick={() => setAdding(true)}>+ {t("skills")}</button>
      </div>

      <div className="row wrap mb" style={{ gap: 6 }}>
        <span className="chip">{items.length} {locale === "ar" ? "مهارة" : "skills"}</span>
        <span className="chip orange">{fromGithub} {locale === "ar" ? "مستوردة من GitHub" : "imported from GitHub"}</span>
        <span className="chip">{cats.length} {locale === "ar" ? "تصنيف" : "categories"}</span>
      </div>

      {cats.map((cat) => (
        <div key={cat}>
          <div className="section-title"><h2>{cat}</h2><span className="rule" /></div>
          <div className="grid g3">
            {visible.filter((s) => s.category === cat).map((s) => (
              <div className="panel" key={s.id} style={{ padding: 15, cursor: "pointer" }} onClick={() => setOpen(s)}>
                <div className="row between">
                  <span className="mono tiny orange">{s.slug}</span>
                  {String(s.source || "").startsWith("github:") && <span className="chip" style={{ fontSize: 9 }}>github</span>}
                </div>
                <div style={{ fontFamily: "var(--display)", fontSize: 15, fontWeight: 600, margin: "6px 0 4px" }}>{locale === "ar" ? s.name_ar : s.name_en}</div>
                <div className="small muted">{s.description}</div>
              </div>
            ))}
          </div>
        </div>
      ))}

      {open && (
        <Modal title={open.slug} onClose={() => setOpen(null)}>
          <div className="mono tiny dim mb-s">{open.category} · {open.source}</div>
          <h3 style={{ fontFamily: "var(--display)", marginTop: 0 }}>{locale === "ar" ? open.name_ar : open.name_en}</h3>
          <pre className="code" style={{ whiteSpace: "pre-wrap" }}>{open.body}</pre>
        </Modal>
      )}

      {adding && (
        <Modal title={t("skills")} onClose={() => setAdding(false)} footer={
          <div className="btn-row" style={{ marginInlineStart: "auto" }}>
            <button className="btn ghost" onClick={() => setAdding(false)}>{t("cancel")}</button>
            <button className="btn primary" onClick={create}>{t("create")}</button>
          </div>
        }>
          <div className="grid g2">
            <Field label="name (en)"><input value={form.name_en} onChange={(e) => setForm({ ...form, name_en: e.target.value })} /></Field>
            <Field label="name (ar)"><input value={form.name_ar} onChange={(e) => setForm({ ...form, name_ar: e.target.value })} /></Field>
          </div>
          <div className="grid g2">
            <Field label="category"><input value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} /></Field>
            <Field label={t("description")}><input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>
          </div>
          <Field label="body (markdown)"><textarea rows={8} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} /></Field>
        </Modal>
      )}
    </>
  );
}
