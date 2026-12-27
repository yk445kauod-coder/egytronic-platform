import { useEffect, useState } from "react";
import { api } from "../api";
import { useI18n } from "../i18n";
import { Badge, Empty, Field, Loading, Modal, StatusBadge, useToast } from "../components/ui";

const RISK_TONE: Record<string, string> = { read: "ok", write: "warn", destructive: "err" };

export default function Connectors(_props: { ctx?: any }) {
  const { t, locale } = useI18n();
  const { push } = useToast();
  const [items, setItems] = useState<any[] | null>(null);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ name: "", provider_type: "http", transport: "http", url: "", auth_type: "bearer", risk: "read" });

  const load = () => api.connectors().then((r) => setItems(r.connectors)).catch((e) => { push(e.message, true); setItems([]); });
  useEffect(() => { load(); }, []);

  const create = async () => {
    if (!form.name.trim()) return;
    try {
      await api.createConnector(form);
      push(locale === "ar" ? "تمت إضافة الموصّل" : "Connector added");
      setAdding(false);
      setForm({ name: "", provider_type: "http", transport: "http", url: "", auth_type: "bearer", risk: "read" });
      load();
    } catch (e) { push((e as Error).message, true); }
  };

  if (!items) return <Loading />;

  return (
    <>
      <div className="flex center gap mb">
        <p className="muted" style={{ margin: 0 }}>{locale === "ar" ? "الموصّلات هي الطريقة الوحيدة التي يلمس بها الوكيل العالم الخارجي — بصلاحية محددة وسياسة واضحة." : "Connectors are the only way an agent touches the outside world — scoped, with an explicit policy."}</p>
        <div style={{ flex: 1 }} />
        <button className="btn primary" onClick={() => setAdding(true)}>+ {t("connectors")}</button>
      </div>

      {items.length === 0 ? <Empty /> : (
        <div className="panel">
          <div className="scroll-x">
            <table>
              <thead><tr><th>slug</th><th>{t("title")}</th><th>provider</th><th>transport</th><th>url</th><th>{t("risk")}</th><th>{t("status")}</th></tr></thead>
              <tbody>
                {items.map((c) => (
                  <tr key={c.id}>
                    <td className="mono tiny orange">{c.slug}</td>
                    <td>{c.name}</td>
                    <td className="mono tiny">{c.provider_type}</td>
                    <td className="mono tiny dim">{c.transport}</td>
                    <td className="mono tiny dim" style={{ maxWidth: 320, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.url}</td>
                    <td><Badge tone={RISK_TONE[c.risk]}>{c.risk}</Badge></td>
                    <td><StatusBadge status={c.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {adding && (
        <Modal title={t("connectors")} onClose={() => setAdding(false)} footer={
          <div className="btn-row" style={{ marginInlineStart: "auto" }}>
            <button className="btn ghost" onClick={() => setAdding(false)}>{t("cancel")}</button>
            <button className="btn primary" onClick={create}>{t("create")}</button>
          </div>
        }>
          <Field label={t("title")}><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoFocus /></Field>
          <Field label="url"><input value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} placeholder="https://api.example.com" /></Field>
          <div className="grid g2">
            <Field label="provider">
              <select value={form.provider_type} onChange={(e) => setForm({ ...form, provider_type: e.target.value })}>
                {["http", "mcp", "openapi", "graphql", "composio", "channel", "app"].map((p) => <option key={p}>{p}</option>)}
              </select>
            </Field>
            <Field label={t("risk")}>
              <select value={form.risk} onChange={(e) => setForm({ ...form, risk: e.target.value })}>
                {["read", "write", "destructive"].map((r) => <option key={r}>{r}</option>)}
              </select>
            </Field>
          </div>
        </Modal>
      )}
    </>
  );
}
