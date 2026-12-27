import { useEffect, useState } from "react";
import { api } from "../api";
import { useI18n } from "../i18n";
import { Badge, Empty, Field, Loading, Modal, StatusBadge, timeAgo, useToast } from "../components/ui";

export default function Outcomes({ ctx }: { ctx: any }) {
  const { t, locale } = useI18n();
  const { push } = useToast();
  const [items, setItems] = useState<any[] | null>(null);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ title: "", description: "", criteria: "" });

  const load = () => api.outcomes().then((r) => setItems(r.outcomes)).catch((e) => { push(e.message, true); setItems([]); });
  useEffect(() => { load(); }, []);

  const verify = async (o: any) => {
    try {
      await api.updateOutcome(o.id, { verified: true, status: "done", progress: 100 });
      push(locale === "ar" ? "تم التحقق وإغلاق النتيجة" : "Verified and closed");
      load(); ctx.refresh?.();
    } catch (e) { push((e as Error).message, true); }
  };

  const create = async () => {
    if (!form.title.trim()) return;
    try {
      await api.createOutcome({ title: form.title, description: form.description, success_criteria: form.criteria.split("\n").map((s) => s.trim()).filter(Boolean) });
      setAdding(false);
      setForm({ title: "", description: "", criteria: "" });
      load(); ctx.refresh?.();
    } catch (e) { push((e as Error).message, true); }
  };

  if (!items) return <Loading />;

  return (
    <>
      <div className="flex center gap wrap mb">
        <p className="muted" style={{ margin: 0 }}>{t("outcomeHint")}</p>
        <div style={{ flex: 1 }} />
        <button className="btn primary" onClick={() => setAdding(true)}>+ {t("newOutcome")}</button>
      </div>

      {items.length === 0 && <Empty />}
      <div className="grid g2">
        {items.map((o) => (
          <div className="panel" key={o.id} style={{ padding: 16 }}>
            <div className="flex center gap wrap">
              <StatusBadge status={o.status} />
              {o.verified ? <Badge tone="ok">{t("verified")}</Badge> : <Badge tone="warn">{t("verifying")}</Badge>}
              <span className="mono tiny dim" style={{ marginInlineStart: "auto" }}>{timeAgo(o.updated_at)}</span>
            </div>
            <h3 style={{ fontFamily: "var(--display)", fontSize: 16, margin: "10px 0 6px" }}>{o.title}</h3>
            <p className="small muted" style={{ margin: "0 0 12px" }}>{o.description}</p>
            <div className="meter"><i style={{ width: `${o.progress || 0}%` }} /></div>
            <div className="mono tiny dim mt-s">{o.progress || 0}% · {t("owner")}: {locale === "ar" ? o.owner_ar : o.owner_en} · {t("verify")}: {locale === "ar" ? o.verifier_ar : o.verifier_en}</div>
            <ul style={{ margin: "12px 0 0", paddingInlineStart: 18, fontSize: 12.5, color: "var(--ink-2)" }}>
              {(o.success_criteria || []).map((c: string, i: number) => (
                <li key={i} style={{ marginBottom: 4 }}>{c}</li>
              ))}
            </ul>
            {!o.verified && (
              <div className="btn-row mt">
                <button className="btn sm primary" onClick={() => verify(o)}>✓ {t("verify")}</button>
                <button className="btn sm" onClick={async () => { await api.updateOutcome(o.id, { progress: Math.min(100, (o.progress || 0) + 25) }); load(); }}>+25%</button>
              </div>
            )}
          </div>
        ))}
      </div>

      {adding && (
        <Modal title={t("newOutcome")} onClose={() => setAdding(false)} footer={
          <div className="btn-row" style={{ marginInlineStart: "auto" }}>
            <button className="btn ghost" onClick={() => setAdding(false)}>{t("cancel")}</button>
            <button className="btn primary" onClick={create} disabled={!form.title.trim()}>{t("create")}</button>
          </div>
        }>
          <Field label={t("outcomeTitle")}><input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} autoFocus /></Field>
          <Field label={t("description")}><textarea rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>
          <Field label={t("outcomeCriteria")}><textarea rows={4} value={form.criteria} onChange={(e) => setForm({ ...form, criteria: e.target.value })} placeholder={"معيار 1\nمعيار 2"} /></Field>
        </Modal>
      )}
    </>
  );
}
