import { useEffect, useState } from "react";
import { api } from "../api";
import { useI18n } from "../i18n";
import { Field, Loading, Modal, timeAgo, useToast } from "../components/ui";

export default function Integrations() {
  const { locale } = useI18n();
  const { push } = useToast();
  const [data, setData] = useState<any>(null);
  const [connecting, setConnecting] = useState<any>(null);
  const [secret, setSecret] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState("");
  const [provision, setProvision] = useState<any>(null);

  const load = async () => {
    try { setData(await api.integrations()); } catch (e) { push((e as Error).message, true); }
  };
  useEffect(() => { load(); }, []);

  const connected = (provider: string) => (data?.integrations || []).filter((i: any) => i.provider === provider);

  const save = async () => {
    if (!connecting) return;
    setBusy("save");
    try {
      await api.saveIntegration({ provider: connecting.slug, label: connecting.slug, secret });
      setConnecting(null);
      setSecret({});
      await load();
      push("تم الحفظ مشفّراً — اختبر الاتصال الآن");
    } catch (e) { push((e as Error).message, true); } finally { setBusy(""); }
  };

  const test = async (i: any) => {
    setBusy(i.id);
    try {
      const r = await api.testIntegration(i.id);
      push(r.ok ? `متصل: ${r.detail}` : `فشل: ${r.detail}`, !r.ok);
      await load();
    } catch (e) { push((e as Error).message, true); } finally { setBusy(""); }
  };

  const remove = async (i: any) => {
    setBusy(i.id);
    try { await api.deleteIntegration(i.id); await load(); } catch (e) { push((e as Error).message, true); } finally { setBusy(""); }
  };

  const neon = async () => {
    setBusy("neon");
    try {
      const r = await api.provisionNeon({ name: `egytronic-${Date.now().toString(36)}` });
      setProvision(r);
      push("تم إنشاء قاعدة بيانات Neon");
    } catch (e) { push((e as Error).message, true); } finally { setBusy(""); }
  };

  if (!data) return <Loading />;

  return (
    <>
      <div className="page-head">
        <div>
          <div className="kicker">INTEGRATIONS — BYOK</div>
          <h1>{locale === "ar" ? "اربط حساباتك. الوكلاء يشتغلوا عليها فعلاً." : "Connect your accounts. Agents actually use them."}</h1>
          <p className="lead">
            {locale === "ar"
              ? "المفاتيح تُشفَّر بـAES-GCM قبل أن تلمس D1. كل مزوّد له اختبار اتصال حقيقي، وNeon يمكن إنشاء مشروع منه مباشرة."
              : "Keys are AES-GCM encrypted before they touch D1. Each provider has a real connection probe; Neon can provision a project."}
          </p>
        </div>
      </div>

      <div className="providers">
        {(data.providers || []).map((p: any) => {
          const mine = connected(p.slug);
          return (
            <div key={p.slug} className="provider">
              <header>
                <b>{p.label}</b>
                {mine.length ? <span className="status done">متصل</span> : <span className="status todo">غير متصل</span>}
              </header>
              <p className="muted small">{p.help}</p>
              <div className="fields-mask">
                {p.fields.map((f: string) => <span key={f} className="chip mono small">{f}</span>)}
              </div>
              {mine.map((i: any) => (
                <div key={i.id} className="conn">
                  <span className={`status ${i.status === "connected" ? "done" : i.status === "error" ? "blocked" : "todo"}`}>{i.status}</span>
                  <span className="muted small">{i.last_check ? timeAgo(i.last_check) : "لم يُختبر"}</span>
                  {i.meta?.detail && <span className="muted small">{i.meta.detail}</span>}
                  <div className="row">
                    <button className="btn btn-xs" disabled={busy === i.id} onClick={() => test(i)}>اختبار</button>
                    <button className="btn btn-ghost btn-xs" onClick={() => remove(i)}>فصل</button>
                  </div>
                </div>
              ))}
              <div className="row mt">
                <button className="btn btn-accent btn-sm" onClick={() => { setConnecting(p); setSecret({}); }}>ربط</button>
                {p.slug === "neon" && mine.length > 0 && (
                  <button className="btn btn-sm" disabled={busy === "neon"} onClick={neon}>إنشاء قاعدة بيانات</button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {connecting && (
        <Modal
          title={`ربط ${connecting.label}`}
          onClose={() => setConnecting(null)}
          footer={<button className="btn btn-accent" disabled={busy === "save"} onClick={save}>حفظ مشفّر</button>}
        >
          <p className="muted small">{connecting.help}</p>
          {connecting.fields.map((f: string) => (
            <Field key={f} label={f}>
              {f.includes("json") ? (
                <textarea className="input" rows={4} value={secret[f] || ""} onChange={(e) => setSecret({ ...secret, [f]: e.target.value })} />
              ) : (
                <input className="input" type="password" value={secret[f] || ""} onChange={(e) => setSecret({ ...secret, [f]: e.target.value })} />
              )}
            </Field>
          ))}
        </Modal>
      )}

      {provision && (
        <Modal title="قاعدة بيانات Neon جاهزة" onClose={() => setProvision(null)}>
          <p className="muted small">استخدم سلسلة الاتصال في مشروعك أو مرّرها لـWebby:</p>
          <pre className="code" style={{ whiteSpace: "pre-wrap" }}>{provision.connection_uri || JSON.stringify(provision.project, null, 2)}</pre>
        </Modal>
      )}
    </>
  );
}
