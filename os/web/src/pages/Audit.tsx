import { useEffect, useMemo, useState } from "react";
import { api } from "../api";
import { useI18n } from "../i18n";
import { Empty, Loading, useToast } from "../components/ui";

export default function Audit(_props: { ctx?: any }) {
  const { t, locale } = useI18n();
  const { push } = useToast();
  const [events, setEvents] = useState<any[] | null>(null);
  const [q, setQ] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);

  useEffect(() => {
    api.audit(300).then((r) => setEvents(r.events)).catch((e) => { push(e.message, true); setEvents([]); });
  }, []);

  const filtered = useMemo(() => {
    if (!events) return [];
    if (!q) return events;
    return events.filter((e) => `${e.actor} ${e.action} ${e.resource_type} ${e.resource_id}`.toLowerCase().includes(q.toLowerCase()));
  }, [events, q]);

  if (!events) return <Loading />;

  return (
    <>
      <div className="flex center gap mb">
        <input placeholder={`${t("search")}…`} value={q} onChange={(e) => setQ(e.target.value)} style={{ maxWidth: 300 }} />
        <span className="mono tiny dim">{filtered.length} / {events.length}</span>
      </div>

      <div className="panel">
        {filtered.length ? (
          <div className="scroll-x">
            <table>
              <thead><tr><th>time</th><th>actor</th><th>action</th><th>resource</th><th>detail</th></tr></thead>
              <tbody>
                {filtered.map((e) => (
                  <tr key={e.id} onClick={() => setExpanded(expanded === e.id ? null : e.id)} style={{ cursor: "pointer" }}>
                    <td className="mono tiny dim" style={{ whiteSpace: "nowrap" }}>{e.created_at}</td>
                    <td className="mono tiny">{e.actor}</td>
                    <td><span className="mono tiny orange">{e.action}</span></td>
                    <td className="mono tiny dim">{e.resource_type}{e.resource_id ? ` · ${String(e.resource_id).slice(0, 16)}` : ""}</td>
                    <td className="small muted" style={{ maxWidth: 420 }}>
                      {expanded === e.id && e.detail ? (
                        <pre className="code" style={{ maxHeight: 180 }}>{JSON.stringify(e.detail, null, 2)}</pre>
                      ) : (
                        <span style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {e.detail ? JSON.stringify(e.detail) : "—"}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <Empty label={locale === "ar" ? "لا أحداث بعد." : "No events yet."} />}
      </div>
    </>
  );
}
