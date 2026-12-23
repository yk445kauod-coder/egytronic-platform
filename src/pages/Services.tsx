import Layout from "../layout/Layout";
import Seo from "../layout/Seo";
import { BASE } from "../layout/Schema";
import catalog from "../data/catalog.json";
import { PROJECTS } from "../data/projects";
import type { Locale } from "../i18n/useLocale";

const money = (value: number) => value.toLocaleString("en-US");

const copy = {
  ar: {
    tag: "خدمات",
    h1: "تطوير المواقع وتطبيقات الويب في مصر",
    lede:
      "نبني لشركات في مصر مواقع وأنظمة تعمل من أول يوم: موقع تعريفي، صفحة هبوط، أو تطبيق ويب بقاعدة بيانات. السعر معلن قبل البدء، والكود يُسلَّم لك، والتسليم موثّق بمعايير مكتوبة.",
    sections: [
      {
        id: "websites",
        title: "تطوير مواقع الشركات",
        body: [
          "الموقع أول ما يراه العميل قبل أن يتصل: يقرأ الخدمة، ويرى عملًا سابقًا، ويتأكد أن خلف الاسم فريق يعمل. لذلك نبني صفحة منفصلة لكل خدمة بدل صفحة واحدة طويلة، ونكتب العناوين بلغة يبحث بها عميلك فعلًا، ونضبط لكل صفحة عنوانها ووصفها وبياناتها المنظمة.",
          "الموقع التعريفي حتى خمس صفحات يُسلَّم في 7–10 أيام بسعر 8,000 جنيه. الموقع الذي يحتاج محتوى متغيرًا وقاعدة بيانات يبدأ من 18,000 جنيه ويُسلَّم في 3–4 أسابيع. الاستضافة والباكند على Cloudflare في السنة الأولى مشمولان.",
        ],
        points: [
          "عربي وإنجليزي مع روابط لغة متبادلة لكل صفحة",
          "عنوان ووصف وبيانات منظمة لكل صفحة على حدة",
          "سرعة تحميل مقبولة على شبكات المحمول في مصر",
          "صفحة أسعار معلنة بدل «تواصل معنا لمعرفة السعر»",
          "الكود والملكية يُسلَّمان كاملين بعد التسليم",
        ],
        note: "8,000 جنيه للموقع التعريفي · من 18,000 جنيه للموقع الديناميك",
      },
      {
        id: "mobile-first",
        title: "تطبيقات الويب الموجهة للهاتف أولًا",
        body: [
          "نصمّم على شاشة الهاتف أولًا ثم نوسّع: القائمة تصبح درجًا، والنصوص تبقى في حدود القراءة، والأزرار تكبر لتُلمس بسهولة. هذه ليست تفاصيل جمالية؛ خطأ فيها يظهر عند العميل على شبكة بطيئة، ويظهر في عدد الطلبات التي تصل.",
          "نستخدم نفس القاعدة في اللوحات الإدارية: ما يصلح على الهاتف يصلح على المكتب، والعكس غير صحيح.",
        ],
        points: [
          "عرض بلا تمرير أفقي على شاشة 390 بكسل",
          "أزرار بمساحة لمس كافية وحالات تركيز واضحة",
          "صور بأبعاد محجوزة فلا تقفز الصفحة أثناء التحميل",
          "نموذج تواصل يعمل دون تطبيق أو حساب",
          "اختبار على جهاز حقيقي قبل التسليم، لا محاكي فقط",
        ],
        note: "ضمن باقة الموقع أو اللاندنج بيدج · تسليم 5–10 أيام",
      },
      {
        id: "systems",
        title: "أنظمة إدارية وأتمتة للعمل اليومي",
        body: [
          "الفواتير والمخزون ومتابعة العملاء تنتهي عادة في جداول متفرقة ورسائل. نحوّلها إلى نظام واحد بصلاحيات واضحة وسجل تغييرات، يعمل في المتصفح دون تثبيت.",
        ],
        points: [
          "فواتير ومخزون وتقارير في مكان واحد",
          "صلاحيات لكل مستخدم بدل ملف واحد يمرره الجميع",
          "تصدير البيانات بصيغة تُفتح في Excel",
          "واجهة عربية تعمل من اليمين إلى اليسار",
          "تسليم بالمراحل مع فترة تجربة قبل التشغيل",
        ],
        note: "يُسعَّر بعد اتفاق النطاق · تفاصيل في صفحة البرمجيات",
      },
    ],
    workTitle: "أمثلة تعمل الآن",
    workLede: "ليست نماذج تصميم: هذه مواقع منشورة ويمكن فتحها الآن.",
    workMore: "كل الأعمال",
    priceTitle: "الأسعار المعلنة",
    priceLede: "السعر النهائي مكتوب قبل البدء، ويُدفع على مراحل مرتبطة بالتسليم.",
    delivery: "التسليم",
    from: "يبدأ من",
    priceMore: "تفاصيل الباقات",
    ctaTitle: "ابدأ بمشروع صغير",
    ctaBody: "صفحة هبوط واحدة تكفي لتجربة العمل معنا: سعر ثابت، تسليم في أسبوع، وقرار بعدها.",
    cta: "أرسل تفاصيل المشروع",
  },
} as const;

const copyEn = {
  tag: "Services",
  h1: "Websites and web applications in Egypt",
  lede:
    "We build sites and systems for Egyptian companies that work from day one: a corporate site, a landing page, or a web application with a database. The price is published before work starts, you own the code, and delivery follows written standards.",
  sections: [
    {
      id: "websites",
      title: "Corporate website development",
      body: [
        "The site is what a client reads before they call: the service, previous work, and whether a real team stands behind the name. So we build a separate page per service instead of one long page, write headings in the words your client actually searches, and give every page its own title, description and structured data.",
        "A static site of up to five pages is delivered in 7–10 days for EGP 8,000. A site with changing content and a database starts at EGP 18,000 and takes 3–4 weeks. Hosting and backend on Cloudflare are included for the first year.",
      ],
      points: [
        "Arabic and English with reciprocal language links on every page",
        "A title, description and structured data for each page",
        "Load times that hold up on Egyptian mobile networks",
        "A published price instead of “contact us for a quote”",
        "Code and ownership handed over in full on delivery",
      ],
      note: "EGP 8,000 static · from EGP 18,000 dynamic",
    },
    {
      id: "mobile-first",
      title: "Mobile-first web applications",
      body: [
        "We design on the phone first and expand from there: the menu becomes a drawer, text stays inside a readable measure, and tap targets grow. These are not cosmetic details; a mistake here shows up on a slow network and in the number of orders that arrive.",
        "The same rule covers admin dashboards: what works on a phone works at a desk, not the other way round.",
      ],
      points: [
        "No horizontal scroll at 390 pixels",
        "Comfortable tap targets and visible focus states",
        "Reserved image dimensions, so the page does not jump while loading",
        "A contact form that works without an app or an account",
        "Tested on real hardware before delivery, not only an emulator",
      ],
      note: "Included in the site and landing packages · 5–10 days",
    },
    {
      id: "systems",
      title: "Business systems and everyday automation",
      body: [
        "Invoices, stock and client follow-up usually end up in scattered sheets and messages. We move them into one system with clear permissions and a change log, running in the browser with nothing to install.",
      ],
      points: [
        "Invoices, stock and reports in one place",
        "Per-user permissions instead of one file everyone forwards",
        "Data export that opens in Excel",
        "Arabic interface that works right to left",
        "Phased delivery with a trial period before go-live",
      ],
      note: "Quoted after the scope is agreed · see the software page",
    },
  ],
  workTitle: "Examples running now",
  workLede: "Not mockups: these sites are published and you can open them.",
  workMore: "All work",
  priceTitle: "Published prices",
  priceLede: "The final price is written before work starts and paid in stages tied to delivery.",
  delivery: "Delivery",
  from: "From",
  priceMore: "Package details",
  ctaTitle: "Start with a small project",
  ctaBody: "One landing page is enough to test working with us: fixed price, delivered in a week, then you decide.",
  cta: "Send the project details",
} as const;

type SectionCopy = {
  id: string;
  title: string;
  body: readonly string[];
  points: readonly string[];
  note: string;
};

type Copy = {
  tag: string;
  h1: string;
  lede: string;
  sections: readonly SectionCopy[];
  workTitle: string;
  workLede: string;
  workMore: string;
  priceTitle: string;
  priceLede: string;
  delivery: string;
  from: string;
  priceMore: string;
  ctaTitle: string;
  ctaBody: string;
  cta: string;
};

function serviceNodes(locale: Locale, path: string, c: Copy) {
  return c.sections.map((section) => ({
    "@type": "Service",
    "@id": `${BASE}/services/#${section.id}`,
    name: section.title,
    serviceType: section.title,
    description: section.body[0],
    url: `${BASE}${path}#${section.id}`,
    provider: { "@id": `${BASE}/#organization` },
    areaServed: { "@type": "Country", name: locale === "en" ? "Egypt" : "مصر" },
  }));
}

export default function ServicesPage({ locale }: { locale: Locale }) {
  const en = locale === "en";
  const path = en ? "/en/services/" : "/services/";
  const c: Copy = en ? copyEn : copy.ar;
  const contact = en ? "/en/contact/" : "/contact/";
  const work = en ? "/en/work/" : "/work/";
  const pricing = en ? "/en/pricing/" : "/pricing/";

  return (
    <Layout
      locale={locale}
      path={path}
      subnav={c.sections.map((section) => ({ href: `#${section.id}`, label: section.title }))}
      cta={{ href: contact, label: en ? "Start a project" : "ابدأ مشروعك" }}
    >
      <Seo
        locale={locale}
        path={path}
        title={
          en
            ? "Web development in Egypt | Egytronic services"
            : "تطوير المواقع والتطبيقات في مصر | Egytronic"
        }
        description={
          en
            ? "Egytronic builds corporate sites, mobile-first web apps and business systems in Egypt. Published prices from EGP 6,000, staged delivery, code handed over."
            : "Egytronic تبني مواقع شركات وتطبيقات ويب موجهة للهاتف وأنظمة إدارية في مصر. أسعار معلنة تبدأ من 6,000 جنيه، تسليم بمراحل مكتوبة، وملكية الكود كاملة."
        }
        jsonLd={serviceNodes(locale, path, c)}
      />
      <main id="main">
        <section className="section">
          <div className="wrap">
            <div className="section-head reveal">
              <span className="px-tag">{c.tag}</span>
              <h1>{c.h1}</h1>
              <p>{c.lede}</p>
            </div>
            {c.sections.map((section) => (
              <article key={section.id} id={section.id} className="reveal mt-12 border-t border-line/70 pt-8">
                <h2 className="font-display text-2xl leading-tight text-text md:text-3xl">{section.title}</h2>
                {section.body.map((paragraph) => (
                  <p key={paragraph.slice(0, 24)} className="mt-4 max-w-[62ch] text-[17px] leading-8 text-muted">
                    {paragraph}
                  </p>
                ))}
                <ul className="mt-5 grid gap-2 md:grid-cols-2">
                  {section.points.map((point) => (
                    <li key={point} className="flex gap-2 text-[15px] leading-7 text-text">
                      <span aria-hidden="true" className="text-gold">▸</span>
                      {point}
                    </li>
                  ))}
                </ul>
                <p className="mt-4 font-mono text-[12px] uppercase tracking-[0.12em] text-gold">{section.note}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="section" id="examples">
          <div className="wrap">
            <div className="section-head reveal">
              <h2>{c.workTitle}</h2>
              <p>{c.workLede}</p>
            </div>
            <ul className="work__list">
              {PROJECTS.map((project) => {
                const item = en ? project.en : project.ar;
                return (
                  <li key={project.slug} className="work__item reveal">
                    <p className="work__kind">{item.kind}</p>
                    <h3 className="work__name">{item.name}</h3>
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
            <p className="mt-6">
              <a className="inline-flex py-2 font-mono text-[13px] uppercase tracking-[0.14em] text-gold" href={work}>
                {c.workMore} <span aria-hidden="true">↗</span>
              </a>
            </p>
          </div>
        </section>

        <section className="section" id="prices">
          <div className="wrap">
            <div className="section-head reveal">
              <h2>{c.priceTitle}</h2>
              <p>{c.priceLede}</p>
            </div>
            <ul className="grid gap-3 md:grid-cols-2">
              {catalog.packages.map((pkg) => {
                const item = en ? pkg.en : pkg.ar;
                return (
                  <li
                    key={pkg.id}
                    className="reveal flex items-start justify-between gap-4 border border-line/70 bg-panel/50 p-4"
                  >
                    <div>
                      <p className="font-display text-lg leading-snug text-text">{item.name}</p>
                      <p className="mt-1 text-[14px] leading-6 text-muted">{item.summary}</p>
                    </div>
                    <div className="shrink-0 text-end">
                      <p className="font-mono text-[15px] text-gold">
                        {pkg.priceFrom ? `${c.from} ` : ""}
                        {money(pkg.price)}
                      </p>
                      <p className="mt-1 text-[12px] text-muted">{pkg.delivery[locale]}</p>
                    </div>
                  </li>
                );
              })}
            </ul>
            <p className="mt-6">
              <a className="inline-flex py-2 font-mono text-[13px] uppercase tracking-[0.14em] text-gold" href={pricing}>
                {c.priceMore} <span aria-hidden="true">↗</span>
              </a>
            </p>
          </div>
        </section>

        <section className="section" id="start">
          <div className="wrap">
            <div className="section-head reveal">
              <h2>{c.ctaTitle}</h2>
              <p>{c.ctaBody}</p>
              <a
                className="mt-5 inline-flex items-center gap-2 border border-gold/60 px-4 py-2 font-mono text-[13px] uppercase tracking-[0.14em] text-gold"
                href={contact}
              >
                {c.cta} <span aria-hidden="true">↗</span>
              </a>
            </div>
          </div>
        </section>
      </main>
    </Layout>
  );
}
