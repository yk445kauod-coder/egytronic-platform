import { useEffect, useMemo, useState } from "react";
import { api } from "../api";

type Booking = {
  id: string; code: string; name: string; phone: string; slot_at: string;
  price_cents: number; status: string; service: string;
};

const money = (c: number) => `${(c / 100).toLocaleString("ar-EG")} ج.م`;
const today = () => new Date().toISOString().slice(0, 10);

export default function Bookings() {
  const [date, setDate] = useState(today());
  const [data, setData] = useState<any>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState("");

  const load = async (d = date, upcoming = false) => {
    try {
      setErr("");
      const to = upcoming ? new Date(Date.now() + 6 * 864e5).toISOString().slice(0, 10) : d;
      setData(await api.bookings(d, to));
    } catch (e) {
      setErr((e as Error).message);
    }
  };
  useEffect(() => {
    load(date);
  }, [date]);

  const act = async (id: string, status: string) => {
    setBusy(id);
    try {
      await api.setBookingStatus(id, status);
      await load();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy("");
    }
  };

  const rows: Booking[] = data?.bookings || [];
  const invoice = useMemo(() => {
    const done = rows.filter((r) => ["confirmed", "done"].includes(r.status));
    return { count: done.length, total: done.reduce((s, r) => s + r.price_cents, 0) };
  }, [rows]);

  return (
    <div className="bk">
      <h1>الحجوزات</h1>
      <p className="sub">{data?.tenant?.name || "…"} — سجلات حقيقية، مش رسايل واتساب.</p>

      <div className="bk-bar">
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        <button className="btn primary sm" onClick={() => load()}>تحديث</button>
        <button className="btn ghost sm" onClick={() => load(today(), true)}>القادم ٧ أيام</button>
        <span className="bk-money">
          اليوم: {invoice.count} مؤكد · {money(invoice.total)}
        </span>
        <span className="bk-money">
          الشهر: {money(data?.money?.earned || 0)} محصّل · {money(data?.money?.pending || 0)} منتظر
        </span>
      </div>

      {err && <p className="build-err">{err}</p>}

      <div className="bk-list">
        {rows.length === 0 && <p className="sub">مفيش حجوزات في اليوم ده.</p>}
        {rows.map((b) => (
          <div key={b.id} className={`bk-row ${b.status}`}>
            <div className="bk-when">
              <b>{b.slot_at.slice(11, 16)}</b>
              <span>{b.code}</span>
            </div>
            <div className="bk-who">
              <b>{b.name}</b>
              <span>{b.phone}</span>
            </div>
            <div className="bk-what">
              <b>{b.service}</b>
              <span>{money(b.price_cents)}</span>
            </div>
            <div className="bk-act">
              {b.status === "pending" && (
                <button className="btn primary sm" disabled={busy === b.id} onClick={() => act(b.id, "confirmed")}>تأكيد</button>
              )}
              {b.status === "confirmed" && (
                <button className="btn sm" disabled={busy === b.id} onClick={() => act(b.id, "done")}>تم التنفيذ</button>
              )}
              {b.status !== "cancelled" && b.status !== "done" && (
                <button className="btn ghost sm" disabled={busy === b.id} onClick={() => act(b.id, "cancelled")}>إلغاء</button>
              )}
              <span className={`chip ${b.status}`}>{b.status}</span>
            </div>
          </div>
        ))}
      </div>

      <p className="sub">
        صفحة الحجز للعملاء: <a href="/book/maadi-dental" target="_blank" rel="noreferrer">/book/maadi-dental</a>
      </p>
    </div>
  );
}
