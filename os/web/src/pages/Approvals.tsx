import { useEffect, useState } from "react";
import { api } from "../api";
import { useI18n } from "../i18n";
import { Badge, Empty, Loading, StatusBadge, timeAgo, useToast } from "../components/ui";

export default function Approvals({ ctx }: { ctx: any }) {
  const { t, locale } = useI18n();
  const { push } = useToast();
  const [items, setItems] = useState<any[] | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string>("");

  const load = () => api.approvals("all").then((r) => setItems(r.approvals)).catch((e) => { push(e.message, true); setItems([]); });
  useEffect(() => { load(); }, []);

  const decide = async (id: string, decision: "approved" | "rejected") => {
    setBusy(id);
    try {
      await api.decide(id, decision, notes[id] || "");
      push(decision === "approved" ? (locale === "ar" ? "تمت الموافقة" : "Approved") : (locale === "ar" ? "تم الرفض" : "Rejected"));
      load(); ctx.refresh?.();
    } catch (e) { push((e as Error).message, true); }
    finally { setBusy(""); }
  };

  if (!items) return <Loading />;
  const pending = items.filter((a) => a.status === "pending");
  const decided = items.filter((a) => a.status !== "pending");

  return (
    <>
      <div className="hero" style={{ paddingTop: 0 }}>
        <div className="kicker">REVIEW CENTER — {pending.length} PENDING</div>
        <h1 style={{ fontSize: 28 }}>{locale === "ar" ? <>لا تسليم <span className="orange">بلا موافقة</span>.</> : <>Nothing ships <span className="orange">without a decision</span>.</>}</h1>
        <p>{locale === "ar" ? "كل تغيير خطر أو تسليم للعميل يمر من هنا. القرار يُسجَّل في التدقيق باسم من اتخذه." : "Every risky change or client delivery passes here. The decision is written to the audit log with the actor."}</p>
      </div>

      {pending.length === 0 && <Empty label={locale === "ar" ? "لا موافقات معلّقة." : "No pending approvals."} />}
      <div className="grid g2">
        {pending.map((a) => (
          <div className="panel" key={a.id} style={{ padding: 16, borderColor: a.risk === "high" ? "rgba(255,77,77,.3)" : undefined }}>
            <div className="flex center gap wrap">
              <Badge tone={a.risk === "high" ? "err" : a.risk === "medium" ? "warn" : "info"}>{a.risk}</Badge>
              <span className="chip">{a.kind}</span>
              <span className="mono tiny dim" style={{ marginInlineStart: "auto" }}>{timeAgo(a.created_at)}</span>
            </div>
            <h3 style={{ fontFamily: "var(--display)", fontSize: 16, margin: "10px 0 6px" }}>{a.title}</h3>
            <p className="small muted" style={{ margin: "0 0 10px" }}>{a.summary}</p>
            <div className="mono tiny dim mb-s">requested by {a.requested_by}</div>
            <input placeholder={t("approveNote")} value={notes[a.id] || ""} onChange={(e) => setNotes({ ...notes, [a.id]: e.target.value })} />
            <div className="btn-row mt">
              <button className="btn primary sm" disabled={busy === a.id} onClick={() => decide(a.id, "approved")}>✓ {t("approve")}</button>
              <button className="btn danger sm" disabled={busy === a.id} onClick={() => decide(a.id, "rejected")}>✕ {t("reject")}</button>
            </div>
          </div>
        ))}
      </div>

      {decided.length > 0 && (
        <>
          <div className="section-title"><h2>{locale === "ar" ? "قرارات سابقة" : "Decided"}</h2><span className="rule" /></div>
          <div className="panel">
            <table>
              <thead><tr><th>{t("title")}</th><th>{t("status")}</th><th>{t("decidedBy")}</th><th>{t("created")}</th></tr></thead>
              <tbody>
                {decided.map((a) => (
                  <tr key={a.id}>
                    <td>{a.title}</td>
                    <td><StatusBadge status={a.status} /></td>
                    <td className="mono tiny">{a.decided_by || "—"}</td>
                    <td className="mono tiny dim">{timeAgo(a.decided_at || a.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
}
