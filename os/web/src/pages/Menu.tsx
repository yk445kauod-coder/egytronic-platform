import { useState } from "react";
import { api } from "../api";
import { readImage } from "../lib/ocr";

type Item = { name: string; price: string; section?: string; note?: string };
type Step = "idle" | "ocr" | "parse" | "ai" | "done" | "not_menu";

const STEPS: Record<Exclude<Step, "idle">, string> = {
  ocr: "قراءة الصورة في المتصفح",
  parse: "تحليل الأسعار بدون AI",
  ai: "الذكاء الاصطناعي (احتياطي)",
  done: "جاهز",
  not_menu: "مش منيو",
};

export default function Menu() {
  const [url, setUrl] = useState("");
  const [text, setText] = useState("");
  const [items, setItems] = useState<Item[] | null>(null);
  const [meta, setMeta] = useState<any>(null);
  const [step, setStep] = useState<Step>("idle");
  const [progress, setProgress] = useState(0);
  const [err, setErr] = useState("");
  const [made, setMade] = useState<any>(null);
  const [template, setTemplate] = useState("menu");
  const [storeSlug, setStoreSlug] = useState("");
  const [storeMsg, setStoreMsg] = useState("");
  const [storeBusy, setStoreBusy] = useState(false);

  const busy = step === "ocr" || step === "parse" || step === "ai";

  const show = (res: any, engine: string) => {
    setItems((res.items || []).map((i: any) => ({ ...i, price: String(i.price) })));
    setMeta({ ...res, engine });
    setStep("done");
  };

  const run = async () => {
    setErr("");
    setMade(null);
    setItems(null);
    const link = url.trim();
    const pasted = text.trim();

    try {
      // 1 · text the human already has, or an image we read locally
      let body = pasted;
      if (!body && link && /\.(png|jpe?g|webp|bmp|gif)(\?|$)/i.test(link)) {
        setStep("ocr");
        setProgress(0);
        body = await readImage(link, (p) => setProgress(Math.round(p * 100)));
      }

      // 2 · deterministic parse. No model unless it finds nothing.
      if (body) {
        setStep("parse");
        const fast: any = await api.parseText(body);
        if (fast.ok && fast.count > 0) return show(fast, "regex");
      }

      // 3 · only now, the model
      setStep("ai");
      const res: any = await api.extract({ url: link || undefined, text: body || pasted || undefined });
      if (res.items?.length) return show(res, "ai");
      setMeta(res);
      setStep("not_menu");
    } catch (e) {
      setErr((e as Error).message);
      setStep("idle");
    }
  };

  const store = async () => {
    if (!items?.length || storeBusy) return;
    setStoreBusy(true);
    setErr("");
    setStoreMsg("");
    try {
      const res: any = await api.publishMenu(storeSlug.trim(), items.map((i) => ({ name: i.name, price: i.price })), "المنيو");
      setStoreMsg(`اتضاف ${res.added} · اتحدّث ${res.updated} · اتجاهل ${res.skipped}`);
      setMade({ ...(made || {}), url: res.shop });
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setStoreBusy(false);
    }
  };

  const publish = async () => {
    if (!items?.length) return;
    setStep("ai");
    setErr("");
    try {
      const lines = items.map((i) => `- ${i.name}: ${i.price}`).join("\n");
      const brief = `${meta?.title ? meta.title + ". " : ""}القائمة دي بالحرف، بدون إضافة أو حذف أي صنف:\n${lines}\n${
        meta?.phone ? `واتساب ${meta.phone}.` : ""
      }`;
      const res: any = await api.buildSite(brief, template);
      setMade(res);
      setStep("done");
    } catch (e) {
      setErr((e as Error).message);
      setStep("done");
    }
  };

  return (
    <div className="menu-page">
      <h1>منيو → موقع</h1>
      <p className="sub">
        النص بيتحلل هنا بدون أي ذكاء اصطناعي. الصور بتتقري في متصفحك. لو مفيش سعر واحد اتلقى، ساعتها بس بنستعين بموديل.
      </p>

      <div className="menu-form">
        <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="رابط صورة أو صفحة منيو" />
        <textarea value={text} onChange={(e) => setText(e.target.value)} placeholder="أو الصق نص المنيو هنا" rows={6} />
        <button className="btn primary" onClick={run} disabled={busy || (!url.trim() && !text.trim())}>
          {busy ? STEPS[step as Exclude<Step, "idle">] : "استخرج الأصناف"}
        </button>
        {step === "ocr" && (
          <div className="bar">
            <div style={{ width: `${progress}%` }} />
          </div>
        )}
      </div>

      {items && items.length > 0 && (
        <div className="menu-out">
          <p className="sub">
            {items.length} صنف · المحرك: {meta?.engine === "regex" ? "تحليل نص (بدون AI)" : "موديل"}
          </p>
          <table className="sum">
            <tbody>
              {items.map((i, n) => (
                <tr key={n}>
                  <td>{i.section ? <span className="tag">{i.section}</span> : null} {i.name}</td>
                  <td>{i.price}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="build-actions" style={{ marginBottom: 8 }}>
            <input
              value={storeSlug}
              onChange={(e) => setStoreSlug(e.target.value)}
              placeholder="رابط النشاط (slug) — مثال: site-a739"
            />
            <button className="btn" onClick={store} disabled={storeBusy || !storeSlug.trim()}>
              انشر في المتجر
            </button>
            {storeMsg ? <span className="sub">{storeMsg}</span> : null}
          </div>
          <div className="build-actions">
            <select value={template} onChange={(e) => setTemplate(e.target.value)}>
              <option value="menu">قالب منيو</option>
              <option value="prices">قالب أسعار</option>
            </select>
            <button className="btn primary" onClick={publish} disabled={busy}>اعمل الموقع</button>
          </div>
          {made && (
            <p className="sub">
              <a href={made.url} target="_blank" rel="noreferrer">افتح الموقع ↗</a>
            </p>
          )}
        </div>
      )}

      {step === "not_menu" && (
        <div className="notice">
          <h3>الصورة دي مش منيو</h3>
          <p>
            مفيش ولا سعر اتقرأ منها — لا بالتحليل النصي ولا بالموديل. لكن ممكن نستخدمها كصورة للمحل أو كخلفية للصفحة.
          </p>
          {url.trim() && (
            <div className="notice-img">
              <img src={url} alt="" />
            </div>
          )}
          <div className="build-actions">
            <button
              className="btn primary"
              onClick={() => {
                navigator.clipboard?.writeText(url);
                setErr("اتنسخ رابط الصورة — هيتحط في الموقع كصورة المحل.");
              }}
            >
              استخدمها كصورة للمحل
            </button>
            <button className="btn ghost" onClick={() => setStep("idle")}>جرّب مصدر تاني</button>
          </div>
        </div>
      )}

      {err && <p className="build-err">{err}</p>}
    </div>
  );
}
