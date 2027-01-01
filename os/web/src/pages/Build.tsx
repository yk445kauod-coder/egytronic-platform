import { useEffect, useState } from "react";
import { api } from "../api";
import { useI18n } from "../i18n";

type Site = { id: string; slug: string; title: string; url: string; bytes: number; template: string; theme: string; created_at: string };

export default function Build() {
  const { locale } = useI18n();
  const ar = locale === "ar";
  const [brief, setBrief] = useState("");
  const [template, setTemplate] = useState("prices");
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [made, setMade] = useState<{ url: string; title: string; bytes: number; ms: number; theme: string } | null>(null);
  const [sites, setSites] = useState<Site[]>([]);

  const load = async () => {
    try {
      const res: any = await api.sites();
      setSites(res.sites || []);
    } catch {
      /* the list is optional */
    }
  };
  useEffect(() => {
    load();
  }, []);

  const build = async () => {
    if (!brief.trim()) return;
    setBusy(true);
    setErr("");
    setMade(null);
    try {
      const res: any = await api.buildSite(brief.trim(), template, link.trim() || undefined);
      setMade({ url: res.url, title: res.title, bytes: res.bytes, ms: res.ms, theme: res.theme });
      await load();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="build">
      <h1>{ar ? "ابنِ موقع لعميل" : "Build a client site"}</h1>
      <p className="sub">
        {ar
          ? "اكتب بريف العميل: النشاط، المدينة، الخدمات وأسعارها، رقم الواتساب. المخرج صفحة منشورة على لينك."
          : "Write the brief: business, city, services and prices, WhatsApp number. The output is a published page."}
      </p>

      <textarea
        className="build-input"
        rows={5}
        value={brief}
        onChange={(e) => setBrief(e.target.value)}
        placeholder={ar ? "مثال: مغسلة سيارات في المهندسين. غسيل خارجي 80، داخلي 250، تلميع 900. واتساب 201000000000." : "e.g. car wash, services and prices, WhatsApp number"}
      />
      <input
        className="build-input"
        value={link}
        onChange={(e) => setLink(e.target.value)}
        placeholder={ar ? "أو الصق لينك المنيو: صفحة / PDF / صورة / CSV / Google Drive" : "or paste a menu link: page, PDF, image, CSV, Drive"}
      />
      <div className="build-templates">
        {[
          ["prices", ar ? "أسعار وخدمات" : "prices"],
          ["menu", ar ? "قائمة / منيو" : "menu"],
          ["booking", ar ? "حجز سريع" : "booking"],
        ].map(([key, label]) => (
          <button
            key={key}
            className={`chip-btn ${template === key ? "on" : ""}`}
            onClick={() => setTemplate(key)}
            type="button"
          >
            {label}
          </button>
        ))}
      </div>
      <div className="build-actions">
        <button className="btn primary" onClick={build} disabled={busy || (!brief.trim() && !link.trim())}>
          {busy ? (ar ? "بيبني…" : "building…") : ar ? "ابنِ وانشر" : "Build and publish"}
        </button>
      </div>

      {err && <p className="build-err">{err}</p>}

      {made && (
        <div className="build-result">
          <b>{made.title}</b>
          <span>{made.bytes} bytes · {made.ms} ms · {made.theme}</span>
          <a className="btn primary sm" href={made.url} target="_blank" rel="noreferrer">
            {ar ? "افتح الموقع" : "open site"} ↗
          </a>
          <iframe className="build-preview" src={made.url} title="preview" />
        </div>
      )}

      <h2>{ar ? "المواقع المنشورة" : "Published sites"}</h2>
      <div className="build-list">
        {sites.length === 0 && <p className="sub">{ar ? "مفيش مواقع بعد." : "No sites yet."}</p>}
        {sites.map((s) => (
          <div key={s.id} className="build-row">
            <a href={s.url} target="_blank" rel="noreferrer">{s.title || s.slug}</a>
            <span>{s.template} · {s.theme} · {s.bytes}b</span>
            <code>{s.url}</code>
          </div>
        ))}
      </div>
    </div>
  );
}
