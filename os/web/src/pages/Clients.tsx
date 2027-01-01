import { useEffect, useState } from "react";
import { api } from "../api";

type Client = {
  id: string; name: string; phone: string; site_url: string; tenant_slug: string;
  status: string; bookings: number; earned: number; created_at: string;
};

const money = (c: number) => `${(c / 100).toLocaleString("ar-EG")} ج.م`;

export default function Clients() {
  const [rows, setRows] = useState<Client[]>([]);
  const [form, setForm] = useState({ name: "", phone: "", brief: "", template: "prices" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [made, setMade] = useState<any>(null);

  const load = async () => {
    try {
      const res: any = await api.clients();
      setRows(res.clients || []);
    } catch (e) {
      setErr((e as Error).message);
    }
  };
  useEffect(() => {
    load();
  }, []);

  const submit = async () => {
    setBusy(true);
    setErr("");
    setMade(null);
    try {
      const res: any = await api.createClient(form);
      setMade(res.client);
      setForm({ name: "", phone: "", brief: "", template: "prices" });
      await load();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="build">
      <h1>عميل جديد</h1>
      <p className="sub">اسم وبريف — والنظام بيطلّع صفحة + نظام حجز + لوحة، في طلب واحد.</p>

      <input className="build-input" placeholder="اسم النشاط" value={form.name}
        onChange={(e) => setForm({ ...form, name: e.target.value })} />
      <input className="build-input" placeholder="رقم الواتساب" value={form.phone}
        onChange={(e) => setForm({ ...form, phone: e.target.value })} />
      <textarea className="build-input" rows={4} placeholder="البريف: النشاط، المدينة، الخدمات وأسعارها"
        value={form.brief} onChange={(e) => setForm({ ...form, brief: e.target.value })} />
      <div className="build-templates">
        {[["prices", "أسعار"], ["menu", "منيو"], ["booking", "حجز"]].map(([k, l]) => (
          <button key={k} type="button" className={`chip-btn ${form.template === k ? "on" : ""}`}
            onClick={() => setForm({ ...form, template: k })}>{l}</button>
        ))}
      </div>
      <div className="build-actions">
        <button className="btn primary" onClick={submit} disabled={busy || !form.name || !form.brief}>
          {busy ? "بيبني…" : "جهّز العميل"}
        </button>
      </div>

      {err && <p className="build-err">{err}</p>}

      {made && (
        <div className="build-result">
          <b>{made.name}</b>
          <span>{made.services} خدمة · {made.template} · {made.theme}</span>
          <div className="row">
            <a className="btn primary sm" href={made.site_url} target="_blank" rel="noreferrer">الموقع ↗</a>
            <a className="btn ghost sm" href={made.booking_url} target="_blank" rel="noreferrer">صفحة الحجز ↗</a>
            <a className="btn ghost sm" href={made.owner_url} target="_blank" rel="noreferrer">لوحة العميل ↗</a>
          </div>
          {made.owner_login && (
            <p className="sub">
              دخول العميل: <code>{made.owner_login}</code> / <code>{made.owner_password}</code> — يتقال مرة واحدة،
              من <a href={made.owner_url} target="_blank" rel="noreferrer">{made.owner_url}</a>
            </p>
          )}
        </div>
      )}

      <h2>العملاء</h2>
      <div className="bk-list">
        {rows.length === 0 && <p className="sub">مفيش عملاء بعد.</p>}
        {rows.map((c) => (
          <div key={c.id} className="bk-row">
            <div className="bk-when"><b>{c.name}</b><span>{c.status}</span></div>
            <div className="bk-who"><span>{c.phone}</span></div>
            <div className="bk-what">
              <b>{c.bookings} حجز</b>
              <span>{money(c.earned || 0)}</span>
            </div>
            <div className="bk-act">
              <a className="btn sm" href={c.site_url} target="_blank" rel="noreferrer">الموقع</a>
              <a className="btn ghost sm" href={`/book/${c.tenant_slug}`} target="_blank" rel="noreferrer">الحجز</a>
              <a className="btn ghost sm" href={`/shop/${c.tenant_slug}`} target="_blank" rel="noreferrer">المتجر</a>
              <a className="btn ghost sm" href={`/owner/${c.tenant_slug}`} target="_blank" rel="noreferrer">لوحة العميل</a>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
