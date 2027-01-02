import { useEffect, useMemo, useState } from "react";
import { api } from "../api";
import { useI18n } from "../i18n";
import { Badge, Empty, Loading, useToast } from "../components/ui";

const LICENSE_TONE: Record<string, string> = { permissive: "ok", restricted: "err", unverified: "warn" };

export default function Catalog(_props: { ctx?: any }) {
  const { t, locale } = useI18n();
  const { push } = useToast();
  const [tab, setTab] = useState<"templates" | "products">("templates");
  const [templates, setTemplates] = useState<any[] | null>(null);
  const [products, setProducts] = useState<any[] | null>(null);
  const [categories, setCategories] = useState<any[]>([]);
  const [category, setCategory] = useState("all");
  const [license, setLicense] = useState("all");
  const [q, setQ] = useState("");
  const [openSteps, setOpenSteps] = useState<string | null>(null);
  const [using, setUsing] = useState<string | null>(null);

  useEffect(() => {
    api.templates().then((r) => { setTemplates(r.templates); setCategories(r.categories || []); }).catch((e) => { push(e.message, true); setTemplates([]); });
    api.products().then((r) => setProducts(r.products)).catch(() => setProducts([]));
  }, []);

  const filtered = useMemo(() => {
    if (!templates) return [];
    return templates.filter((x) =>
      (category === "all" || x.category === category) &&
      (license === "all" || x.license_class === license) &&
      (!q || `${x.name} ${x.repo} ${x.use_case}`.toLowerCase().includes(q.toLowerCase())),
    );
  }, [templates, category, license, q]);

  const filteredProducts = useMemo(() => {
    if (!products) return [];
    return products.filter((p) => !q || `${p.name} ${p.use_case}`.toLowerCase().includes(q.toLowerCase()));
  }, [products, q]);

  if (!templates) return <Loading />;

  return (
    <>
      <div className="hero" style={{ paddingTop: 0 }}>
        <div className="kicker">CATALOG — {templates.length} TEMPLATES / {products?.length ?? 0} PRODUCTS</div>
        <h1>{locale === "ar" ? <>قوالب حقيقية، <span className="orange">تُسلَّم كمنتجات</span>.</> : <>Real templates, <span className="orange">delivered as products</span>.</>}</h1>
        <p>{locale === "ar" ? "كل قالب موثّق من GitHub بترخيصه ونجومه. المسموح فقط (MIT/Apache/BSD) يتحول لمنتج قابل للبيع." : "Every template is verified from GitHub with its licence and stars. Only permissive licences become sellable products."}</p>
      </div>

      <div className="tabs">
        <div className={`tab ${tab === "templates" ? "active" : ""}`} onClick={() => setTab("templates")}>{t("templates")} ({templates.length})</div>
        <div className={`tab ${tab === "products" ? "active" : ""}`} onClick={() => setTab("products")}>{t("products")} ({products?.length ?? 0})</div>
      </div>

      <div className="toolbar">
        <input placeholder={`${t("search")}…`} value={q} onChange={(e) => setQ(e.target.value)} />
        {tab === "templates" && (
          <>
            <select value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="all">{t("all")} — category</option>
              {categories.map((c) => <option key={c.category} value={c.category}>{c.category} ({c.n})</option>)}
            </select>
            <select value={license} onChange={(e) => setLicense(e.target.value)}>
              <option value="all">{t("all")} — licence</option>
              <option value="permissive">permissive</option>
              <option value="restricted">restricted</option>
              <option value="unverified">unverified</option>
            </select>
          </>
        )}
        <span className="toolbar-count mono tiny dim">{tab === "templates" ? filtered.length : filteredProducts.length}</span>
      </div>

      {tab === "templates" && (
        <>
          {filtered.length === 0 ? <Empty /> : (
            <div className="grid g3">
              {filtered.map((x) => (
                <div className="panel" key={x.id} style={{ padding: 15, display: "flex", flexDirection: "column", gap: 8 }}>
                  <div className="flex center gap wrap">
                    <span className="mono tiny dim">{x.category}</span>
                    <span style={{ flex: 1 }} />
                    <Badge tone={LICENSE_TONE[x.license_class]}>{x.license_class === "permissive" ? t("sellable") : x.license_class === "restricted" ? t("reference") : t("unverifiedLicense")}</Badge>
                  </div>
                  <div>
                    <a href={x.url} target="_blank" rel="noreferrer" style={{ fontFamily: "var(--display)", fontSize: 15, fontWeight: 600 }}>{x.name} ↗</a>
                    <div className="mono tiny dim">{x.repo}</div>
                  </div>
                  <div className="small muted" style={{ minHeight: 36 }}>{x.use_case}</div>
                  <div className="chips">
                    <span className="chip">{x.license}</span>
                    <span className="chip">{x.stack || "—"}</span>
                    <span className="chip">★ {x.stars.toLocaleString()}</span>
                  </div>
                  <button className="btn sm ghost" onClick={() => setOpenSteps(openSteps === x.id ? null : x.id)}>
                    {t("customization")} ({x.customization.length})
                  </button>
                  {openSteps === x.id && (
                    <ol style={{ margin: 0, paddingInlineStart: 18, fontSize: 12, color: "var(--ink-2)", lineHeight: 1.8 }}>
                      {x.customization.map((s: string, i: number) => <li key={i}>{s}</li>)}
                    </ol>
                  )}
                  <div className="mono tiny dim" style={{ marginTop: "auto" }}>{t("agent")}: {x.department}</div>
                  <button
                    className="btn sm"
                    disabled={x.license_class !== "permissive" || using === x.id}
                    onClick={async () => {
                      setUsing(x.id);
                      try {
                        const r = await api.useTemplate(x.id, {});
                        push(locale === "ar" ? `اتفتح تاسك لـ ${r.agent || x.department} — ${r.task?.title || ""}` : `Task opened for ${r.agent || x.department}`);
                        setProducts(null);
                        api.products().then((p) => setProducts(p.products)).catch(() => setProducts([]));
                      } catch (e: any) {
                        push(e.message, true);
                      } finally {
                        setUsing(null);
                      }
                    }}
                  >
                    {x.license_class !== "permissive"
                      ? (locale === "ar" ? "مش للبيع" : "not sellable")
                      : using === x.id
                        ? (locale === "ar" ? "بيفتح تاسك…" : "opening…")
                        : (locale === "ar" ? "استخدمه في مشروع" : "use in a project")}
                  </button>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {tab === "products" && (
        <>
          {filteredProducts.length === 0 ? <Empty /> : (
            <div className="grid g3">
              {filteredProducts.map((p) => (
                <div className="panel" key={p.id} style={{ padding: 15 }}>
                  <div className="flex center gap wrap">
                    <Badge tone={p.status === "ready" ? "ok" : "warn"}>{p.status}</Badge>
                    <span style={{ flex: 1 }} />
                    <span className="mono tiny dim">★ {(p.stars || 0).toLocaleString()}</span>
                  </div>
                  <div style={{ fontFamily: "var(--display)", fontSize: 15, fontWeight: 600, margin: "8px 0 4px" }}>{p.name}</div>
                  <div className="small muted">{p.use_case}</div>
                  <div className="chips mt-s">
                    <span className="chip">{p.license}</span>
                    <span className="chip">{p.stack || "—"}</span>
                    <span className="chip">{p.price_egp ? `${p.price_egp} EGP` : locale === "ar" ? "حسب التخصيص" : "on request"}</span>
                  </div>
                  {p.repo && <a className="mono tiny dim" href={`https://github.com/${p.repo}`} target="_blank" rel="noreferrer" style={{ marginTop: 8, display: "block" }}>{p.repo} ↗</a>}
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </>
  );
}
