import { useEffect, useState } from "react";
import { api, getKey, setKey } from "../api";
import { useI18n } from "../i18n";
import { Badge, Empty, Field, Loading, Panel, timeAgo, useToast } from "../components/ui";

export default function Settings({ ctx }: { ctx: any }) {
  const { t, locale } = useI18n();
  const { push } = useToast();
  const [tab, setTab] = useState<"code" | "models" | "memory" | "health">("code");
  const [config, setConfig] = useState<any>(null);
  const [models, setModels] = useState<any[] | null>(null);
  const [memory, setMemory] = useState<any[] | null>(null);
  const [health, setHealth] = useState<any>(null);
  const [view, setView] = useState<"yaml" | "json">("yaml");
  const [key, setKeyValue] = useState(getKey());

  useEffect(() => {
    api.config().then(setConfig).catch(() => {});
    api.models().then((r) => setModels(r.providers)).catch(() => setModels([]));
    api.memory().then((r) => setMemory(r.memory)).catch(() => setMemory([]));
    api.health().then(setHealth).catch(() => setHealth({ ok: false }));
  }, []);

  const copy = async (text: string) => {
    try { await navigator.clipboard.writeText(text); push(t("copied")); }
    catch { push("clipboard blocked", true); }
  };

  const exportMemory = async () => {
    const res = await fetch("/api/memory?export=1", { headers: { authorization: `Bearer ${getKey()}` } });
    const data = await res.json();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "egytronic-memory.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <>
      <div className="tabs">
        <div className={`tab ${tab === "code" ? "active" : ""}`} onClick={() => setTab("code")}>{t("yaml")}</div>
        <div className={`tab ${tab === "models" ? "active" : ""}`} onClick={() => setTab("models")}>{t("models")}</div>
        <div className={`tab ${tab === "memory" ? "active" : ""}`} onClick={() => setTab("memory")}>{t("memory")}</div>
        <div className={`tab ${tab === "health" ? "active" : ""}`} onClick={() => setTab("health")}>{t("health")}</div>
      </div>

      {tab === "code" && (
        <>
          <div className="flex center gap mb">
            <p className="muted" style={{ margin: 0 }}>{locale === "ar" ? "الشركة ككود: نفس الوكلاء والمهارات والموصّلات والمشغّلات، في مستند واحد قابل للحفظ في git." : "Company as code: the same agents, skills, connectors and triggers in one git-friendly document."}</p>
            <div style={{ flex: 1 }} />
            <button className="btn sm" onClick={() => setView("yaml")} disabled={view === "yaml"}>yaml</button>
            <button className="btn sm" onClick={() => setView("json")} disabled={view === "json"}>json</button>
            <button className="btn sm primary" onClick={() => copy(view === "yaml" ? config?.yaml : JSON.stringify(config?.json, null, 2))}>{t("copy")}</button>
          </div>
          {!config ? <Loading /> : <pre className="code">{view === "yaml" ? config.yaml : JSON.stringify(config.json, null, 2)}</pre>}
        </>
      )}

      {tab === "models" && (
        <Panel padded={false}>
          {!models ? <Loading /> : (
            <table>
              <thead><tr><th>#</th><th>provider</th><th>env</th><th>models</th><th>{t("status")}</th></tr></thead>
              <tbody>
                {models.map((m) => (
                  <tr key={m.id}>
                    <td className="mono tiny orange">{m.priority}</td>
                    <td>{m.name}</td>
                    <td className="mono tiny dim">{m.env}</td>
                    <td className="mono tiny">{m.models.join(", ")}</td>
                    <td>{m.enabled ? <Badge tone="ok">{t("active")}</Badge> : <Badge>{t("draft")}</Badge>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Panel>
      )}

      {tab === "memory" && (
        <>
          <div className="flex center gap mb">
            <p className="muted" style={{ margin: 0 }}>{locale === "ar" ? "الذاكرة في D1، وتُصدَّر إلى git أو Google Drive(gasBase) بصيغة Markdown." : "Memory lives in D1 and exports to git or Google Drive (gasBase) as Markdown."}</p>
            <div style={{ flex: 1 }} />
            <button className="btn primary sm" onClick={exportMemory}>↓ {t("exportMemory")}</button>
          </div>
          {!memory ? <Loading /> : memory.length === 0 ? <Empty /> : (
            <div className="grid g2">
              {memory.map((m) => (
                <div className="panel" key={m.id} style={{ padding: 14 }}>
                  <div className="mono tiny orange">{m.path}</div>
                  <div style={{ fontWeight: 600, margin: "5px 0" }}>{m.title}</div>
                  <div className="small muted" style={{ whiteSpace: "pre-wrap" }}>{m.preview}</div>
                  <div className="chips mt-s">{m.tags.map((x: string) => <span className="chip" key={x}>{x}</span>)}<span className="chip">{timeAgo(m.updated_at)}</span></div>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {tab === "health" && (
        <div className="grid g2">
          <Panel title={t("health")}>
            {!health ? <Loading /> : (
              <div className="kv">
                <dt>service</dt><dd className="mono">{health.service}</dd>
                <dt>status</dt><dd>{health.ok ? <Badge tone="ok">ok</Badge> : <Badge tone="err">down</Badge>}</dd>
                <dt>{t("db")}</dt><dd><Badge tone={health.db === "up" ? "ok" : "err"}>{health.db}</Badge></dd>
                <dt>dispatch</dt><dd><Badge tone={health.dispatch ? "ok" : "warn"}>{health.dispatch ? "github token set" : "no token"}</Badge></dd>
                <dt>{t("repo")}</dt><dd className="mono small">{health.repo || "—"}</dd>
                <dt>models</dt><dd className="mono small">{(health.models || []).join(" → ")}</dd>
                <dt>time</dt><dd className="mono small">{health.time}</dd>
              </div>
            )}
          </Panel>
          <Panel title={t("apiKey")}>
            <Field label={t("apiKey")}>
              <input type="password" value={key} onChange={(e) => setKeyValue(e.target.value)} />
            </Field>
            <div className="btn-row">
              <button className="btn primary sm" onClick={async () => { setKey(key); try { await api.state(); push(locale === "ar" ? "تم تحديث المفتاح" : "Key updated"); ctx.refresh?.(); } catch (e) { push((e as Error).message, true); } }}>{t("save")}</button>
            </div>
            <p className="small dim mt">{locale === "ar" ? "المفتاح يُحفظ في متصفحك فقط. لتدويره: wrangler pages secret put OS_KEY" : "The key is stored in your browser only. Rotate it with: wrangler pages secret put OS_KEY"}</p>
            <div className="mono tiny dim mt">{t("poweredBy")}</div>
          </Panel>
        </div>
      )}
    </>
  );
}
