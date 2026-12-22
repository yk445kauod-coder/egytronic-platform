import Layout from "../layout/Layout";
import Seo from "../layout/Seo";
import type { Locale } from "../i18n/useLocale";
import { PROJECTS } from "../data/projects";
import { PRODUCTS } from "../data/products";

export default function Work({ locale }: { locale: Locale }) {
  const en = locale === "en";
  const path = en ? "/en/work/" : "/work/";

  return (
    <Layout
      locale={locale}
      path={path}
      cta={{ href: "/contact/", label: en ? "Contact" : "تواصل" }}
    >
      <Seo
        locale={locale}
        path={path}
        title={
          en
            ? "Egytronic work: sites we built and run"
            : "أعمال Egytronic | مواقع بُنيت وتعمل"
        }
        description={
          en
            ? "Live client sites built by Egytronic, plus our own products: the Cortex language, gasBase, WebSide and wowdgits. Every link opens the real thing."
            : "مواقع عملاء حية من بناء Egytronic (Panda Wok، Azura Cafe، وموقع شيف)، ومنتجاتنا: لغة Cortex وgasBase وWebSide وwowdgits. كل رابط يفتح الشيء الحقيقي."
        }
        jsonLd={{
          "@context": "https://schema.org",
          "@type": "ItemList",
          itemListElement: [...PROJECTS, ...PRODUCTS].map((project, index) => ({
            "@type": "ListItem",
            position: index + 1,
            url: project.url,
            name: en ? project.en.name : project.ar.name,
          })),
        }}
      />
      <main id="main" className="work">
        <section className="section">
          <div className="wrap">
            <div className="section-head reveal">
              <h1>
                {en ? "Work that is running right now" : "أعمال تعمل الآن"}
              </h1>
              <p>
                {en
                  ? "Not mockups: three live sites. Open each one — the link is the proof."
                  : "ثلاثة مواقع تعمل فعليًا، لا نماذج تصميم. افتح أي رابط، فهو الدليل."}
              </p>
            </div>
            <ul className="work__list">
              {PROJECTS.map((project, index) => {
                const item = en ? project.en : project.ar;
                return (
                  <li key={project.slug} className="work__item reveal">
                    <span className="work__n" aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
                    <p className="work__kind">{item.kind}</p>
                    <h2 className="work__name">{item.name}</h2>
                    <p className="work__what">{item.what}</p>
                    <div className="work__meta">
                      <a className="work__open" href={project.url} target="_blank" rel="noopener noreferrer">
                        {en ? "Open the site" : "افتح الموقع"} <span aria-hidden="true">↗</span>
                      </a>
                      <bdi dir="ltr" className="work__url">{project.url.replace("https://", "")}</bdi>
                    </div>
                  </li>
                );
              })}
            </ul>
            <div className="section-head work__more reveal">
              <h2>{en ? "Products and open source" : "منتجات ومشاريع مفتوحة المصدر"}</h2>
              <p>
                {en
                  ? "Our own work, shipped and public. Source is on GitHub; the links open live builds."
                  : "منتجاتنا ومشاريعنا المفتوحة المصدر: الكود على GitHub، والروابط تفتح نسخًا تعمل الآن."}
              </p>
            </div>
            <ul className="work__list">
              {PRODUCTS.map((product, index) => {
                const item = en ? product.en : product.ar;
                return (
                  <li key={product.slug} className="work__item reveal">
                    <span className="work__n" aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
                    <p className="work__kind">{item.kind}</p>
                    <h3 className="work__name">{item.name}</h3>
                    <p className="work__what">{item.what}</p>
                    <div className="work__meta">
                      <a className="work__open" href={product.url} target="_blank" rel="noopener noreferrer">
                        {en ? "Open it" : "افتحه"} <span aria-hidden="true">↗</span>
                      </a>
                      {product.repo ? (
                        <a className="work__open" href={product.repo} target="_blank" rel="noopener noreferrer">
                          {en ? "Source" : "الكود المصدري"} <span aria-hidden="true">↗</span>
                        </a>
                      ) : null}
                      <bdi dir="ltr" className="work__url">{product.url.replace("https://", "")}</bdi>
                    </div>
                  </li>
                );
              })}
            </ul>
            <p className="work__foot">
              <a href={en ? "/en/contact/" : "/contact/"}>
                {en ? "Start a project" : "ابدأ مشروعك"}
              </a>
            </p>
          </div>
        </section>
      </main>
    </Layout>
  );
}
