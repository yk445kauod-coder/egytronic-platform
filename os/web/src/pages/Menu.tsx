import { useState } from "react";
import { api } from "../api";

type Item = { name: string; price: string; note?: string; price_cents?: number };

export default function Menu() {
  const [url, setUrl] = useState("");
  const [text, setText] = useState("");
  const [items, setItems] = useState<Item[] | null>(null);
  const [meta, setMeta] = useState<any>(null);
  const [template, setTemplate] = useState("menu");
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [made, setMade] = useState<any>(null);

  const run = async () => {
    setBusy("extract");
    setErr("");
    setMade(null);
    try {
      const res: any = await api.extract({ url: url.trim() || undefined, text: text.trim() || undefined });
      setItems(res.items);
      setMeta(res);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy("");
    }
  };

  const publish = async () => {
    if (!items?.length) return;
    setBusy("publish");
    setErr("");
    try {
      const lines = items.map((i) => `- ${i.name}: ${i.price}`).join("\n");
      const brief = `${meta?.title ? meta.title + ". " : ""}القائمة دي بالحرف، بدون إضافة أو حذف أي صنف:\n${lines}\n${
        meta?.phone ? `واتساب ${meta.phone}.` : ""
      }`;
      const res: any = await api.buildSite(brief, template);
      setMade(res);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy("");
    }
  };

  const setPrice = (i: number, value: string) =>
    setItems((prev) => (prev || []).map((it, idx) => (idx === i ? { ...it, price: value } : it)));

  return (
    <div className="build">
      <h1>محرك المنيو</h1>
      <p className="sub">لينك، PDF، صورة، شيت، أو نص ملزوق — يطلع منه صنف وسعر، وبعدها انشر.</p>

      <input className="build-input" placeholder="لينك المنيو (صفحة / PDF / صورة / CSV / Google Drive)" value={url} onChange={(e) => setUrl(e.target.value)} />
      <textarea className="build-input" rows={4} placeholder="أو الصق المنيو هنا" value={text} onChange={(e) => setText(e.target.value)} />
      <div className="build-actions">
        <button className="btn primary" onClick={run} disabled={busy !== "" || (!url.trim() && !text.trim())}>
          {busy === "extract" ? "بيقرا…" : "استخرج الأصناف"}
        </button>
      </div>

      {err && <p className="build-err">{err}</p>}

      {items && (
        <>
          <h2>{meta?.title || "الأصناف"} — {items.length}</h2>
          <table className="menu-table">
            <thead><tr><th>الصنف</th><th>السعر</th><th>السنتات</th></tr></thead>
            <tbody>
              {items.map((it, i) => (
                <tr key={i}>
                  <td>{it.name}</td>
                  <td><input value={it.price} onChange={(e) => setPrice(i, e.target.value)} /></td>
                  <td className="sub">{it.price_cents ? (it.price_cents / 100).toLocaleString("ar-EG") : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="build-templates">
            {[["menu", "منيو"], ["prices", "أسعار"], ["booking", "حجز"]].map(([k, l]) => (
              <button key={k} type="button" className={`chip-btn ${template === k ? "on" : ""}`} onClick={() => setTemplate(k)}>{l}</button>
            ))}
          </div>
          <div className="build-actions">
            <button className="btn primary" onClick={publish} disabled={busy !== ""}>
              {busy === "publish" ? "بينشر…" : "انشر الموقع"}
            </button>
          </div>
        </>
      )}

      {made && (
        <div className="build-result">
          <b>{made.title}</b>
          <span>{made.template} · {made.theme} · {made.bytes} bytes</span>
          <a className="btn primary sm" href={made.url} target="_blank" rel="noreferrer">افتح الموقع ↗</a>
        </div>
      )}
    </div>
  );
}
