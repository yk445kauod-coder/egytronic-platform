import { useEffect, useMemo, useState } from "react";
import { api } from "../api";
import { useI18n } from "../i18n";
import { Loading, timeAgo, useToast } from "../components/ui";

function render(md: string) {
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const inline = (s: string) =>
    esc(s)
      .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
      .replace(/`(.+?)`/g, "<code>$1</code>")
      .replace(/\[(.+?)\]\((https?:[^)]+)\)/g, '<a href="$2" target="_blank" rel="noreferrer">$1</a>');
  const out: string[] = [];
  let list = false;
  for (const raw of md.split("\n")) {
    const line = raw.trimEnd();
    const ul = /^\s*[-*]\s+/.test(line);
    if (ul && !list) { out.push("<ul>"); list = true; }
    if (!ul && list) { out.push("</ul>"); list = false; }
    if (ul) out.push(`<li>${inline(line.replace(/^\s*[-*]\s+/, ""))}</li>`);
    else if (/^###\s+/.test(line)) out.push(`<h3>${inline(line.slice(4))}</h3>`);
    else if (/^##\s+/.test(line)) out.push(`<h2>${inline(line.slice(3))}</h2>`);
    else if (/^#\s+/.test(line)) out.push(`<h1>${inline(line.slice(2))}</h1>`);
    else if (/^>\s+/.test(line)) out.push(`<blockquote>${inline(line.slice(2))}</blockquote>`);
    else if (!line) out.push("<p></p>");
    else out.push(`<p>${inline(line)}</p>`);
  }
  if (list) out.push("</ul>");
  return out.join("");
}

export default function Docs() {
  const { locale } = useI18n();
  const { push } = useToast();
  const [docs, setDocs] = useState<any[] | null>(null);
  const [q, setQ] = useState("");
  const [current, setCurrent] = useState<any>(null);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [editing, setEditing] = useState(false);
  const [dirty, setDirty] = useState(false);

  const load = async (query = "") => {
    try {
      const r = await api.docs(query);
      setDocs(r.docs || []);
      if (!current && r.docs?.length) open(r.docs[0].id);
    } catch (e) { push((e as Error).message, true); setDocs([]); }
  };
  useEffect(() => { load(); }, []);

  const open = async (id: string) => {
    try {
      const r = await api.doc(id);
      setCurrent(r.doc);
      setTitle(r.doc.title);
      setBody(r.doc.body);
      setEditing(false);
      setDirty(false);
    } catch (e) { push((e as Error).message, true); }
  };

  const create = async () => {
    const r = await api.createDoc({ title: "صفحة جديدة", body: "# بدون عنوان\n\n" });
    await load(q);
    open(r.doc.id);
    setEditing(true);
  };

  const save = async () => {
    if (!current) return;
    await api.patchDoc(current.id, { title, body });
    setDirty(false);
    setEditing(false);
    load(q);
  };

  const remove = async () => {
    if (!current) return;
    await api.deleteDoc(current.id);
    setCurrent(null);
    load(q);
  };

  const html = useMemo(() => render(body), [body]);

  if (!docs) return <Loading />;

  return (
    <>
      <div className="page-head">
        <div>
          <div className="kicker">DOCS — {docs.length} صفحة</div>
          <h1>{locale === "ar" ? "ذاكرة الشركة، مكتوبة." : "The company's memory, written down."}</h1>
          <p className="lead">{locale === "ar" ? "مستندات Markdown في D1: يكتبها البشر والوكلاء، وتُصدَّر إلى git." : "Markdown pages in D1, written by humans and agents, exportable to git."}</p>
        </div>
        <button className="btn btn-accent" onClick={create}>+ صفحة</button>
      </div>

      <div className="docs">
        <aside className="doc-list">
          <input className="input" value={q} onChange={(e) => { setQ(e.target.value); load(e.target.value); }} placeholder="بحث في الصفحات…" />
          {docs.map((d) => (
            <button key={d.id} className={`doc-item ${current?.id === d.id ? "on" : ""}`} onClick={() => open(d.id)}>
              <b>{d.title}</b>
              <span className="muted small">{timeAgo(d.updated_at)}</span>
            </button>
          ))}
          {!docs.length && <div className="muted small">لا نتائج.</div>}
        </aside>
        <section className="doc-main">
          {!current ? (
            <div className="empty-thread">اختر صفحة أو أنشئ واحدة.</div>
          ) : (
            <>
              <header className="doc-head">
                {editing ? (
                  <input className="input doc-title" value={title} onChange={(e) => { setTitle(e.target.value); setDirty(true); }} />
                ) : (
                  <h2>{current.title}</h2>
                )}
                <div className="row">
                  {editing ? (
                    <>
                      <button className="btn btn-accent" onClick={save} disabled={!dirty}>حفظ</button>
                      <button className="btn btn-ghost" onClick={() => { setEditing(false); setTitle(current.title); setBody(current.body); }}>إلغاء</button>
                    </>
                  ) : (
                    <>
                      <button className="btn" onClick={() => setEditing(true)}>تعديل</button>
                      <button className="btn btn-ghost" onClick={remove}>حذف</button>
                    </>
                  )}
                </div>
              </header>
              {editing ? (
                <textarea
                  className="input doc-editor"
                  value={body}
                  onChange={(e) => { setBody(e.target.value); setDirty(true); }}
                  spellCheck={false}
                />
              ) : (
                <article className="doc-body" dangerouslySetInnerHTML={{ __html: html }} />
              )}
            </>
          )}
        </section>
      </div>
    </>
  );
}
